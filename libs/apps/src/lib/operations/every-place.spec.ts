import { describe, expect, it } from 'vitest';
import { validateAppDocument } from '../validate/validate-app-document';
import { applyOperations } from './apply-operations';
import { applyAtEveryPlace } from './every-place.spec.utils';
import { deepFreeze, newDocument, OPTIONS } from './operations.spec.utils';

// The test applies thousands of batches, and a computer of a CI service can be slow.
const EVERY_PLACE_TIMEOUT = 60_000;

describe('applyOperations at every place of a document', () => {
  it(
    'throws nothing, and gives only documents that the validator accepts',
    () => {
      const document = deepFreeze(newDocument());
      let checkCount = 0;

      const counts = applyAtEveryPlace(
        document,
        (batch) => applyOperations(document, deepFreeze(batch), OPTIONS),
        (result, batch) => {
          checkCount += 1;
          const isRight = result.ok
            ? validateAppDocument(result.value, OPTIONS).ok
            : result.issues[0].severity === 'error';
          expect(isRight, JSON.stringify(batch)).toBe(true);
        },
      );

      expect(document).toEqual(newDocument());
      expect(checkCount).toBeGreaterThan(3_000);
      expect(Object.keys(counts).sort()).toEqual([
        'add',
        'copy',
        'move',
        'remove',
        'removeWidget',
        'replace',
        'setProps',
        'test',
        'upsertWidget',
      ]);
      for (const [kind, { accepted, refused }] of Object.entries(counts)) {
        // 11 widgets have a name. No operation removes the row template, and the `split` needs both
        // of its children, so 8 removals are accepted.
        const leastCount = kind === 'removeWidget' ? 7 : 20;
        expect(accepted, `${kind} accepted`).toBeGreaterThan(leastCount);
        expect(refused, `${kind} refused`).toBeGreaterThan(20);
      }
    },
    EVERY_PLACE_TIMEOUT,
  );
});
