import { enableDevMode, type FormWidget } from '@golemui/core';
import { beforeAll, describe, expect, it } from 'vitest';
import { tooManyRowsHealthCode } from '../runtime/app-health-codes';
import type { AppHealth } from '../runtime/app-runtime-view';
import { appTexts, type AppTexts } from './app-texts';
import { pageErrorContent, widgetErrorContent } from './error-content';

const TEXTS: AppTexts = {
  ...appTexts(undefined),
  pageError: 'Text of a page error',
  tooManyRows: 'Text of too many rows',
  widgetError: 'Text of a widget error',
};

const errored = (health: Omit<AppHealth, 'status'>): AppHealth => ({
  status: 'errored',
  ...health,
});

/** The codes that belong to the library, with the text that the user sees for each one. */
const LIBRARY_CODES = [
  { code: 0, text: TEXTS.pageError },
  { code: 30, text: TEXTS.pageError },
  { code: tooManyRowsHealthCode - 1, text: TEXTS.pageError },
  { code: tooManyRowsHealthCode, text: TEXTS.tooManyRows },
  { code: tooManyRowsHealthCode + 1, text: TEXTS.pageError },
  { code: 999, text: TEXTS.pageError },
];

/** The codes that a host can give, and a health with no code. */
const HOST_CODES = [{ code: undefined }, { code: 1000 }, { code: 1001 }];

const badge = { kind: 'display', type: 'acme-badge', uid: 'total' } as FormWidget<string>;

/** The rules that are the same with and without `enableDevMode()`. */
function describeWhatDevModeDoesNotChange(): void {
  it('gives nothing for a page that works', () => {
    expect(pageErrorContent({ status: 'ok' }, TEXTS)).toBeUndefined();
    expect(pageErrorContent({ status: 'ok', message: 'Old', code: 30 }, TEXTS)).toBeUndefined();
  });

  it.each(HOST_CODES)('shows the message of the host above the page for the code $code', (host) => {
    const health = errored({ message: 'The <b>server</b> is away.', ...host });

    expect(pageErrorContent(health, TEXTS)).toStrictEqual({
      text: 'The <b>server</b> is away.',
      page: 'inert',
    });
  });

  describe.each(HOST_CODES)('for the code $code and no text of the host', (host) => {
    it.each([
      { name: 'no message', message: undefined },
      { name: 'an empty message', message: '' },
      { name: 'a message with only spaces', message: ' \n ' },
    ])('shows the fixed text above the page for $name', ({ message }) => {
      expect(pageErrorContent(errored({ message, ...host }), TEXTS)).toStrictEqual({
        text: TEXTS.pageError,
        page: 'inert',
      });
    });
  });

  it.each(LIBRARY_CODES)(
    'hides the page and gives no detail for the code $code with no message',
    ({ code, text }) => {
      expect(pageErrorContent(errored({ code }), TEXTS)).toStrictEqual({ text, page: 'hidden' });
      expect(pageErrorContent(errored({ code, message: '' }), TEXTS)).toStrictEqual({
        text,
        page: 'hidden',
      });
    },
  );
}

describe('the error contents without dev mode', () => {
  describeWhatDevModeDoesNotChange();

  it.each(LIBRARY_CODES)(
    'hides the page for the code $code, and does not show the technical message',
    ({ code, text }) => {
      const health = errored({ code, message: `[${code}] A technical message` });

      expect(pageErrorContent(health, TEXTS)).toStrictEqual({ text, page: 'hidden' });
    },
  );

  it('gives only the fixed text for a widget', () => {
    const error = new Error('A technical message');

    expect(widgetErrorContent(error, badge, TEXTS)).toStrictEqual({ text: TEXTS.widgetError });
  });
});

// The last block of the file, because nothing turns the dev mode off again.
describe('the error contents with dev mode', () => {
  beforeAll(() => enableDevMode());

  describeWhatDevModeDoesNotChange();

  it.each(LIBRARY_CODES)(
    'hides the page for the code $code, and gives the technical message as the detail',
    ({ code, text }) => {
      const message = `[${code}] A technical message`;

      expect(pageErrorContent(errored({ code, message }), TEXTS)).toStrictEqual({
        text,
        detail: message,
        page: 'hidden',
      });
    },
  );

  it('gives the type, the uid and the technical message of a widget as the detail', () => {
    const error = new Error('A technical message');

    expect(widgetErrorContent(error, badge, TEXTS)).toStrictEqual({
      text: TEXTS.widgetError,
      detail: 'acme-badge[total]: A technical message',
    });
  });
});
