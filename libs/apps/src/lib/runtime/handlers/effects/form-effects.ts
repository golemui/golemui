import { isPlainObject } from '../../../decode/describe-value.js';
import { isClickOrSubmit } from '../../requests/request-permission.js';
import { jsonOf, redactedTextFailed, stepFailed } from '../step-failure.js';
import { DONE, type Effect, PAGE_GONE, ROW_GONE } from './step-work.js';

type Messages = { [path: string]: string | readonly string[] | null };

function isMessage(value: unknown): value is Messages[string] {
  return (
    value === null ||
    typeof value === 'string' ||
    (Array.isArray(value) && value.every((text) => typeof text === 'string'))
  );
}

/** Reads the map of messages. A failed request with no `fields` gives `undefined`. */
function messagesOf(issues: unknown): Messages {
  if (issues !== undefined && issues !== null && !isPlainObject(issues)) {
    throw stepFailed('The messages must be an object with the path of an input at each key.');
  }
  const messages: [string, Messages[string]][] = [];
  for (const [path, message] of Object.entries(issues ?? {})) {
    if (isMessage(message)) {
      messages.push([path, message]);
    } else if (message !== undefined) {
      // The issue does not name the path, because the server chose it.
      throw stepFailed('Each message must be a text or a list of texts.');
    }
  }
  return Object.fromEntries(messages);
}

/** Shows the messages of each input. The run ends when the form is not valid. */
export const validate: Effect<'validate'> = (_step, { place, start }) => {
  const form = place.form();
  if (form === undefined) {
    return { skipped: PAGE_GONE, endsRun: true };
  }
  // While the user types in one tab, another one must not open.
  const opensPart = isClickOrSubmit(start.cause) && !form.isTypedAfter(start.data);
  return { endsRun: !form.validate({ opensPart }) };
};

/**
 * Writes a value into the form, as if the user typed it. It fails for a value that was copied from
 * `$event.data` with the place of a secret value in it.
 */
export const formData: Effect<'formData'> = ({ path, value }, { place, compute }) => {
  const form = place.form();
  if (form === undefined) {
    return { skipped: PAGE_GONE };
  }
  const newValue = jsonOf(compute(value));
  if (form.writesRedactedText(path, newValue)) {
    throw redactedTextFailed();
  }
  place.write(form, path, newValue);
  return DONE;
};

/** Shows messages at the inputs. An input that the user changed after the event gets none. */
export const formErrors: Effect<'formErrors'> = ({ issues }, work) => {
  const { core, start, place, compute, failedRequests } = work;
  const form = place.form();
  if (form === undefined || place.hasOtherRecord()) {
    return { skipped: PAGE_GONE };
  }
  const isShown = form.setErrors(messagesOf(compute(issues)), start.data, place.written());
  failedRequests.noteShown('inputMessage', () => core.isOnScreen(form.key) && isShown());
  return DONE;
};

/** Changes a prop of a widget, only in the row of the event when a row started the handler. */
export const formProp: Effect<'formProp'> = ({ uid, prop, value }, { start, place, compute }) => {
  const form = place.form();
  if (form === undefined) {
    return { skipped: PAGE_GONE };
  }
  const isChanged = form.setProp(uid, prop, jsonOf(compute(value)), start.row?.now());
  return isChanged ? DONE : { skipped: ROW_GONE };
};
