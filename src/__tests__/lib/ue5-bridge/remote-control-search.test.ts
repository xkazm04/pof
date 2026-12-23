/** Unreal answers an asset search with `{ Assets: [{ Name, Class, Path }] }` (FSearchAssetResponse). */
import { describe, it, expect, vi, afterEach } from 'vitest';
import { RemoteControlClient } from '@/lib/ue5-bridge/remote-control-client';

afterEach(() => { vi.restoreAllMocks(); });
const answer = (body: unknown) => {
  vi.spyOn(globalThis, 'fetch').mockResolvedValue(new Response(JSON.stringify(body), { status: 200 }));
  return new RemoteControlClient('127.0.0.1', 30010).searchAssets('Hero');
};

describe('RemoteControlClient.searchAssets', () => {
  it('returns the assets Unreal found', async () => {
    expect(await answer({ Assets: [{ Name: 'BP_Hero', Class: '/Script/Engine.Blueprint', Path: '/Game/BP_Hero.BP_Hero', Metadata: {} }] }))
      .toEqual({ ok: true, data: [{ assetName: 'BP_Hero', assetClass: '/Script/Engine.Blueprint', assetPath: '/Game/BP_Hero.BP_Hero' }] });
  });

  it('an empty list is no match, a reply without a list is a broken reply', async () => {
    expect(await answer({ Assets: [] })).toEqual({ ok: true, data: [] });
    expect(await answer({ Actors: [] })).toMatchObject({ ok: false, kind: 'malformed-body' });
  });
});
