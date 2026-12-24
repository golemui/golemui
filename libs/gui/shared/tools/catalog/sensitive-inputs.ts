import type { AppCatalogEntry } from '@golemui/apps';
import type { WidgetList } from './build-catalog';

/**
 * The gui inputs whose value is secret, such as a password. A schema file does not mark such a
 * value, so this list names the inputs. An input that is secret only with some values of its prop
 * `autocomplete`, such as a `textinput` for a card number, is not in the list.
 */
export const guiSensitiveTypes: readonly string[] = ['password', 'otp'];

/** The words in the name of an input whose value is secret. */
const SECRET_WORDS = [
  /password|passcode|secret/i,
  // The three letters of a one-time code are also in other words, such as "hotpink". So they count
  // only at the start, at the end and with the capital letter of a new word.
  /^otp|otp$/i,
  /O(?:tp|TP)/,
];

/**
 * Stops when the list and the inputs do not agree. A runtime would keep the text of a new password
 * input that is not in the list, and nobody would get a message.
 *
 * @param widgetLists - The widget types of each kind.
 * @param sensitiveTypes - The inputs whose value is secret.
 */
export function checkSensitiveTypes(
  widgetLists: readonly WidgetList[],
  sensitiveTypes: readonly string[],
): void {
  const inputs = widgetLists.flatMap(({ kind, types }) => (kind === 'input' ? types : []));
  for (const widgetType of sensitiveTypes) {
    if (!inputs.includes(widgetType)) {
      throw new Error(`The list of the secret inputs names "${widgetType}", which is no input.`);
    }
  }
  for (const widgetType of inputs) {
    const hasSecretWord = SECRET_WORDS.some((words) => words.test(widgetType));
    if (hasSecretWord && !sensitiveTypes.includes(widgetType)) {
      throw new Error(
        `The name of the input "${widgetType}" says that its value is secret, but the list in ` +
          'tools/catalog/sensitive-inputs.ts does not name it. Add it to the list. When its value ' +
          'is not secret, change the words of this check.',
      );
    }
  }
}

/**
 * Gives the key `sensitive` of a catalog entry.
 *
 * @param widgetType - The widget type.
 * @param sensitiveTypes - The inputs whose value is secret.
 * @returns An object with the key, or an empty one for a type that the list does not name.
 */
export function sensitiveOf(
  widgetType: string,
  sensitiveTypes: readonly string[],
): Pick<AppCatalogEntry, 'sensitive'> {
  return sensitiveTypes.includes(widgetType) ? { sensitive: true } : {};
}
