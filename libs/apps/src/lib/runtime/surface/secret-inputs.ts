/** The values of the prop `autocomplete` for a password, a one-time code and a card. */
const SECRET_AUTOCOMPLETE: ReadonlySet<string> = new Set([
  'current-password',
  'new-password',
  'one-time-code',
  'cc-number',
  'cc-csc',
]);

/**
 * Says if an input has a secret value, so that the runtime does not keep it after the page.
 *
 * @param props - The props of the input.
 * @returns `true` for an input whose `autocomplete` names a password, a one-time code, a card
 * number or a card code. The value can have more words, such as `billing cc-number`. A value that
 * is not known before the form runs, such as an expression, also gives `true`.
 */
export function isSecretInput(props: { readonly [name: string]: unknown } | undefined): boolean {
  return Object.entries(props ?? {}).some(
    ([key, value]) => key.split('.')[0] === 'autocomplete' && isSecretWord(value),
  );
}

function isSecretWord(value: unknown): boolean {
  if (typeof value !== 'string') {
    // An object is a translation, and only the form knows its text.
    return typeof value === 'object' && value !== null;
  }
  return (
    value.includes('{{') ||
    value
      .toLowerCase()
      .split(/\s+/)
      .some((word) => SECRET_AUTOCOMPLETE.has(word))
  );
}
