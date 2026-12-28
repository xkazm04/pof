/**
 * What a part handed in: text as Markdown, pictures and audio from the thought's files, the files changed as a list,
 * and a variant choice where the recipe asks for one (1-9 or a click chooses; Enter records the pick).
 */
import { useState } from 'react';
import AudioPlayer from '../media/AudioPlayer';
import { PickButton, Tag, type MatterProps } from './parts';
import { Prose } from './Prose';
import { choiceId, thoughtPickOrder, type ThoughtItemView } from './thoughtModel';
import t from './Thought.module.css';
import ui from './ui.module.css';

const NoPicture = () => <p className={ui.by}>Its picture cannot be shown here.</p>;

/** One picture; when its file does not come, the words for it instead of the browser's broken image. */
function Picture({ src, alt }: { src: string; alt: string }) {
  const [failed, setFailed] = useState('');
  if (failed === src) return <NoPicture />;
  // eslint-disable-next-line @next/next/no-img-element -- a thought or Studio file served by its route
  return <img className={t.picture} src={src} alt={alt} onError={() => setFailed(src)} />;
}

type Props = MatterProps & { items: ThoughtItemView[]; canPick: boolean };

function Choices({ item, p }: { item: ThoughtItemView; p: Props }) {
  const order = thoughtPickOrder(p.e);
  if (!item.choices.length) {
    return item.needsPick ? <p className={ui.by}>Its variants are in the Decision Studio and cannot be read here.</p> : null;
  }
  return (
    <ul className={t.choices} aria-label={`${item.label}: variants`}>
      {item.choices.map((c) => {
        const id = choiceId(item.id, c.id);
        return (
          <li key={c.id} className={ui.card} data-option={id}>
            {c.image ? <Picture src={p.media(c.image)} alt={`Variant ${c.label}`} /> : c.noPicture ? <NoPicture /> : null}
            <strong>{c.label}</strong>
            <Prose text={c.text} />
            {item.picked === c.id ? <Tag tone="success">Picked</Tag>
              : p.canPick ? <PickButton id={id} n={order.indexOf(id) + 1} pressed={p.q.pick === id} onPick={p.pick} label={`${c.label} for ${item.label}`} /> : null}
          </li>
        );
      })}
    </ul>
  );
}

export function ThoughtItems(p: Props) {
  if (!p.items.length) return null;
  return (
    <ol className={t.items}>
      {p.items.map((item) => (
        <li key={item.id} className={ui.card} data-item={item.id}>
          <h3>{item.label}</h3>
          <Prose text={item.text} />
          {item.image ? <Picture src={p.media(item.image)} alt={item.label} /> : item.noPicture ? <NoPicture /> : null}
          {item.audio ? <AudioPlayer src={p.media(item.audio)} label={item.label} /> : null}
          {item.files.length ? (
            <ul className={t.files} aria-label={`${item.label}: files changed`}>{item.files.map((f) => <li key={f}>{f}</li>)}</ul>
          ) : null}
          <Choices item={item} p={p} />
        </li>
      ))}
    </ol>
  );
}
