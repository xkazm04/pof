/**
 * Voice casting (prototype `audition.js` `view` / `row`): the character beside its candidates, one shared
 * `AudioPlayer` per take; 1-9 listen, P picks the voice playing (once played through, `voice/castingRule.ts`), Linked time keeps the position when switching
 * voices, a take can be held across rounds, Blind listen hides names and verdicts. TEMP stock lines stay apart from
 * cast candidates and can never be cast. The open round takes the owner's verdicts (`VoiceVerdict.tsx`).
 */
import { useId, useState } from 'react';
import { Tooltip } from '@/components/ui/Tooltip';
import AudioPlayer from '../media/AudioPlayer';
import { AskForVoices } from '@/components/voice/castingParts';
import { voiceApiFor } from '@/components/voice/voiceApi';
import { noteHeard, playedThrough } from '@/components/voice/castingRule';
import { useGateToken } from '@/components/workroom/gate';
import { invalidateFloor } from '../data/floorSource';
import type { Take } from './docket';
import { Icon } from './Icon';
import { RoundBar } from './StudioMatter';
import { VoiceVerdict } from './VoiceVerdict';
import { markOf, openRound } from './voiceReply';
import { Question, Tag, type MatterProps } from './parts';
import { count, cap, hallDate } from './format';
import { at, atStr, num } from './json';
import c from './Casting.module.css';
import ui from './ui.module.css';

function TakeRow({ t, i, p }: { t: Take; i: number; p: MatterProps }) {
  const { q, update, media, onListen, listening } = p;
  const [about, setAbout] = useState(false);
  const aboutId = useId();
  const temp = !!t.line;
  const hide = q.blind && !temp;
  const held = q.hold === t.id;
  const name = temp ? t.line?.beat ?? t.label : hide ? `Take ${t.ref}` : `${i < 0 ? `${t.ref} · ` : ''}${t.label}`;
  const round = openRound(p.e);
  const judged = !!round?.writable && round.takes.includes(t);
  const chosen = judged && markOf(q, t) === 'cast';
  const hear = (a: EventTarget, ended?: boolean) => { if (judged && round?.id && playedThrough(a as HTMLMediaElement, ended)) noteHeard(round.id, t.id); };
  const cls = [c.take, temp ? c.temp : '', held ? c.held : '', listening === t.id ? c.active : '', chosen ? c.chosen : ''].filter(Boolean).join(' ');
  return (
    <div className={cls} data-option={t.id} data-sample={t.id} data-role="hall-audition-take"
      onTimeUpdate={(ev) => hear(ev.target)} onEnded={(ev) => hear(ev.target, true)}>
      <div className={c.main}>
        <div className={c.tname}>
          <b>{i < 0 ? 'Ref' : i + 1}</b>
          <strong>{name}</strong>
          {hide || temp ? null : t.verdict === 'cast' ? <Tag tone="success">Cast · R{t.round}</Tag> : t.verdict === 'iterate' ? <Tag>Iterate</Tag> : null}
        </div>
        {temp ? <p>{t.line?.text}</p> : null}
        <div className={c.track} data-role="hall-waveform">
          {t.audio ? (
            <AudioPlayer src={media(t.audio.path)} label={name} tag={temp ? 'TEMP' : undefined}
              peaks={t.audio.peaks} durationS={t.audio.seconds} rate={q.speed}
              linkedTime={q.link ? { t: p.clips.t, onSeek: p.clips.seek } : undefined} onPlay={() => onListen(t.id)} />
          ) : <span className={c.blank}>No sample recorded</span>}
        </div>
        {judged ? <VoiceVerdict t={t} name={name} roundId={round.id ?? ''} p={p} /> : null}
        {about && !hide ? <p id={aboutId} className={c.about}>{t.note ?? t.description}</p> : null}
      </div>
      <div className={c.act}>
        {!hide && (t.note || t.description) ? <button type="button" className={`${ui.btn} ${ui.sq}`} aria-label={`About ${name}`} aria-expanded={about} aria-controls={about ? aboutId : undefined} onClick={() => setAbout(!about)}><Icon name="info" size={17} /></button> : null}
        {temp ? null : (
          <>
            <Tooltip content={held ? 'Release reference' : 'Hold across rounds'}>
            <button type="button" className={`${ui.btn} ${ui.sq}`} aria-pressed={held} aria-label={held ? 'Release reference' : 'Hold across rounds'}
              onClick={() => update({ hold: held ? '' : t.id })}><Icon name="hold" size={18} /></button>
            </Tooltip>
          </>
        )}
      </div>
    </div>
  );
}

/** "Ask for voices" in the Hall: the Voice page's own control and token, under the game the voices are kept in. */
function HallAsk({ e, gameId }: { e: MatterProps['e']; gameId: string }) {
  const { base } = voiceApiFor(e.voiceStore ?? gameId);
  const gate = useGateToken(`${base}/gate`);
  return (
    <div className={c.ask}>
      <AskForVoices base={base} characterId={e.voice?.characterId ?? ''} request={e.voiceAsk} gate={gate.token} onChanged={() => invalidateFloor(gameId)} />
    </div>
  );
}

