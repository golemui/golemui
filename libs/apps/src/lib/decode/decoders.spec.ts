import { describe, expect, it } from 'vitest';
import { insideContainer, newDecodeContext, reportIssue, ROOT_PLACE } from './decoders';

describe('insideContainer', () => {
  it('gives no copy for a container whose issue is not in the full list', () => {
    const context = newDecodeContext();
    for (let count = 0; count < 100; count += 1) {
      reportIssue(context, 'INVALID_VALUE', '', 'An issue that fills the list.');
    }

    const copy = insideContainer({}, ROOT_PLACE, context, () => {
      reportIssue(context, 'INVALID_VALUE', '', 'An issue of the container.');
      return {};
    });

    expect(copy).toBeUndefined();
  });
});
