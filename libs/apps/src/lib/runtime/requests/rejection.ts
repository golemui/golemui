import { isPlainObject } from '../../decode/describe-value.js';
import type { AppStepError } from '../runtime-core.js';

/** What the app reads of a rejection. */
export type Rejection = {
  readonly error: AppStepError;
  /** `true` when a part of `fields` is no message, so the app cannot show it. */
  readonly hasWrongFields: boolean;
};

const NO_MESSAGE = 'The request failed.';

function isText(value: unknown): value is string {
  return typeof value === 'string' && value.trim() !== '';
}

function readRejection(reason: object): Rejection {
  const { message, fields, code } = reason as { [key in keyof AppStepError]: unknown };
  // Many hosts write each key, with no value for an input that has no message.
  const written = Object.entries(isPlainObject(fields) ? fields : {}).filter(
    ([, value]) => value !== undefined && value !== null,
  );
  const messages = written
    .map(([path, value]) => ({ path, texts: [value].flat() }))
    .filter(({ texts }) => texts.length > 0 && texts.every(isText))
    .map(({ path, texts }) => [path, texts.join(' ')]);
  const isMissing = fields === undefined || fields === null;
  return {
    error: {
      message: isText(message) ? message : NO_MESSAGE,
      ...(messages.length > 0 ? { fields: Object.fromEntries(messages) } : {}),
      ...(isText(code) ? { code } : {}),
    },
    hasWrongFields: !isMissing && (!isPlainObject(fields) || messages.length < written.length),
  };
}

/**
 * Reads the three values that a page can show from a rejection of the host. Each other part of the
 * error is left out, because an error of a server can hold a secret.
 *
 * @param reason - What `run` threw or rejected with.
 * @returns The checked values. The message is a fixed text when the rejection has none.
 * @example
 * rejectionOf({ message: 'Not saved', fields: { name: ['Too short.'] }, stack: '...' });
 * // { error: { message: 'Not saved', fields: { name: 'Too short.' } }, ... }
 */
export function rejectionOf(reason: unknown): Rejection {
  try {
    return readRejection(Object(reason));
  } catch (fault) {
    // A key of the error can be a getter of the host that throws.
    console.error(fault);
    return { error: { message: NO_MESSAGE }, hasWrongFields: false };
  }
}