export function CastingMatter(p: MatterProps) {
  const { e, q, update, media, art, openRoom, play } = p;
  const v = e.voice;
  if (!v) return null;
  const rd = e.voiceRounds.find((r) => r.n === q.round);
  const takes = rd ? rd.takes : e.temp;
  const all = e.voiceRounds.flatMap((r) => r.takes);
  const fixed = all.find((t) => t.id === q.hold && !takes.includes(t));
  const cast = at(v, 'cast');
  const castId = atStr(cast, 'voiceId');
  const castRound = num(at(cast, 'round')) ?? e.voiceRounds.find((r) => r.takes.some((t) => t.id === castId))?.n ?? 0;
  const inGame = at(v, 'inGame');
  // The staged model carries `links.l1.rowId`; the live one `l1.id`.
  const rowId = atStr(at(at(v, 'links'), 'l1'), 'rowId') ?? atStr(at(v, 'l1'), 'id');
  const chips = e.voiceRounds.map((r) => ({ n: r.n, title: [hallDate(r.createdAt), r.brief ?? ''].filter(Boolean).join(' · ') }));
  const title = rd ? v.question : cast ? `TEMP lines · ${v.name}` : v.name;
  return (
    <>
      <Question title={title} lede={v.role}
        aside={rd && cast && castRound && !q.blind ? (
          <button type="button" className={`${ui.btn} ${ui.bordered}`} onClick={() => { if (q.round !== castRound) update({ round: castRound }); play(castId ?? ''); }}>
            <Icon name="wave" size={16} /> Hear cast · R{castRound}
          </button>
        ) : null} />
      {cast && openRound(e)?.takes.length ? (
        <div className={ui.remark} data-testid="hall-cast-meanwhile">Cast now: {atStr(cast, 'label') ?? 'a voice'}. Round {openRound(e)?.n} waits for your verdicts.</div>
      ) : null}
      {e.voiceStore && !openRound(e) ? <HallAsk key={e.id} e={e} gameId={p.d.gameId} /> : null}
      <div className={c.bar}>
        {e.voiceRounds.length || e.temp.length ? (
          <RoundBar rounds={chips} current={q.round} onRound={(n) => update({ round: n })}>
            {e.temp.length ? <button type="button" className={`${ui.btn} ${ui.bordered}`} aria-pressed={!q.round} onClick={() => update({ round: 0 })}>TEMP lines</button> : null}
          </RoundBar>
        ) : <Tag>No audition rounds</Tag>}
        <button type="button" className={`${ui.btn} ${ui.link}`} onClick={() => rowId && openRoom('characters', 'character', rowId)} disabled={!rowId}>Character file <Icon name="ext" size={14} /></button>
        {e.castIn ? <a className={`${ui.btn} ${ui.link}`} href={e.castIn}>Voice room <Icon name="ext" size={14} /></a> : null}
        <span className={ui.spacer} />
        {takes.length ? (
          <div className={c.buttons}>
            {rd ? <Tooltip content="Hide names and verdicts"><button type="button" className={`${ui.btn} ${ui.bordered}`} aria-pressed={q.blind} onClick={() => update({ blind: !q.blind })}><Icon name="wave" /> {q.blind ? 'Reveal names' : 'Blind listen'}</button></Tooltip> : null}
            <button type="button" className={`${ui.btn} ${ui.bordered}`} aria-label={`Playback speed ${q.speed}×, change`} onClick={() => update({ speed: q.speed === 1 ? 1.2 : q.speed === 1.2 ? 1.5 : 1 })}>{q.speed}×</button>
            <Tooltip content="Switch voices at the same elapsed time">
            <button type="button" className={`${ui.btn} ${ui.bordered}`} aria-pressed={q.link} onClick={() => update({ link: !q.link })}>
              <Icon name="link" /> {q.link ? 'Linked time' : 'From start'}
            </button>
            </Tooltip>
          </div>
        ) : null}
      </div>
      <div className={c.vgrid}>
        <article className={ui.card}>
          <div className={`${c.portrait} ${e.pic ? '' : c.sym}`}>
            {/* eslint-disable-next-line @next/next/no-img-element -- game art served as a file */}
            <img src={e.pic ? media(e.pic, 384) : art('voice')} alt={v.name} />
            {e.pic ? <span className={ui.stamp}>Game art</span> : null}
          </div>
          <div className={c.script}>
            {rd ? (
              <><div className={ui.label}>Shared audition line</div><p>“{rd.sampleText}”</p>{rd.ownerNote ? <div className={ui.remark}>Your note · {rd.ownerNote}</div> : null}</>
            ) : takes.length ? (
              <><div className={ui.label}>TEMP · Stock voice</div><p>{atStr(inGame, 'voice')}</p><p>{atStr(inGame, 'note')}</p><div className={ui.by}>{atStr(inGame, 'doc')}</div></>
            ) : (
              <><div className={ui.label}>Open casting</div><p>No cast or samples recorded.</p>{atStr(at(v, 'bible'), 'status') ? <p>{atStr(at(v, 'bible'), 'status')}</p> : null}</>
            )}
          </div>
        </article>
        <div className={c.panel}>
          {fixed ? <div className={c.fix}><TakeRow t={fixed} i={-1} p={p} /></div> : null}
          {takes.length ? takes.map((t, i) => <TakeRow key={t.id} t={t} i={i} p={p} />) : (
            <div className={`${ui.card} ${c.prompt}`}>
              <h3>No voices yet</h3>
              <p>{e.voiceAsk ? 'You asked for voices. They appear here when an agent brings them.' : 'Ask for voices, with a direction in your own words if you have one.'}</p>
            </div>
          )}
          {takes.length ? (
            <div className={c.legend}>
              {rd ? `${count(rd.takes.length, 'take')}${rd.takes[0]?.audio?.variant ? ` · ${rd.takes[0].audio.variant}` : ''}` : 'TEMP · Stock recordings'}
              {takes.some((t) => t.audio?.trimmed) ? ' · trimmed samples' : ''}{rd ? ` · ${cap(rd.status)}` : ''}
            </div>
          ) : null}
        </div>
      </div>
    </>
  );
}
