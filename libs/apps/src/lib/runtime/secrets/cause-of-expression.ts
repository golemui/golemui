/** The end of a message about an expression that throws. */
export const WHERE_CAUSE_IS =
  'The option "devTools: true" writes the cause to the console. The cause can have a value that ' +
  'the user typed.';

/** The end of an issue about args that are no JSON. */
export const WHERE_PLACES_ARE =
  'The option "devTools: true" writes the complete places to the console. A place can have a ' +
  'value that the user typed.';

/**
 * Writes the cause of an expression that threw to the console, for a developer. A tool of the host
 * can send the console to a server, so an app in production writes nothing.
 *
 * @param cause - What the expression threw.
 * @param options - The checked options of the runtime.
 * @param options.devTools - `true` for development.
 */
export function writeCause(cause: unknown, { devTools }: { readonly devTools: boolean }): void {
  if (devTools) {
    console.error(cause);
  }
}
