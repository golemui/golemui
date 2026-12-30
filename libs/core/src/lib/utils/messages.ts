import { type ValidationStatus } from '../shared.js';

// This file imports no code, so a package that uses only the internals entry does not load more.

const NO_MESSAGES: readonly string[] = [];

/**
 * @param status - The validation status of a path.
 * @returns The messages of the status. An empty list for a path with no message.
 */
export function messagesOf(status: ValidationStatus | undefined): readonly string[] {
  // Without an entry, a path such as `toString` reads a function that every object has.
  return Array.isArray(status) ? status : NO_MESSAGES;
}
