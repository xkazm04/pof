import { describe, it, expect, vi } from 'vitest';
import {
  buildCreateTaskBody,
  parseTaskCreate,
  parseTaskStatus,
  parseUpload,
  runTripo,
  isRecoverableTripoFailure,
  deliveredFormat,
  formatMismatchReason,
  buildMeshSegmentBody,
  parseV3TaskStatus,
  createMeshSegmentTask,
  TRIPO_V3_BASE,
  TRIPO_V3_SEGMENT_MODEL,
  TRIPO_VIEW_ORDER,
  type TripoHttp,
  type TripoV3Http,
} from '@/lib/visual-gen/tripo-runner';

describe('buildCreateTaskBody', () => {
  it('builds a text_to_model body with the prompt', () => {
    const b = buildCreateTaskBody({ mode: 'text-to-3d', prompt: 'a hero', outputPath: 'o.glb' });
    expect(b.type).toBe('text_to_model');
    expect(b.prompt).toBe('a hero');
  });

  it('builds an image_to_model body referencing the uploaded file token', () => {
    const b = buildCreateTaskBody({ mode: 'image-to-3d', imageToken: 'tok123', imageType: 'png', outputPath: 'o.glb' });
    expect(b.type).toBe('image_to_model');
    expect(b.file).toEqual({ type: 'png', file_token: 'tok123' });
  });

  it('uses a public image url when given (no upload)', () => {
    const b = buildCreateTaskBody({ mode: 'image-to-3d', imageUrl: 'https://x/y.jpg', imageType: 'jpg', outputPath: 'o.glb' });
    expect((b.file as Record<string, unknown>).url).toBe('https://x/y.jpg');
  });

  it('passes optional generation params through', () => {
    const b = buildCreateTaskBody({ mode: 'text-to-3d', prompt: 'x', outputPath: 'o.glb', modelVersion: 'v2.5-20250123', faceLimit: 40000, texture: true, pbr: true, quad: false });
    expect(b.model_version).toBe('v2.5-20250123');
    expect(b.face_limit).toBe(40000);
    expect(b.texture).toBe(true);
    expect(b.pbr).toBe(true);
    expect(b.quad).toBe(false);
  });

  it('sends texture_quality when requested (the audited pass recipe needs it)', () => {
    const b = buildCreateTaskBody({ mode: 'text-to-3d', prompt: 'x', outputPath: 'o.glb', textureQuality: 'detailed' });
    expect(b.texture_quality).toBe('detailed');
  });

  it('omits texture_quality when unset rather than inventing a default', () => {
    const b = buildCreateTaskBody({ mode: 'text-to-3d', prompt: 'x', outputPath: 'o.glb' });
    expect('texture_quality' in b).toBe(false);
  });

  it('sends smart_low_poly, and lets it coexist with texture/pbr (not the generate_parts constraint)', () => {
    const b = buildCreateTaskBody({
      mode: 'image-to-3d', imageUrl: 'https://x/y.jpg', outputPath: 'o.glb',
      smartLowPoly: true, texture: true, pbr: true, textureQuality: 'detailed', faceLimit: 10000,
    });
    expect(b.smart_low_poly).toBe(true);
    expect(b.texture).toBe(true);
    expect(b.pbr).toBe(true);
  });

  it('omits smart_low_poly when unset', () => {
    const b = buildCreateTaskBody({ mode: 'text-to-3d', prompt: 'x', outputPath: 'o.glb' });
    expect('smart_low_poly' in b).toBe(false);
  });
});

describe('parseTaskCreate', () => {
  it('extracts the task id on success', () => {
    expect(parseTaskCreate({ code: 0, data: { task_id: 'abc' } })).toEqual({ ok: true, taskId: 'abc' });
  });
  it('surfaces the Tripo error message + suggestion', () => {
    const r = parseTaskCreate({ code: 2010, message: "You don't have enough credit", suggestion: 'Please purchase more credit' });
    expect(r.ok).toBe(false);
    expect(r.error).toMatch(/2010/);
    expect(r.error).toMatch(/enough credit/);
    expect(r.error).toMatch(/purchase/);
  });
});

