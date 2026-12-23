'use client';

import { useEffect, useRef, useState } from 'react';
import type { LabTheme } from './theme';
import type { ProjectRule, RuleCategory } from '@/lib/catalog/canon/types';
import { CANON_PROFILES, DEFAULT_CANON_PROFILE, profileOfRule } from '@/lib/catalog/canon/profiles';
import { TabBar } from '@/components/ui/TabBar';
import { LAB_TABBAR_SCOPE } from './game/cockpit/cockpitTabs';
import { ConfirmDialog } from '@/components/ui/ConfirmDialog';
import { useCanonStore } from './canonStore';
import { CanonDriftPanel, driftCount } from './CanonDriftPanel';
import { LabButton } from '@/components/layout-lab/ui/controls';
import { CANON_CATEGORIES as CATEGORIES, CanonRuleEditor } from './CanonRuleEditor';
import { CanonIntakePanel } from './canon/canonIntakePanel';
import { useActiveGameStore } from '@/stores/activeGameStore';
import { useHasUnsent } from '@/hooks/useUnsent';
import { GAMES, authoringProfileOrNull, isBuiltInGameId } from '@/lib/games/registry';
const PROFILE_TABS = Object.values(CANON_PROFILES).map((profile) => ({ id: profile.id, label: profile.title }));

/** Where the unsaved text of a rule is kept, and of a new one: one for each profile and category. */
const keptRule = (rule: ProjectRule) => `canon:${profileOfRule(rule)}:${rule.id}`;
const keptNew = (profile: string, category: RuleCategory) => `canon-new:${profile}:${category}`;

function CanonRuleCard({ t, rule, unsaved, onEdit, onDelete }: {
  t: LabTheme;
  rule: ProjectRule;
  /** The owner typed into this rule and has not saved it. */
  unsaved?: boolean;
  onEdit?: () => void;
  onDelete?: () => void;
}) {
  return (
    <div style={{ border: `1px solid ${t.line}`, borderRadius: t.glass ? 10 : 0, padding: '14px 16px', background: t.panel, marginBottom: 10 }}>
      {/* On a phone the title keeps a line of its own; the scope and the buttons go under it. */}
      <div data-testid="canon-rule-head" style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'flex-start', gap: 10, marginBottom: 6 }}>
        <span className={t.fontBody} style={{ fontSize: 15, fontWeight: 600, color: t.inkDeep, flex: '1 1 220px', minWidth: 0 }}>{rule.title || <em style={{ color: t.muted }}>Untitled</em>}</span>
        <span className={t.fontMono} style={{ fontSize: 'var(--lab-fs-xs)', padding: '2px 8px', border: `1px solid ${t.line}`, color: t.muted, borderRadius: t.glass ? 4 : 0 }}>{rule.scope}</span>
        {onEdit && <button onClick={onEdit} data-canon-open={keptRule(rule)} className={t.fontMono} style={{ fontSize: 'var(--lab-fs-xs)', cursor: 'pointer', background: 'transparent', border: `1px solid ${t.line}`, color: t.text, padding: '3px 10px', borderRadius: t.glass ? 6 : 0 }}>{unsaved ? 'Edit · unsaved text' : 'Edit'}</button>}
        {onDelete && <button onClick={onDelete} className={t.fontMono} style={{ fontSize: 'var(--lab-fs-xs)', cursor: 'pointer', background: 'transparent', border: `1px solid ${t.bad}`, color: t.bad, padding: '3px 10px', borderRadius: t.glass ? 6 : 0 }}>Delete</button>}
      </div>
      <p className={t.fontBody} style={{ fontSize: 14, color: t.text, margin: 0, lineHeight: 1.55, whiteSpace: 'pre-wrap' }}>{rule.body}</p>
    </div>
  );
}

