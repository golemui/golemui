import { expect, it } from 'vitest';
import type { AppDocument } from '../../format/app-document.js';
import { nameWidgets } from '../../operations/name-widgets.js';
import { type CompiledSurface, compileSurface } from '../compile/compile-surface.js';
import { openSurface } from '../testing/open-surface.js';
import { CATALOG } from '../testing/spec-catalog.js';
import { input, type Json, repeater } from '../testing/widgets.js';

const SEQUENCE_COUNT = 1_500;
const START_NUMBER = 20_261_224;
// A computer of a CI service can be slow.
const RANDOM_SEQUENCES_TIMEOUT = 60_000;

/** A generator of numbers from 0 to below 1 (mulberry32). The same start gives the same numbers. */
function randomNumbers(start: number): () => number {
  let state = start;
  return () => {
    state = (state + 0x6d2b79f5) | 0;
    let mixed = Math.imul(state ^ (state >>> 15), 1 | state);
    mixed = (mixed + Math.imul(mixed ^ (mixed >>> 7), 61 | mixed)) ^ mixed;
    return ((mixed ^ (mixed >>> 14)) >>> 0) / 4_294_967_296;
  };
}

const PICKER = { type: 'dateTimePicker' };
const RANGE = { type: 'rangePicker' };
const TAGS = { type: 'tags' };

/** The ways in which a page can show each part of its data. */
const WAYS: Record<string, Json[][]> = {
  codes: [
    [],
    [input('codes', TAGS)],
    [repeater('codes', [input('codes.items')])],
    [input('codes.0')],
    [input('codes.0'), input('codes.1')],
  ],
  address: [
    [],
    [input('address')],
    [input('address.city')],
    [input('address.zip')],
    [input('address.geo')],
    [input('address.geo.lat')],
  ],
  times: [
    [],
    [input('times', TAGS)],
    [repeater('times', [input('times.items')])],
    [repeater('times', [input('times.items', PICKER)])],
    [input('times.0', PICKER)],
  ],
  visit: [
    [],
    [input('visit')],
    [input('visit', RANGE)],
    [input('visit.start', PICKER), input('visit.end', PICKER)],
    [input('visit.start'), input('visit.end', PICKER)],
  ],
  rows: [
    [],
    [input('rows', TAGS)],
    [repeater('rows', [input('rows.items.name'), input('rows.items.at', PICKER)])],
    [repeater('rows', [input('rows.items.name'), input('rows.items.at')])],
    [repeater('rows', [input('rows.items.name'), input('rows.items.times', TAGS)])],
    [repeater('rows', [repeater('rows.items.times', [input('rows.items.times.items', PICKER)])])],
    [input('rows.0.name'), input('rows.1.at', PICKER)],
  ],
};

const TIMES = [
  '2026-01-01T09:00:00.250Z',
  '2026-11-01T06:30:00Z',
  '2026-11-01T05:30:00Z',
  '2026-07-01T00:00:00+02:00',
];

/** The number of the way of each part. */
type Ways = Record<string, number>;

type Action =
  | { type: 'define'; ways: Ways }
  | { type: 'error' | 'fill' | 'save' }
  | { type: 'write'; note: string };

interface Sequence {
  readonly data: Json;
  readonly first: Ways;
  readonly actions: readonly Action[];
}

function compiled(body: Json[]): CompiledSurface {
  const document = nameWidgets({ pages: { page: { body } } } as unknown as AppDocument);
  return compileSurface({ states: {}, body: document.pages['page'].body }, CATALOG, true);
}

const bodyOf = (ways: Ways): Json[] => [
  ...Object.entries(ways).flatMap(([part, way]) => WAYS[part][way]),
  input('note'),
];

function randomSequence(random: () => number): Sequence {
  const pick = <Item>(list: readonly Item[]): Item => list[Math.floor(random() * list.length)];
  const parts = Object.keys(WAYS).filter(() => random() < 0.6);
  const ways = (): Ways =>
    Object.fromEntries(parts.map((part) => [part, Math.floor(random() * WAYS[part].length)]));
  const hasIds = random() < 0.5;
  const row = (id: number) => ({
    ...(hasIds ? { id } : {}),
    name: `row ${id}`,
    at: pick(TIMES),
    times: [pick(TIMES), pick(TIMES)],
  });
  const data = {
    note: 'first',
    codes: ['a', 'b', 'c'],
    address: { city: 'Paris', zip: '1', geo: { lat: 1, lon: 2 } },
    times: [pick(TIMES), pick(TIMES)],
    visit: { start: pick(TIMES), end: pick(TIMES), room: 'A' },
    rows: [1, 2, 3].map(row),
  };
  const action = (index: number): Action =>
    pick<() => Action>([
      () => ({ type: 'define', ways: ways() }),
      () => ({ type: 'define', ways: ways() }),
      () => ({ type: 'define', ways: ways() }),
      () => ({ type: 'error' }),
      () => ({ type: 'fill' }),
      () => ({ type: 'save' }),
      () => ({ type: 'write', note: `text ${index}` }),
    ])();
  const count = 1 + Math.floor(random() * 6);
  return {
    data,
    first: ways(),
    actions: Array.from({ length: count }, (_, index) => action(index)),
  };
}

/** What a person, a request and the host get of a form. */
function resultOf({ surface }: ReturnType<typeof openSurface>): Json {
  return {
    sent: surface.data(),
    shown: surface.store.getState().data,
    typedPaths: surface.typedPaths(),
    typedText: surface.typedText(),
    isUnsaved: surface.hasUnsavedChanges(),
  };
}

/** Does the actions, and gives the result of the form and of one that starts with the last ways. */
function resultsOf({ data, first, actions }: Sequence): [changed: Json, started: Json] {
  const opened = openSurface(bodyOf(first));
  const { surface, form } = opened;
  surface.fill(structuredClone(data));
  let record: Json = data;
  let last = first;
  let note: string | undefined;
  let hasError = false;
  const setError = (isOn: boolean) => {
    hasError = isOn;
    surface.setHostError(isOn ? { status: 'errored', message: 'Offline', code: 2000 } : null);
  };
  for (const action of actions) {
    switch (action.type) {
      case 'define':
        last = action.ways;
        surface.replaceDefinition(compiled(bodyOf(last)), {});
        break;
      case 'error':
        setError(!hasError);
        break;
      case 'fill':
        surface.fill(structuredClone(record));
        break;
      case 'write':
        note = action.note;
        form.type('note', note);
        break;
      case 'save':
        record = JSON.parse(JSON.stringify(surface.data()));
        surface.markSaved(surface.data());
        note = undefined;
        break;
    }
    // The runtime calls it after each change.
    surface.settle();
  }
  setError(false);
  surface.settle();

  const started = openSurface(bodyOf(last));
  started.surface.fill(structuredClone(record));
  if (note !== undefined) {
    started.form.type('note', note);
  }
  return [resultOf(opened), resultOf(started)];
}

it(
  'gives the same result with new definitions as with the last one from the start',
  () => {
    const random = randomNumbers(START_NUMBER);
    for (let index = 0; index < SEQUENCE_COUNT; index += 1) {
      const sequence = randomSequence(random);

      const [changed, started] = resultsOf(sequence);

      expect(changed, JSON.stringify(sequence)).toEqual(started);
    }
  },
  RANDOM_SEQUENCES_TIMEOUT,
);
