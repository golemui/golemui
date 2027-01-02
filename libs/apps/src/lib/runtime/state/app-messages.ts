import type { I18nTranslator } from '@golemui/core';
import type { AppMessage, AppToast } from '../app-runtime-view.js';
import { MOST_WAITING_MESSAGES } from '../runtime-limits.js';

const STEP_FAILED_KEY = 'golemui.app.stepFailed';
const STEP_FAILED_TEXT = 'This did not work. Please try again.';

/**
 * Makes the message for a run that ended with a failed step. It says nothing about the reason,
 * because the text of a server is not written for the user.
 *
 * @param localization - The translator of the host.
 * @param onFault - Gets the error of a translator that throws. The user still gets the message.
 * @returns The message in the language of the host, or in English with no translation.
 */
export function failedStepToast(
  localization: I18nTranslator | undefined,
  onFault: (cause: unknown) => void,
): AppToast {
  let translation: unknown;
  try {
    translation = localization?.translate(STEP_FAILED_KEY, undefined, STEP_FAILED_TEXT);
  } catch (cause) {
    onFault(cause);
  }
  // A translator with no text for the key can give the key itself, or a value that is no text.
  const hasText =
    typeof translation === 'string' && translation !== '' && translation !== STEP_FAILED_KEY;
  const text = hasText ? String(translation) : STEP_FAILED_TEXT;
  return { level: 'error', text, failed: true };
}

/**
 * Adds a message for the component. The oldest one goes when too many wait.
 *
 * @param messages - The messages that wait now.
 * @param message - The new message.
 * @returns A new list.
 */
export function withMessage(
  messages: readonly AppMessage[],
  message: AppMessage,
): readonly AppMessage[] {
  return [...messages, message].slice(-MOST_WAITING_MESSAGES);
}

/**
 * Removes the messages that the component shows now.
 *
 * @param messages - The messages that wait now.
 * @param ids - The ids of the shown messages.
 * @returns A new list, or `messages` itself when no message has such an id.
 */
export function withoutMessages(
  messages: readonly AppMessage[],
  ids: readonly string[],
): readonly AppMessage[] {
  const left = messages.filter(({ id }) => !ids.includes(id));
  return left.length === messages.length ? messages : left;
}