describe('parseTaskStatus', () => {
  it('reports pending with progress while running', () => {
    const r = parseTaskStatus({ code: 0, data: { status: 'running', progress: 42 } });
    expect(r.state).toBe('pending');
    expect(r.progress).toBe(42);
  });
  it('prefers the pbr_model url on success', () => {
    const r = parseTaskStatus({ code: 0, data: { status: 'success', output: { model: 'a.glb', pbr_model: 'b.glb' } } });
    expect(r.state).toBe('success');
    expect(r.modelUrl).toBe('b.glb');
  });
  it('falls back to model then base_model', () => {
    expect(parseTaskStatus({ code: 0, data: { status: 'success', output: { model: 'm.glb' } } }).modelUrl).toBe('m.glb');
    expect(parseTaskStatus({ code: 0, data: { status: 'success', output: { base_model: 'base.glb' } } }).modelUrl).toBe('base.glb');
  });

  it('captures the provider preview render under any of its three spellings', () => {
    const of = (output: Record<string, string>) => parseTaskStatus({ code: 0, data: { status: 'success', output } }).renderUrl;
    expect(of({ model: 'm.glb', rendered_image: 'r.png' })).toBe('r.png');
    expect(of({ model: 'm.glb', render_image: 'r2.png' })).toBe('r2.png');
    expect(of({ model: 'm.glb', thumbnail: 't.png' })).toBe('t.png');
  });

  it('leaves renderUrl unset when the task output carried no preview', () => {
    expect(parseTaskStatus({ code: 0, data: { status: 'success', output: { model: 'm.glb' } } }).renderUrl).toBeUndefined();
  });
  it('classifies terminal failure states', () => {
    for (const s of ['failed', 'cancelled', 'banned', 'expired']) {
      expect(parseTaskStatus({ code: 0, data: { status: s } }).state).toBe('failed');
    }
  });
});

describe('parseUpload', () => {
  it('extracts the image token', () => {
    expect(parseUpload({ code: 0, data: { image_token: 'img_tok' } })).toEqual({ ok: true, imageToken: 'img_tok' });
  });
  it('fails cleanly on a bad response', () => {
    expect(parseUpload({ code: 1002, message: 'Authentication failed' }).ok).toBe(false);
  });
});

// ── orchestration (injectable HTTP seam — no network / no credits) ────────────
function http(overrides: Partial<TripoHttp> = {}): TripoHttp {
  return {
    postJson: async () => ({ status: 200, json: { code: 0, data: { task_id: 'task-1' } } }),
    getJson: async () => ({ status: 200, json: { code: 0, data: { status: 'success', output: { model: 'https://cdn/model.glb' } } } }),
    uploadImage: async () => ({ status: 200, json: { code: 0, data: { image_token: 'img_tok' } } }),
    download: async () => true,
    ...overrides,
  };
}
const ENV = { TRIPO_API_KEY: 'tsk_test' };

