import { afterEach, describe, expect, it, vi } from 'vitest';
import { warnOfInnerFormSubmit } from './inner-form-submit';

afterEach(() => {
  vi.restoreAllMocks();
});

describe('warnOfInnerFormSubmit', () => {
  it('warns one time for each inner form, with the name of the form', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    const searchForm = {};
    const newsletterForm = {};

    warnOfInnerFormSubmit('checkout', searchForm as EventTarget);
    warnOfInnerFormSubmit('checkout', searchForm as EventTarget);
    warnOfInnerFormSubmit('checkout', newsletterForm as EventTarget);

    expect(warn).toHaveBeenCalledTimes(2);
    expect(warn.mock.calls[0][0]).toContain('"checkout"');
    expect(warn.mock.calls[0][1]).toBe(searchForm);
    expect(warn.mock.calls[1][1]).toBe(newsletterForm);
  });

  it('writes nothing for an event without a target', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);

    warnOfInnerFormSubmit('checkout', null);

    expect(warn).not.toHaveBeenCalled();
  });
});