export function CanonView({ t }: { t: LabTheme }) {
  const rules = useCanonStore((s) => s.rules);
  const upsert = useCanonStore((s) => s.upsert);
  const remove = useCanonStore((s) => s.remove);
  const drift = useCanonStore((s) => s.drift);
  const loadDrift = useCanonStore((s) => s.loadDrift);
  const hydrate = useCanonStore((s) => s.hydrate);
  const hydrateError = useCanonStore((s) => s.hydrateError);
  const [reviewOpen, setReviewOpen] = useState(false);
  useEffect(() => { void loadDrift(); }, [loadDrift]);
  // The active game decides the profile the view opens on (its authoring profile; PoF → `pof`, as
  // before). A tab pick is remembered per game, so switching games re-derives without an effect.
  const activeGame = useActiveGameStore((s) => s.gameId);
  const [picked, setPicked] = useState<{ game: string; profile: string } | null>(null);
  // A registered game (WP-H1) declares no canon profile: the view opens on the default profile's tab.
  const selectedProfileId = picked?.game === activeGame ? picked.profile : (authoringProfileOrNull(activeGame) ?? DEFAULT_CANON_PROFILE);
  const setSelectedProfileId = (profile: string) => setPicked({ game: activeGame, profile });
  const [editingId, setEditingId] = useState<string | null>(null);
  // '+ Add rule' opens a LOCAL draft: nothing is POSTed (or enters a prompt) until Save succeeds.
  const [draft, setDraft] = useState<ProjectRule | null>(null);
  // Deleting a law takes it out of every produce prompt for this profile; it is confirmed
  // through the shared ConfirmDialog (as entity Reset is), never fired on one click.
  const [pendingDelete, setPendingDelete] = useState<ProjectRule | null>(null);
  const hasUnsaved = useHasUnsent();
  // The editor takes the focus when it opens; closed, the focus goes back to the button that opened it.
  const view = useRef<HTMLDivElement>(null);
  const opener = useRef<string | null>(null);
  useEffect(() => {
    if (editingId !== null || !opener.current) return;
    [...(view.current?.querySelectorAll<HTMLElement>('[data-canon-open]') ?? [])].find((el) => el.dataset.canonOpen === opener.current)?.focus();
    opener.current = null;
  }, [editingId]);
  const selectedProfile = CANON_PROFILES[selectedProfileId];
  const drifted = driftCount(drift?.byProfile[selectedProfileId]);
  const undoable = (drift?.adopted ?? []).filter((a) => a.profile === selectedProfileId).length;
  const inheritedIds = new Set(selectedProfile.inheritsPof);
  const inheritedRules = selectedProfileId === DEFAULT_CANON_PROFILE
    ? []
    : rules.filter((rule) => profileOfRule(rule) === DEFAULT_CANON_PROFILE && inheritedIds.has(rule.id));

  const handleAdd = (category: RuleCategory) => {
    const id = `rule-${Date.now()}`;
    setDraft({
      id, category, scope: 'global', title: '', body: '',
      ...(selectedProfileId === DEFAULT_CANON_PROFILE ? {} : { profile: selectedProfileId }),
    });
    setEditingId(id);
    opener.current = keptNew(selectedProfileId, category);
  };

  const closeEditor = () => { setEditingId(null); setDraft(null); };

  // The store commits only what the server stored; a refusal is returned to the editor, which stays open.
  const handleSave = async (rule: ProjectRule) => {
    const r = await upsert(rule);
    if (r.ok) closeEditor();
    return r;
  };

  // Returned to ConfirmDialog: a refused delete keeps the dialog open naming the reason (Retry).
  const handleDelete = async (id: string) => {
    const r = await remove(id);
    if (r?.ok !== false && editingId === id) setEditingId(null);
    return r;
  };

  return (
    <div ref={view} style={{ overflow: 'auto', flex: 1, padding: '28px 36px' }}>
      <div style={{ maxWidth: 820 }}>
        <h2 className={t.fontBody} style={{ fontSize: 22, fontWeight: 700, color: t.inkDeep, margin: '0 0 4px' }}>{selectedProfile.title} Canon</h2>
        <p className={t.fontBody} style={{ fontSize: 14, color: t.muted, marginBottom: 28 }}>
          Laws &amp; references are injected only into Produce prompts for entities written for this profile&mdash;PoF&rsquo;s own entities for PoF, or ingested reference entities such as Diablo I for another profile.
        </p>
        <div style={LAB_TABBAR_SCOPE}><TabBar
          tabs={PROFILE_TABS}
          activeId={selectedProfileId}
          onChange={(profileId) => { setSelectedProfileId(profileId); opener.current = null; closeEditor(); setReviewOpen(false); }}
          layoutId="canon-profile-tab"
          accent={t.ink}
          ariaLabel="Canon profile"
          className="mb-7"
        /></div>

        {hydrateError && (
          <div role="alert" style={{ display: 'flex', alignItems: 'center', gap: 12, flexWrap: 'wrap', border: `1px solid ${t.bad}`, borderRadius: t.glass ? 10 : 0, padding: '10px 14px', marginBottom: 16 }}>
            <span className={t.fontMono} style={{ fontSize: 14, color: t.bad, flex: 1, minWidth: 220, overflowWrap: 'anywhere' }}>
              {`The canon database could not be read (${hydrateError}); these are the shipped seed laws, not what produce prompts carry.`}
            </span>
            <LabButton t={t} onClick={() => { void hydrate(); }}>Retry</LabButton>
          </div>
        )}

        {isBuiltInGameId(activeGame) && GAMES[activeGame].designDir && <CanonIntakePanel key={activeGame} t={t} gameId={activeGame} />}

        {(drifted > 0 || undoable > 0) && (
          <div role="status" style={{ display: 'flex', alignItems: 'center', gap: 12, flexWrap: 'wrap', border: `1px solid ${t.warn}`, borderRadius: t.glass ? 10 : 0, padding: '10px 14px', marginBottom: 16 }}>
            <span className={t.fontBody} style={{ fontSize: 14, color: t.text, flex: 1, minWidth: 220 }}>
              {drifted > 0
                ? `${drifted} ${drifted === 1 ? 'law' : 'laws'} changed upstream since this DB was seeded; your produce prompts still cite the old text.`
                : `Canon matches the shipped laws. ${undoable} adopted ${undoable === 1 ? 'law' : 'laws'} can still be undone.`}
            </span>
            <LabButton t={t} onClick={() => setReviewOpen((o) => !o)}>{reviewOpen ? 'Hide review' : 'Review drift'}</LabButton>
          </div>
        )}
        {(drifted > 0 || undoable > 0) && reviewOpen && <CanonDriftPanel t={t} profileId={selectedProfileId} />}

        {CATEGORIES.map((cat) => {
          const catRules = rules.filter((r) => r.category === cat && profileOfRule(r) === selectedProfileId);
          return (
            <section key={cat} style={{ marginBottom: 36 }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 12, marginBottom: 12 }}>
                <span className={t.fontMono} style={{ fontSize: 'var(--lab-fs-xs)', letterSpacing: '0.12em', textTransform: 'uppercase', color: t.ink, fontWeight: 600 }}>{cat}</span>
                <span style={{ flex: 1, height: 1, background: t.line }} />
                <button
                  onClick={() => handleAdd(cat)}
                  data-canon-open={keptNew(selectedProfileId, cat)}
                  className={t.fontMono}
                  style={{ fontSize: 'var(--lab-fs-xs)', cursor: 'pointer', background: 'transparent', border: `1px solid ${t.line}`, color: t.muted, padding: '4px 12px', borderRadius: t.glass ? 6 : 0 }}
                >
                  {hasUnsaved(keptNew(selectedProfileId, cat)) ? '+ Add rule · unsaved text' : '+ Add rule'}
                </button>
              </div>
              {draft?.category === cat && editingId === draft.id && (
                <CanonRuleEditor key={draft.id} t={t} rule={draft} keepAs={keptNew(selectedProfileId, cat)} onSave={handleSave} onClose={closeEditor} />
              )}
              {catRules.length === 0 && !(draft?.category === cat) && (
                <p className={t.fontBody} style={{ fontSize: 14, color: t.muted, fontStyle: 'italic' }}>No {cat} rules yet.</p>
              )}
              {catRules.map((rule) =>
                editingId === rule.id ? (
                  <CanonRuleEditor key={rule.id} t={t} rule={rule} keepAs={keptRule(rule)} onSave={handleSave} onClose={closeEditor} />
                ) : (
                  <CanonRuleCard key={rule.id} t={t} rule={rule} unsaved={hasUnsaved(keptRule(rule))} onEdit={() => { setDraft(null); setEditingId(rule.id); opener.current = keptRule(rule); }} onDelete={() => setPendingDelete(rule)} />
                )
              )}
            </section>
          );
        })}

        {selectedProfileId !== DEFAULT_CANON_PROFILE && (
          <section aria-label="Inherited from PoF" style={{ borderTop: `1px solid ${t.line}`, paddingTop: 20, marginBottom: 36 }}>
            <h3 className={t.fontMono} style={{ fontSize: 'var(--lab-fs-xs)', letterSpacing: '0.12em', textTransform: 'uppercase', color: t.ink, fontWeight: 600, margin: '0 0 4px' }}>Inherited from PoF</h3>
            <p className={t.fontBody} style={{ fontSize: 14, color: t.muted, margin: '0 0 12px' }}>Shared rules are read-only in this profile.</p>
            {inheritedRules.length === 0 && (
              <p className={t.fontBody} style={{ fontSize: 14, color: t.muted, fontStyle: 'italic' }}>No inherited rules available.</p>
            )}
            {inheritedRules.map((rule) => <CanonRuleCard key={rule.id} t={t} rule={rule} />)}
          </section>
        )}
      </div>
      <ConfirmDialog
        open={pendingDelete !== null}
        onClose={() => setPendingDelete(null)}
        onConfirm={() => (pendingDelete ? handleDelete(pendingDelete.id) : undefined)}
        title={`Delete “${pendingDelete?.title || 'Untitled'}”?`}
        description={`This law stops entering the ${selectedProfile.title} produce prompts it reaches today. There is no undo for a delete here.`}
        confirmLabel="Delete law"
      />
    </div>
  );
}