describe('runTripo (orchestration)', () => {
  it('text-to-3d: creates a task, polls to success, downloads the glb', async () => {
    const seen: string[] = [];
    const res = await runTripo(
      { mode: 'text-to-3d', prompt: 'a stylized warrior', outputPath: 'out/hero.glb' },
      { http: http({ postJson: async (url) => { seen.push(url); return { status: 200, json: { code: 0, data: { task_id: 'task-1' } } }; } }), env: ENV, fileExists: () => true, now: () => 1, sleep: async () => {} },
    );
    expect(res.ok).toBe(true);
    expect(res.meshPath).toBe('out/hero.glb');
    expect(res.taskId).toBe('task-1');
    expect(seen[0]).toMatch(/\/task$/);
  });

  it('image-to-3d: uploads the image first, then references the returned token', async () => {
    let uploaded = false;
    let body: Record<string, unknown> | undefined;
    const res = await runTripo(
      { mode: 'image-to-3d', imagePath: 'C:/tmp/ref.png', outputPath: 'out/m.glb' },
      {
        http: http({
          uploadImage: async () => { uploaded = true; return { status: 200, json: { code: 0, data: { image_token: 'IMG' } } }; },
          postJson: async (_u, _h, b) => { body = b as Record<string, unknown>; return { status: 200, json: { code: 0, data: { task_id: 't2' } } }; },
        }),
        env: ENV, fileExists: () => true, now: () => 1, sleep: async () => {},
      },
    );
    expect(uploaded).toBe(true);
    expect(res.ok).toBe(true);
    expect((body!.file as Record<string, unknown>).file_token).toBe('IMG');
  });

  it('errors when TRIPO_API_KEY is missing', async () => {
    const res = await runTripo({ mode: 'text-to-3d', prompt: 'x', outputPath: 'o.glb' }, { http: http(), env: {}, now: () => 1 });
    expect(res.ok).toBe(false);
    expect(res.error).toMatch(/TRIPO_API_KEY/);
  });

  it('surfaces an insufficient-credit error from task creation (real free-tier case)', async () => {
    const res = await runTripo(
      { mode: 'text-to-3d', prompt: 'x', outputPath: 'o.glb' },
      { http: http({ postJson: async () => ({ status: 200, json: { code: 2010, message: "You don't have enough credit", suggestion: 'Please purchase more credit' } }) }), env: ENV, now: () => 1, sleep: async () => {} },
    );
    expect(res.ok).toBe(false);
    expect(res.error).toMatch(/enough credit/);
  });

  it('polls repeatedly while pending, then succeeds', async () => {
    const statuses = [
      { code: 0, data: { status: 'queued' } },
      { code: 0, data: { status: 'running', progress: 50 } },
      { code: 0, data: { status: 'success', output: { model: 'https://cdn/m.glb' } } },
    ];
    let i = 0;
    const res = await runTripo(
      { mode: 'text-to-3d', prompt: 'x', outputPath: 'o.glb', pollIntervalMs: 10 },
      { http: http({ getJson: async () => ({ status: 200, json: statuses[i++] }) }), env: ENV, fileExists: () => true, now: () => 1, sleep: async () => {} },
    );
    expect(res.ok).toBe(true);
    expect(i).toBe(3);
  });

  it('fails when the task reports a terminal failure', async () => {
    const res = await runTripo(
      { mode: 'text-to-3d', prompt: 'x', outputPath: 'o.glb' },
      { http: http({ getJson: async () => ({ status: 200, json: { code: 0, data: { status: 'failed' } } }) }), env: ENV, now: () => 1, sleep: async () => {} },
    );
    expect(res.ok).toBe(false);
    expect(res.error).toMatch(/failed/);
  });

  it('fails when the downloaded file never lands on disk', async () => {
    const res = await runTripo(
      { mode: 'text-to-3d', prompt: 'x', outputPath: 'o.glb' },
      { http: http({ download: async () => false }), env: ENV, fileExists: () => false, now: () => 1, sleep: async () => {} },
    );
    expect(res.ok).toBe(false);
    expect(res.error).toMatch(/download/i);
  });

  it('times out after maxPolls pending responses without infinite looping', async () => {
    const res = await runTripo(
      { mode: 'text-to-3d', prompt: 'x', outputPath: 'o.glb', pollIntervalMs: 10, maxPollMs: 30 },
      { http: http({ getJson: async () => ({ status: 200, json: { code: 0, data: { status: 'running' } } }) }), env: ENV, now: () => 1, sleep: async () => {} },
    );
    expect(res.ok).toBe(false);
    expect(res.error).toMatch(/tim(e|ed) out/i);
  });
});

describe('deliveredFormat', () => {
  it('reads the extension off a plain model URL', () => {
    expect(deliveredFormat('https://cdn.tripo3d.ai/abc/model.glb')).toBe('glb');
  });

  it('ignores query strings and fragments (signed CDN URLs carry both)', () => {
    expect(deliveredFormat('https://cdn.tripo3d.ai/abc/model.fbx?sig=xyz&exp=1')).toBe('fbx');
    expect(deliveredFormat('https://cdn.tripo3d.ai/abc/model.glb#frag')).toBe('glb');
  });

  it('is undefined when the URL carries no extension rather than guessing', () => {
    expect(deliveredFormat('https://cdn.tripo3d.ai/abc/model')).toBeUndefined();
    expect(deliveredFormat('')).toBeUndefined();
  });
});

