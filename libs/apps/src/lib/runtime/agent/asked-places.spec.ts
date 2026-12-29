import { describe, expect, it } from 'vitest';
import { childPointer } from '../../decode/json-pointer.js';
import type { AppChangeToApprove } from '../app-runtime-options.js';
import { agentDocument, agentRequests, agentWritableKeys } from '../fixtures/agent-app.js';
import { runApp } from '../testing/run-app.js';
import { type AskedPlace, askedPlaces } from './asked-places.spec.utils.js';

/** No request answers, because the loop looks only at the question. */
const requests = Object.fromEntries(
  Object.entries(agentRequests).map(([id, request]) => [
    id,
    { ...request, run: () => new Promise(() => undefined) },
  ]),
);

/** Sends one batch to a new app, and writes the answer in the words of the list. */
async function answerOf({ operations }: AskedPlace): Promise<string> {
  const changes: AppChangeToApprove[] = [];
  const { runtime } = runApp(agentDocument, {
    requests,
    options: {
      agentWritable: agentWritableKeys,
      approveChange: (change) => changes.push(change) > 0,
    },
  });
  const result = await runtime.applyOperations(operations);
  runtime.dispose();
  if (!result.ok) {
    return changes.length === 0 ? 'refused' : 'asked, and refused after the answer';
  }
  const places = changes.flatMap(({ reasons }) =>
    reasons.flatMap(({ page, dialog }) => page ?? dialog ?? []),
  );
  return changes.length === 0 ? 'no' : wordsForQuestion(places);
}

/** Lists the JSON Pointer of each value of a document. */
function placesIn(value: unknown, pointer = ''): string[] {
  if (typeof value !== 'object' || value === null) {
    return [pointer];
  }
  const inside = Object.entries(value).flatMap(([key, item]) =>
    placesIn(item, childPointer(pointer, key)),
  );
  return pointer === '' ? inside : [pointer, ...inside];
}

function wordsForQuestion(places: readonly string[]): string {
  return ['yes', ...[...new Set(places)].sort()].join(' ');
}

describe('each place of a document', () => {
  it('asks the host exactly for the places of the list', async () => {
    const wrong: object[] = [];
    for (const place of askedPlaces) {
      const { asked, surfaces, why, operations } = place;
      const expected = asked === 'yes' ? wordsForQuestion(surfaces) : asked;
      const answer = await answerOf(place);
      if (answer !== expected) {
        wrong.push({ place: place.place, expected, answer, why, operations });
      }
    }

    expect(wrong).toEqual([]);
  }, 60_000);

  it('has an answer for each place of the example', () => {
    const known = new Set(askedPlaces.map(({ place }) => place));

    expect(placesIn(agentDocument).filter((place) => !known.has(place))).toEqual([]);
  });
});
