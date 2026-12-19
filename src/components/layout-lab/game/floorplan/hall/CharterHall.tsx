'use client';

/**
 * Vision's hall, the charter: the vision view's lead (scope toward the whole) and the launch line, compact (the full
 * scope opens with the Vision card's Detail), then one card per
 * decision area the room gathers (vision, play, systems, ship, rights): each decision as a line (mark, label, the
 * answer or draft in one clipped line), every line opening its decision. An area the agent drew a hall for has a
 * "Detail" button that opens that view in the third layer, so the charter stays one screen.
 * A line's text is read through /decide's Markdown parser as plain text (marks dropped: the line is a button, and a
 * link inside a button would be a control inside a control). A decision with a Decision Studio exploration carries
 * its picture under its line: the winning variant at 40 px with Open in Decide, or the live round's tiles.
 */
import { useState } from 'react';
import type { StatusSnapshot } from '@pof-std/contracts';
import { plainInline } from '@/components/decide/inlineMarkdown';
import { Block, HallBlocks } from '../blocks/Block';
import { MilestoneLine } from '../blocks/MilestoneLine';
import { MarkGlyph } from '../DecisionMark';
import { markName } from '../model';
import { areaLabel, hallLayoutOf, type Room } from '../planModel';
import { FpModal } from '../production/FpModal';
import { useStudioMedia } from './useStudioMedia';
import { DecisionMedia } from './VariantStrip';

export function CharterHall({ snap, room, onOpen }: { snap: StatusSnapshot; room: Room; onOpen: (dimension: string) => void }) {
  const [detail, setDetail] = useState<string | null>(null);
  const { media, refetch } = useStudioMedia(snap.gameId, snap.asOf);
  const { lead } = hallLayoutOf(room.view);
  const areas = room.area.def.areas;
  const detailBlocks = detail ? (snap.views?.[detail]?.hall ?? snap.views?.[detail]?.room ?? []) : [];
  return (
    <div className="fp-charter" data-testid="fp-charter">
      {(lead || room.timeline) && (
        <div className="fp-charter-lead">
          {lead && <Block b={lead} density="room" />}
          {room.timeline && <MilestoneLine t={room.timeline} asOf={snap.asOf} density="room" />}
        </div>
      )}
      <div className="fp-charter-grid">
        {areas.map((a) => {
          const ds = room.area.decisions.filter((d) => d.area === a);
          if (!ds.length) return null;
          const hasDetail = !!(snap.views?.[a]?.hall || (a !== 'vision' && snap.views?.[a]?.room));
          return (
            <section key={a} className="fp-ccard" aria-label={areaLabel(snap, a)} data-area={a}>
              <h4 className="fp-ccard-h">
                <b>{areaLabel(snap, a)}</b>
                {hasDetail && <button type="button" className="fp-ccard-more focus-ring" onClick={() => setDetail(a)}>Detail</button>}
              </h4>
              <ul>
                {ds.map((d) => {
                  const text = plainInline(d.answer ?? d.proposal ?? (d.state === 'na' ? d.reason ?? 'Not needed' : d.question));
                  return (
                    <li key={d.id}>
                      <button type="button" className="fp-ccard-row focus-ring" onClick={() => onOpen(d.id)} aria-label={`${markName(d)}: ${text}`}>
                        <MarkGlyph kind={d.mark} size={14} />
                        <b>{d.label}</b>
                        <span title={text}>{text}</span>
                      </button>
                      <DecisionMedia gameId={snap.gameId} dimension={d.id} name={d.label} media={media[d.id]} size="sm" onPicked={refetch} />
                    </li>
                  );
                })}
              </ul>
            </section>
          );
        })}
      </div>
      {detail && (
        <FpModal open onClose={() => setDetail(null)} title={`${areaLabel(snap, detail)}: detail`} wide>
          {detailBlocks.length ? <HallBlocks blocks={detailBlocks} /> : <p className="fp-small">Nothing drawn.</p>}
        </FpModal>
      )}
    </div>
  );
}