describe('formatMismatchReason', () => {
  it('is silent when the delivered format matches the destination', () => {
    expect(formatMismatchReason('https://x/m.glb', 'out/hero.glb')).toBeUndefined();
  });

  it('is case-insensitive about extensions', () => {
    expect(formatMismatchReason('https://x/m.GLB', 'out/hero.glb')).toBeUndefined();
  });

  it('names the mismatch when quad mode returns FBX into a .glb destination', () => {
    // The documented hazard: enabling `quad` can change the delivered container, and
    // writing FBX bytes to a .glb path makes the extension a lie for every consumer.
    const r = formatMismatchReason('https://x/m.fbx', 'out/hero.glb');
    expect(r).toBeTruthy();
    expect(r).toContain('fbx');
    expect(r).toContain('glb');
  });

  it('says so when the delivered format is unknown instead of assuming a match', () => {
    const r = formatMismatchReason('https://x/model', 'out/hero.glb');
    expect(r).toBeTruthy();
    expect(r).toMatch(/could not be determined|unknown/i);
  });
});

describe('runTripo format reporting', () => {
  const okHttp = (modelUrl: string): TripoHttp => ({
    postJson: async () => ({ status: 200, json: { code: 0, data: { task_id: 't1' } } }),
    getJson: async () => ({ status: 200, json: { code: 0, data: { status: 'success', output: { model: modelUrl } } } }),
    uploadImage: async () => ({ status: 200, json: { code: 0, data: { image_token: 'tok' } } }),
    download: async () => true,
  });

  it('reports a format mismatch on an otherwise successful run', async () => {
    const res = await runTripo(
      { mode: 'text-to-3d', prompt: 'x', outputPath: 'o.glb', quad: true },
      { http: okHttp('https://x/m.fbx'), env: ENV, fileExists: () => true, now: () => 1, sleep: async () => {} },
    );
    // The mesh still downloaded — this is a truthfulness annotation, not a failure.
    expect(res.ok).toBe(true);
    expect(res.formatMismatch).toBeTruthy();
    expect(res.formatMismatch).toContain('fbx');
  });

  it('leaves formatMismatch unset when the delivered format matches', async () => {
    const res = await runTripo(
      { mode: 'text-to-3d', prompt: 'x', outputPath: 'o.glb' },
      { http: okHttp('https://x/m.glb'), env: ENV, fileExists: () => true, now: () => 1, sleep: async () => {} },
    );
    expect(res.ok).toBe(true);
    expect(res.formatMismatch).toBeUndefined();
  });
});

describe('v3 groundwork (mesh segmentation only — generation stays on v2)', () => {
  describe('buildMeshSegmentBody', () => {
    it('builds the minimal body, pinned to the v3-routed model', () => {
      const b = buildMeshSegmentBody({ originalModelTaskId: 'task_abc' });
      expect(b).toEqual({ type: 'mesh_segmentation', model: TRIPO_V3_SEGMENT_MODEL, input: 'task_abc' });
    });

    it('includes optional fields only when set', () => {
      const b = buildMeshSegmentBody({
        originalModelTaskId: 'task_abc',
        segmentationGranularity: 'detailed',
        refImageToken: 'file_xyz',
        splitByConnectivity: true,
      });
      expect(b.segmentation_granularity).toBe('detailed');
      expect(b.ref_image).toBe('file_xyz');
      expect(b.split_by_connectivity).toBe(true);
    });
  });

  describe('parseV3TaskStatus', () => {
    it('reads the v3 output shape (model_url / rendered_image_url), not the v2 one', () => {
      const s = parseV3TaskStatus({
        code: 0,
        data: { status: 'success', output: { model_url: 'https://x/m.glb', rendered_image_url: 'https://x/r.png' } },
      });
      expect(s).toEqual({ state: 'success', status: 'success', progress: 100, modelUrl: 'https://x/m.glb', renderUrl: 'https://x/r.png' });
    });

    it('does not read v2 field names (model/pbr_model/rendered_image) as a fallback', () => {
      const s = parseV3TaskStatus({
        code: 0,
        data: { status: 'success', output: { model: 'https://x/m.glb', rendered_image: 'https://x/r.png' } },
      });
      expect(s.modelUrl).toBeUndefined();
      expect(s.renderUrl).toBeUndefined();
    });

    it('treats terminal-fail statuses the same as v2', () => {
      expect(parseV3TaskStatus({ code: 0, data: { status: 'failed' } }).state).toBe('failed');
    });

    it('reports pending with progress', () => {
      const s = parseV3TaskStatus({ code: 0, data: { status: 'running', progress: 42 } });
      expect(s).toEqual({ state: 'pending', status: 'running', progress: 42 });
    });
  });

  describe('createMeshSegmentTask', () => {
    const v3Http = (json: unknown): TripoV3Http => ({
      postJson: vi.fn(async () => ({ status: 200, json })),
      getJson: vi.fn(async () => ({ status: 200, json: undefined })),
    });

    it('posts to the v3 base + path with the segment body, and parses the v2-shaped envelope', async () => {
      const http = v3Http({ code: 0, data: { task_id: 'seg_1' } });
      const res = await createMeshSegmentTask({ originalModelTaskId: 'task_abc' }, { http, apiKey: 'k' });
      expect(res).toEqual({ ok: true, taskId: 'seg_1' });
      expect(http.postJson).toHaveBeenCalledWith(
        `${TRIPO_V3_BASE}/v3/mesh/segment`,
        { Authorization: 'Bearer k', 'Content-Type': 'application/json' },
        { type: 'mesh_segmentation', model: TRIPO_V3_SEGMENT_MODEL, input: 'task_abc' },
      );
    });

    it('fails without an API key, never silently calling the network', async () => {
      const http = v3Http({ code: 0, data: { task_id: 'seg_1' } });
      const res = await createMeshSegmentTask({ originalModelTaskId: 'task_abc' }, { http, env: {} });
      expect(res.ok).toBe(false);
      expect(http.postJson).not.toHaveBeenCalled();
    });
  });
});

