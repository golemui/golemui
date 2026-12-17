export type ChartKeyFinding = {
  path: string;
  message: string;
  suggestion: string;
};

/** `rows`, `x` or `series`, alone or with a state suffix (`rows.compact`). */
const DATA_KEY = /^(rows|x|series)(?:\.([^.]+))?$/;

type Prop = 'rows' | 'x' | 'series';

/**
 * Lint for the keys of a `chart`, which its JSON Schema cannot express: the schema can't tie `x`
 * and `series[].key` to the keys of the rows.
 *
 * When `rows` is a list written in the definition, `x` and each `series[].key` must name a key
 * that at least one row has. A key that no row has draws nothing: an axis with no categories, or
 * a series with no values. Each state is checked with its own `rows`, `x` and `series`, the props
 * as written overridden by the keys of the state.
 *
 * A chart with no rows, or with rows from the data (`"rows": "{{ $form.sales }}"`), is not
 * checked: the lint can't know the keys.
 */
export function lintChartKeys(formDefinition: unknown): ChartKeyFinding[] {
  const findings: ChartKeyFinding[] = [];
  walk(formDefinition, '', findings);
  return findings;
}

function walk(node: unknown, path: string, out: ChartKeyFinding[]): void {
  if (node === null || typeof node !== 'object') return;
  if (Array.isArray(node)) {
    node.forEach((item, i) => walk(item, `${path}/${i}`, out));
    return;
  }
  const obj = node as Record<string, unknown>;
  if (obj['type'] === 'chart' && obj['kind'] === 'display' && isObject(obj['props'])) {
    out.push(...checkChart(obj, path));
  }
  for (const [key, value] of Object.entries(obj)) {
    walk(value, `${path}/${key}`, out);
  }
}

function checkChart(chart: Record<string, unknown>, path: string): ChartKeyFinding[] {
  const props = chart['props'] as Record<string, unknown>;
  const name = typeof chart['uid'] === 'string' ? `The chart "${chart['uid']}"` : 'This chart';

  const states = new Set<string | undefined>([undefined]);
  for (const key of Object.keys(props)) {
    const state = DATA_KEY.exec(key)?.[2];
    if (state) states.add(state);
  }

  // A key that two states read from the same prop is reported once.
  const findings = new Map<string, ChartKeyFinding>();
  for (const state of states) {
    const resolve = (prop: Prop) => {
      const key = state !== undefined && `${prop}.${state}` in props ? `${prop}.${state}` : prop;
      return { key, value: props[key] };
    };
    const rows = resolve('rows');
    if (!Array.isArray(rows.value) || rows.value.length === 0) continue;
    const rowKeys = new Set(rows.value.flatMap((row) => (isObject(row) ? Object.keys(row) : [])));
    const known = list([...rowKeys]);
    const where = state ? ` in the state "${state}"` : '';

    const x = resolve('x');
    if (typeof x.value === 'string' && x.value !== '' && !rowKeys.has(x.value)) {
      const at = `${path}/props/${x.key}`;
      findings.set(at, {
        path: at,
        message: `${name} reads its categories from "${x.value}" in \`${x.key}\`${where}, but no row of \`${rows.key}\` has that key, so the chart has no categories.`,
        suggestion: `Set \`${x.key}\` to a key of the rows (${known}), or add "${x.value}" to the rows.`,
      });
    }

    const series = resolve('series');
    if (!Array.isArray(series.value)) continue;
    series.value.forEach((entry, index) => {
      if (!isObject(entry) || typeof entry['key'] !== 'string' || entry['key'] === '') return;
      if (rowKeys.has(entry['key'])) return;
      const at = `${path}/props/${series.key}/${index}/key`;
      findings.set(at, {
        path: at,
        message: `${name} draws the series "${entry['key']}" in \`${series.key}\`${where}, but no row of \`${rows.key}\` has that key, so the series draws nothing.`,
        suggestion: `Set the series' \`key\` to a key of the rows (${known}), or add "${entry['key']}" to the rows.`,
      });
    });
  }
  return [...findings.values()];
}

function isObject(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function list(keys: string[]): string {
  return keys.length > 0 ? keys.map((key) => `"${key}"`).join(', ') : 'the rows have no keys';
}
