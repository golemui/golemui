export type ChartKeyFinding = {
  path: string;
  message: string;
  suggestion: string;
};

/** `rows`, `x` or `series`, alone or with a state suffix (`rows.compact`). */
const DATA_KEY = /^(rows|x|series)(?:\.([^.]+))?$/;
/** `chartType` or `series`, alone or with a state suffix (`series.compact`). */
const PIE_KEY = /^(chartType|series)(?:\.([^.]+))?$/;

type Prop = 'chartType' | 'rows' | 'x' | 'series';
type Check = (chart: Record<string, unknown>, path: string) => ChartKeyFinding[];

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
  walk(formDefinition, '', checkKeys, findings);
  return findings;
}

/**
 * Lint for a pie with more than one series, which its JSON Schema cannot express: the keywords of
 * a widget catalog have no `if`/`then`. A pie draws the first series only, so the others are left
 * out of the chart. The chart still draws, so these are warnings. Each state is checked with its
 * own `chartType` and `series`. A `chartType` or a `series` from the data is not checked.
 */
export function lintPieSeries(formDefinition: unknown): ChartKeyFinding[] {
  const findings: ChartKeyFinding[] = [];
  walk(formDefinition, '', checkPie, findings);
  return findings;
}

function walk(node: unknown, path: string, check: Check, out: ChartKeyFinding[]): void {
  if (node === null || typeof node !== 'object') return;
  if (Array.isArray(node)) {
    node.forEach((item, i) => walk(item, `${path}/${i}`, check, out));
    return;
  }
  const obj = node as Record<string, unknown>;
  if (obj['type'] === 'chart' && obj['kind'] === 'display' && isObject(obj['props'])) {
    out.push(...check(obj, path));
  }
  for (const [key, value] of Object.entries(obj)) {
    walk(value, `${path}/${key}`, check, out);
  }
}

/** The name of a chart in a message: its uid, when it has one. */
function chartName(chart: Record<string, unknown>): string {
  return typeof chart['uid'] === 'string' ? `The chart "${chart['uid']}"` : 'This chart';
}

/**
 * The states a chart's props name with the keys that `pattern` matches, and the props as written
 * (`undefined`), each with a reader of a prop in that state: the key of the state, when the props
 * have it, or the prop as written.
 */
function states(props: Record<string, unknown>, pattern: RegExp) {
  const names = new Set<string | undefined>([undefined]);
  for (const key of Object.keys(props)) {
    const state = pattern.exec(key)?.[2];
    if (state) names.add(state);
  }
  return [...names].map((state) => ({
    where: state ? ` in the state "${state}"` : '',
    resolve: (prop: Prop) => {
      const key = state !== undefined && `${prop}.${state}` in props ? `${prop}.${state}` : prop;
      return { key, value: props[key] };
    },
  }));
}

function checkKeys(chart: Record<string, unknown>, path: string): ChartKeyFinding[] {
  const props = chart['props'] as Record<string, unknown>;
  const name = chartName(chart);

  // A key that two states read from the same prop is reported once.
  const findings = new Map<string, ChartKeyFinding>();
  for (const { where, resolve } of states(props, DATA_KEY)) {
    const rows = resolve('rows');
    if (!Array.isArray(rows.value) || rows.value.length === 0) continue;
    const rowKeys = new Set(rows.value.flatMap((row) => (isObject(row) ? Object.keys(row) : [])));
    const known = list([...rowKeys]);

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

function checkPie(chart: Record<string, unknown>, path: string): ChartKeyFinding[] {
  const props = chart['props'] as Record<string, unknown>;
  const name = chartName(chart);

  // A series list that two states draw as a pie is reported once.
  const findings = new Map<string, ChartKeyFinding>();
  for (const { where, resolve } of states(props, PIE_KEY)) {
    if (resolve('chartType').value !== 'pie') continue;
    const series = resolve('series');
    if (!Array.isArray(series.value) || series.value.length < 2) continue;
    const first = series.value[0];
    const drawn = isObject(first) && typeof first['key'] === 'string' ? ` "${first['key']}"` : '';
    const at = `${path}/props/${series.key}`;
    findings.set(at, {
      path: at,
      message: `${name} is a pie with ${series.value.length} series in \`${series.key}\`${where}, but a pie draws the first series only${drawn ? `,${drawn}` : ''}: the others are not in the chart.`,
      suggestion: `Keep one series in \`${series.key}\`, or use a \`bar\` chart to compare the series.`,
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