// ── multiview_to_model ────────────────────────────────────────────────────────
// Body shape ground-truthed against the LIVE Tripo API on 2026-09-07: a bogus
// file_token under `multiview_to_model` returns 2003 ("The image file is empty"),
// i.e. it clears schema validation and reaches file resolution, whereas an absent
// or empty `files` array returns 1004 ("parameter is invalid"). `{}` and `null`
// are both accepted for a skipped slot; we emit `{}` (Tripo's documented form).
describe('buildCreateTaskBody — multiview', () => {
  it('builds a multiview_to_model body with the four positional slots', () => {
    const b = buildCreateTaskBody({
      mode: 'multiview-to-3d',
      outputPath: 'o.glb',
      views: {
        front: { token: 'f1', type: 'png' },
        left: { token: 'l1', type: 'png' },
        back: { token: 'b1', type: 'png' },
        right: { token: 'r1', type: 'png' },
      },
    });
    expect(b.type).toBe('multiview_to_model');
    expect(b.files).toEqual([
      { type: 'png', file_token: 'f1' },
      { type: 'png', file_token: 'l1' },
      { type: 'png', file_token: 'b1' },
      { type: 'png', file_token: 'r1' },
    ]);
  });

  it('emits {} for skipped slots so the remaining views keep their position', () => {
    const b = buildCreateTaskBody({
      mode: 'multiview-to-3d',
      outputPath: 'o.glb',
      views: { front: { token: 'f1', type: 'png' }, back: { token: 'b1', type: 'png' } },
    });
    expect(b.files).toEqual([{ type: 'png', file_token: 'f1' }, {}, { type: 'png', file_token: 'b1' }, {}]);
  });

  it('accepts a public url per view and derives the image type from the path', () => {
    const b = buildCreateTaskBody({
      mode: 'multiview-to-3d',
      outputPath: 'o.glb',
      views: { front: { url: 'https://x/f.jpeg' }, left: { token: 't', path: 'c:/a/l.webp' } },
    });
    const files = b.files as Record<string, unknown>[];
    expect(files[0]).toEqual({ type: 'jpg', url: 'https://x/f.jpeg' });
    expect(files[1]).toEqual({ type: 'webp', file_token: 't' });
  });

  it('passes the generation params through on multiview too', () => {
    const b = buildCreateTaskBody({
      mode: 'multiview-to-3d',
      outputPath: 'o.glb',
      views: { front: { token: 'f1' } },
      textureQuality: 'detailed',
      pbr: true,
      faceLimit: 40000,
    });
    expect(b.texture_quality).toBe('detailed');
    expect(b.pbr).toBe(true);
    expect(b.face_limit).toBe(40000);
  });
});

