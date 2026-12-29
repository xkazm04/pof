import type { StudyRecord, StudyWorld } from '@/lib/studies/world';

export interface Standout { node: string; name: string; value: number; says: string }
export interface NumberField { path: string; label: string; count: number; missing: string[]; min: number; max: number; median: number; standouts: Standout[] }
export interface NumberRow { node: string; name: string; category?: string; href?: string; values: Record<string, number> }
export interface Numbers { collection: string; fields: NumberField[]; rows: NumberRow[] }

export interface Worth { node: string; name: string; gain: number; cost: number; worth: number; beatenBy?: { node: string; name: string } }
export interface WorthOf { list: Worth[]; left: { node: string; name: string; why: string }[] }
export interface Break { from: string; to: string; says: string }

const ascending = (a: number, b: number) => a - b;
const byName = (a: NumberRow | Worth, b: NumberRow | Worth) => a.name.localeCompare(b.name) || a.node.localeCompare(b.node);

function median(sorted: number[]) {
  const upper = Math.floor(sorted.length / 2);
  if (sorted.length % 2) return sorted[upper];
  const a = sorted[upper - 1], b = sorted[upper];
  const sum = a + b;
  return Number.isFinite(sum) ? sum / 2 : a / 2 + b / 2;
}

function entries(data: unknown, prefix = '', depth = 1): [string, number][] {
  if (!data || typeof data !== 'object' || Array.isArray(data)) return [];
  const found: [string, number][] = [];
  for (const [key, value] of Object.entries(data)) {
    const segment = key.replace(/[\\.]/g, '\\$&') || '\\0';
    const path = prefix ? prefix + '.' + segment : segment;
    if (typeof value === 'number' && Number.isFinite(value)) found.push([path, value]);
    else if (depth < 4) found.push(...entries(value, path, depth + 1));
  }
  return found;
}

function makeRow(record: StudyRecord, href?: string): NumberRow {
  const { node, name, category, data } = record;
  return {
    node, name, ...(category === undefined ? {} : { category }), ...(href ? { href } : {}),
    values: Object.fromEntries(entries(data)),
  };
}

function labelOf(path: string) {
  const words = path.replace(/\\([\\.0])|[._-]+/g, (_, escaped: string | undefined) =>
    escaped === '0' ? '(empty key)' : escaped ?? ' ',
  ).replace(/([a-z0-9])([A-Z])/g, '$1 $2').trim().toLowerCase();
  return words ? words[0].toUpperCase() + words.slice(1) : path;
}

function standouts(path: string, rows: NumberRow[], center: number, scale: number): Standout[] {
  if (rows.length < 5) return [];
  const measured = rows.map(({ node, name, values }) => ({
    node, name, value: values[path], distance: Math.abs(values[path] / scale - center / scale),
  }));
  const spread = median(measured.map(({ distance }) => distance).sort(ascending));
  return measured.filter(({ distance }) => distance > spread * 4.5)
    .sort((a, b) => b.distance - a.distance)
    .map(({ node, name, value }) => {
      const ratio = value / center;
      const multiple = center !== 0 && Math.sign(center) === Math.sign(value) && Number.isFinite(ratio)
        ? ' (' + Number(ratio.toPrecision(4)) + ' times the median)' : '';
      return { node, name, value, says: value + ' compared with a median of ' + center + multiple + '.' };
    });
}

export function numbersOf(world: StudyWorld, collection: string, category?: string): Numbers {
  const doors = new Map(world.nodes.filter(({ href }) => href).map(({ id, href }) => [id, href]));
  const rows = world.records
    .filter((record) => !record.unreadable && record.collection === collection && (category === undefined || record.category === category))
    .map((record) => makeRow(record, record.href ?? doors.get(record.node))).sort(byName);

  const withField = new Map<string, NumberRow[]>();
  for (const row of rows) {
    for (const path of Object.keys(row.values)) {
      const known = withField.get(path);
      if (known) known.push(row);
      else withField.set(path, [row]);
    }
  }

  const fields: NumberField[] = [];
  for (const [path, known] of withField) {
    if (known.length < 2) continue;
    const values = known.map((row) => row.values[path]).sort(ascending);
    const min = values[0], max = values[values.length - 1], center = median(values);
    // Halving extreme values keeps distances finite when the range crosses zero.
    const scale = Number.isFinite(max - min) ? 1 : 2;
    fields.push({
      path, label: labelOf(path), count: known.length, missing: rows.filter((row) => !Object.hasOwn(row.values, path)).map(({ node }) => node),
      min, max, median: center, standouts: standouts(path, known, center, scale),
    });
  }
  fields.sort((a, b) => b.count - a.count || a.path.localeCompare(b.path));
  return { collection, fields, rows };
}

export function worthOf(numbers: Numbers, gain: string, cost: string): WorthOf {
  const list: Worth[] = [], left: WorthOf['left'] = [];
  for (const { node, name, values } of numbers.rows) {
    const missing = [...new Set([gain, cost])].filter((path) => !Object.hasOwn(values, path));
    const worth = values[gain] / values[cost];
    if (missing.length) left.push({ node, name, why: 'Missing ' + missing.join(' and ') + '.' });
    else if (values[cost] <= 0) left.push({ node, name, why: 'Cost must be above zero.' });
    else if (!Number.isFinite(worth)) left.push({ node, name, why: 'Gain divided by cost is outside the numeric range.' });
    else list.push({ node, name, gain: values[gain], cost: values[cost], worth });
  }

  // At each cost, the best record seen so far is the best possible dominator.
  const preferred = (a: Worth, b: Worth) => b.gain - a.gain || a.cost - b.cost || byName(a, b);
  let best: Worth | undefined;
  for (const row of list.sort((a, b) => a.cost - b.cost || preferred(a, b))) {
    if (!best || preferred(row, best) < 0) best = row;
    if (best.gain > row.gain || best.cost < row.cost) row.beatenBy = { node: best.node, name: best.name };
  }
  list.sort((a, b) => b.worth - a.worth || byName(a, b));
  return { list, left };
}

export function stepsOf(numbers: Numbers, along: string, path: string) {
  const groups = new Map<number, number[]>();
  for (const { values } of numbers.rows) {
    if (!Object.hasOwn(values, along) || !Object.hasOwn(values, path)) continue;
    const group = groups.get(values[along]);
    if (group) group.push(values[path]);
    else groups.set(values[along], [values[path]]);
  }
  return [...groups].sort(([a], [b]) => a - b).map(([at, values]) => ({ at, value: median(values.sort(ascending)) }));
}

export function breaksOf(numbers: Numbers, along: string, path: string): Break[] {
  const steps = stepsOf(numbers, along, path);
  if (steps.length < 3) return [];
  const direction = Math.sign(steps[steps.length - 1].value - steps[0].value);
  return steps.slice(1).flatMap(({ at, value }, i) => {
    const before = steps[i];
    const change = Math.sign(value - before.value);
    return change === -direction && change !== 0
      ? [{ from: String(before.at), to: String(at), says: path + (change > 0 ? ' rises' : ' falls') + ' from ' + before.value + ' to ' + value + ' as ' + along + ' goes from ' + before.at + ' to ' + at + '.' }]
      : [];
  });
}
