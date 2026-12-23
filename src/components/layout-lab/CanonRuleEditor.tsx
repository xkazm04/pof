'use client';

/**
 * The canon law editor. Before Save it shows the law's REACH — exactly which Produce prompts it
 * will enter (`ruleReach`, the same resolvers the prompt builder uses) — so a category or scope
 * change that moves a law from 253 prompts to 77, or to none, is visible while it is authored.
 * Scope is a picker of `global` + the registered catalogs (a typo can no longer be typed), and a
 * refused save keeps the editor open with the server's reason instead of vanishing.
 */
import { useEffect, useMemo, useRef, useState } from 'react';
import '@/lib/catalog/pipelines/registry.generated';
import { allCatalogPipelines } from '@/lib/catalog/pipeline-registry';
import { reachSummary, ruleReach } from '@/lib/catalog/canon/ruleReach';
import { validateRuleDraft } from '@/lib/catalog/canon/validation';
import type { ProjectRule, RuleCategory } from '@/lib/catalog/canon/types';
import type { Result } from '@/types/result';
import type { LabTheme } from './theme';
import { Lbl, LabButton, LabInput, LabTextarea } from '@/components/layout-lab/ui/controls';
import { useUnsent } from '@/hooks/useUnsent';

export const CANON_CATEGORIES: RuleCategory[] = ['game', 'art', 'project'];

export function CanonRuleEditor({ t, rule, keepAs, onSave, onClose }: {
  t: LabTheme;
  rule: ProjectRule;
  /** Where the unsaved text is kept: the rule, or the place a new one is added (its id changes each time). */
  keepAs: string;
  /** Resolves with the server's verdict; the editor closes only via the parent on success. */
  onSave: (r: ProjectRule) => Promise<Result<ProjectRule, string>>;
  onClose: () => void;
}) {
  // What is typed outlives the editor: another rule, tab or screen, or Esc, does not lose it. Cancel and Save let it go.
  const [{ title, body, scope, category }, setFields, forget] = useUnsent(keepAs, { title: rule.title, body: rule.body, scope: rule.scope, category: rule.category });
  const set = (patch: Partial<Pick<ProjectRule, 'title' | 'body' | 'scope' | 'category'>>) => setFields({ title, body, scope, category, ...patch });
  const [cameBack] = useState(() => title !== rule.title || body !== rule.body || scope !== rule.scope || category !== rule.category);
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => { box.current?.querySelector('input')?.focus(); }, []);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const pipelines = useMemo(() => allCatalogPipelines(), []);
  const scopes = useMemo(() => {
    const ids = ['global', ...pipelines.map((p) => p.catalogId)];
    // A legacy row's unregistered scope stays visible (and is refused on Save) rather than silently rewritten.
    return ids.includes(rule.scope) ? ids : [...ids, rule.scope];
  }, [pipelines, rule.scope]);
  const reach = useMemo(
    () => ruleReach({ id: rule.id, profile: rule.profile, scope, category }, pipelines),
    [rule.id, rule.profile, scope, category, pipelines],
  );

  const save = async () => {
    const draft: ProjectRule = { ...rule, title, body, scope, category };
    const valid = validateRuleDraft(draft, pipelines);
    if (!valid.ok) { setError(valid.error); return; }
    setSaving(true);
    setError(null);
    const r = await onSave(draft);
    setSaving(false);
    if (r.ok) forget();
    else setError(`Not saved — ${r.error}`);
  };

  const selectStyle = { width: '100%', background: t.bg, color: t.text, border: `1px solid ${t.line}`, borderRadius: t.glass ? 8 : 0, padding: '9px 12px', fontSize: 15 } as const;
  return (
    <div ref={box} role="group" aria-label="Canon rule editor" onKeyDown={(e) => { if (e.key === 'Escape' && !saving) { e.stopPropagation(); onClose(); } }} style={{ border: `1px solid ${t.ink}`, borderRadius: t.glass ? 10 : 0, padding: '14px 16px', background: t.panel, marginBottom: 10 }}>
      {cameBack && (
        <p role="status" className={t.fontBody} style={{ fontSize: 14, margin: '0 0 10px', color: t.muted }}>Your unsaved text is back. Cancel drops it.</p>
      )}
      <div style={{ marginBottom: 8, display: 'grid', gap: 4 }}>
        <LabInput t={t} label="Title" value={title} onChange={(v) => set({ title: v })} placeholder="Rule title" />
      </div>
      <div style={{ marginBottom: 8, display: 'grid', gap: 4 }}>
        <LabTextarea t={t} label="Body" value={body} onChange={(v) => set({ body: v })} rows={3} placeholder="Rule body / guidance" />
      </div>
      <div style={{ display: 'flex', gap: 12, marginBottom: 8 }}>
        <div style={{ flex: 1 }}>
          <Lbl t={t}>Scope</Lbl>
          <div style={{ marginTop: 4 }}>
            <select aria-label="Scope" value={scope} onChange={(e) => set({ scope: e.target.value })} className={`focus-ring-inset ${t.fontBody}`} style={selectStyle}>
              {scopes.map((s) => <option key={s} value={s}>{s}</option>)}
            </select>
          </div>
        </div>
        <div style={{ flex: 1 }}>
          <Lbl t={t}>Category</Lbl>
          <div style={{ marginTop: 4 }}>
            <select aria-label="Category" value={category} onChange={(e) => set({ category: e.target.value as RuleCategory })} className={`focus-ring-inset ${t.fontBody}`} style={selectStyle}>
              {CANON_CATEGORIES.map((c) => <option key={c} value={c}>{c}</option>)}
            </select>
          </div>
        </div>
      </div>
      <p aria-label="Prompt reach" className={t.fontMono}
        style={{ fontSize: 'var(--lab-fs-xs)', margin: '0 0 12px', lineHeight: 1.5, color: reach.stepCount ? t.muted : t.warn }}>
        {reachSummary(reach)}
      </p>
      {error && (
        <p role="alert" className={t.fontBody} style={{ fontSize: 14, margin: '0 0 12px', color: t.bad }}>{error}</p>
      )}
      <div style={{ display: 'flex', gap: 8 }}>
        <LabButton t={t} onClick={() => { void save(); }} disabled={saving}>{saving ? 'Saving…' : 'Save'}</LabButton>
        <button onClick={() => { forget(); onClose(); }} className={t.fontMono} style={{ fontSize: 14, cursor: 'pointer', background: 'transparent', border: `1px solid ${t.line}`, color: t.muted, padding: '10px 16px', borderRadius: t.glass ? 8 : 0 }}>Cancel</button>
      </div>
    </div>
  );
}