describe('runTripo — multiview', () => {
  const okHttp = (calls: unknown[]): TripoHttp => ({
    postJson: async (_u, _h, body) => {
      calls.push(body);
      return { status: 200, json: { code: 0, data: { task_id: 'mv1' } } };
    },
    getJson: async () => ({
      status: 200,
      json: { code: 0, data: { status: 'success', output: { pbr_model: 'https://x/m.glb' } } },
    }),
    uploadImage: async (_u, _h, path) => ({
      status: 200,
      json: { code: 0, data: { image_token: `tok:${path}` } },
    }),
    download: async () => true,
  });

  it('rejects a multiview run with no front view', async () => {
    const r = await runTripo(
      { mode: 'multiview-to-3d', outputPath: 'o.glb', views: { left: { token: 'l' } } },
      { env: { TRIPO_API_KEY: 'k' }, http: okHttp([]), fileExists: () => true },
    );
    expect(r.ok).toBe(false);
    expect(r.error).toMatch(/front/i);
  });

  it('uploads every local view path and sends the resulting tokens', async () => {
    const calls: unknown[] = [];
    const r = await runTripo(
      {
        mode: 'multiview-to-3d',
        outputPath: 'o.glb',
        views: { front: { path: 'c:/f.png' }, right: { path: 'c:/r.png' } },
      },
      { env: { TRIPO_API_KEY: 'k' }, http: okHttp(calls), fileExists: () => true },
    );
    expect(r.ok).toBe(true);
    const body = calls[0] as Record<string, unknown>;
    expect(body.type).toBe('multiview_to_model');
    expect(body.files).toEqual([
      { type: 'png', file_token: 'tok:c:/f.png' },
      {},
      {},
      { type: 'png', file_token: 'tok:c:/r.png' },
    ]);
  });

  it('fails with the missing path when a view file is absent', async () => {
    const r = await runTripo(
      { mode: 'multiview-to-3d', outputPath: 'o.glb', views: { front: { path: 'c:/nope.png' } } },
      { env: { TRIPO_API_KEY: 'k' }, http: okHttp([]), fileExists: () => false },
    );
    expect(r.ok).toBe(false);
    expect(r.error).toMatch(/nope\.png/);
  });
});

// ── transient poll responses must not abandon a paid job ──────────────────────
// Observed live 2026-09-07 on task 7f08effe: a multiview generation was abandoned
// after ~29 polls with "unexpected Tripo response" while the task was still RUNNING
// server-side (it was at 76% when checked afterwards). `parseTaskStatus` mapped any
// unreadable body — `undefined` from defaultHttp's `.catch(() => undefined)`, a 429,
// a 5xx, a gateway HTML page — onto a TERMINAL failure, so one bad read threw away
// work that was already paid for. A status the API never sent is not a failure the
// API reported.
describe('parseTaskStatus — unreadable vs terminal', () => {
  it('reports an unreadable body as transient, not failed', () => {
    for (const body of [undefined, null, '<html>502 Bad Gateway</html>', {}, { code: 2000 }]) {
      const s = parseTaskStatus(body);
      expect(s.state, `body: ${JSON.stringify(body)}`).toBe('transient');
    }
  });

  it('still reports the states Tripo actually calls terminal', () => {
    for (const status of ['failed', 'cancelled', 'banned', 'expired']) {
      expect(parseTaskStatus({ code: 0, data: { status } }).state).toBe('failed');
    }
  });

  it('does not read "unknown" as an end, on either API version', () => {
    for (const parse of [parseTaskStatus, parseV3TaskStatus]) {
      const s = parse({ code: 0, data: { status: 'unknown' } });
      expect(s.state).toBe('transient');
      expect(s.error).toContain('unknown');
    }
  });

  it('still parses running and success normally', () => {
    expect(parseTaskStatus({ code: 0, data: { status: 'running', progress: 76 } }).state).toBe('pending');
    expect(parseTaskStatus({ code: 0, data: { status: 'success', output: { pbr_model: 'u' } } }).state).toBe('success');
  });
});

describe('runTripo — survives a transient poll', () => {
  const http = (statuses: unknown[]): TripoHttp => {
    let i = 0;
    return {
      postJson: async () => ({ status: 200, json: { code: 0, data: { task_id: 't1' } } }),
      getJson: async () => ({ status: 200, json: statuses[Math.min(i++, statuses.length - 1)] }),
      uploadImage: async () => ({ status: 200, json: { code: 0, data: { image_token: 'tok' } } }),
      download: async () => true,
    };
  };
  const running = { code: 0, data: { status: 'running', progress: 50 } };
  const done = { code: 0, data: { status: 'success', output: { pbr_model: 'https://x/m.glb' } } };

  it('keeps polling through unreadable responses and still succeeds', async () => {
    const r = await runTripo(
      { mode: 'text-to-3d', prompt: 'x', outputPath: 'o.glb', pollIntervalMs: 1, maxPolls: 20 },
      {
        env: { TRIPO_API_KEY: 'k' },
        http: http([running, undefined, undefined, running, undefined, done]),
        fileExists: () => true,
        sleep: async () => {},
      },
    );
    expect(r.ok).toBe(true);
    expect(r.taskId).toBe('t1');
  });

  it('gives up — naming the task id — when the reads never become readable', async () => {
    const r = await runTripo(
      { mode: 'text-to-3d', prompt: 'x', outputPath: 'o.glb', pollIntervalMs: 1, maxPolls: 6 },
      {
        env: { TRIPO_API_KEY: 'k' },
        http: http([undefined]),
        fileExists: () => true,
        sleep: async () => {},
      },
    );
    expect(r.ok).toBe(false);
    // The task id must survive the failure: the job may still be running and paid for,
    // so the caller needs the handle to recover it.
    expect(r.taskId).toBe('t1');
    expect(r.error).toMatch(/unreadable/i);
  });

  const unknown = { code: 0, data: { status: 'unknown' } };

  it('collects a task that answered "unknown" once and then finished', async () => {
    const r = await runTripo(
      { mode: 'text-to-3d', prompt: 'x', outputPath: 'o.glb', pollIntervalMs: 1, maxPolls: 6 },
      { env: { TRIPO_API_KEY: 'k' }, http: http([running, unknown, done]), fileExists: () => true, sleep: async () => {} },
    );
    expect(r.ok).toBe(true);
  });

  it('a task that stays "unknown" is recoverable and says so', async () => {
    const seen: string[] = [];
    const r = await runTripo(
      { mode: 'text-to-3d', prompt: 'x', outputPath: 'o.glb', pollIntervalMs: 1, maxPolls: 3 },
      { env: { TRIPO_API_KEY: 'k' }, http: http([unknown]), fileExists: () => true, sleep: async () => {}, onStatus: (s) => seen.push(s) },
    );
    expect(isRecoverableTripoFailure(r)).toBe(true);
    expect(r.error).toContain('"unknown"');
    expect(r.error).toContain('recover it by task id');
    expect(seen).toEqual(['unknown', 'unknown', 'unknown']);
  });

  it('still aborts immediately on a genuine terminal failure', async () => {
    const r = await runTripo(
      { mode: 'text-to-3d', prompt: 'x', outputPath: 'o.glb', pollIntervalMs: 1, maxPolls: 20 },
      {
        env: { TRIPO_API_KEY: 'k' },
        http: http([{ code: 0, data: { status: 'banned' } }]),
        fileExists: () => true,
        sleep: async () => {},
      },
    );
    expect(r.ok).toBe(false);
    expect(r.error).toMatch(/banned/);
  });
});

describe('TRIPO_VIEW_ORDER — the live-proven slot order', () => {
  // Guards the ordering measured on Tripo task 7f08effe (2026-09-07): a cube generated
  // from four views bearing digits 1-4 rendered "1" at +X, "2" at +Y, "3" at -X and
  // "4" at -Y — each slot on its own side, one quarter-turn apart, 0/2 and 1/3 opposite.
  // Reordering this array silently puts every view on the wrong face, which no other
  // test in this file would notice.
  it('is front, left, back, right — positionally', () => {
    expect([...TRIPO_VIEW_ORDER]).toEqual(['front', 'left', 'back', 'right']);
  });

  it('places each named view at its proven index', () => {
    const b = buildCreateTaskBody({
      mode: 'multiview-to-3d',
      outputPath: 'o.glb',
      views: {
        front: { token: 'one', type: 'png' },
        left: { token: 'two', type: 'png' },
        back: { token: 'three', type: 'png' },
        right: { token: 'four', type: 'png' },
      },
    });
    expect((b.files as { file_token: string }[]).map((f) => f.file_token))
      .toEqual(['one', 'two', 'three', 'four']);
  });
});
