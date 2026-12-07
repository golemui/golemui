import { type Action } from '@golemui/core';

/** A call of the form API that waits for the start of the form, kept as the action it dispatches. */
export type KeptFormCall = Extract<
  Action,
  { type: 'SET_DATA' | 'SET_META' | 'SET_FORM_HEALTH' | 'REPLACE_DEFINITION' }
>;

/**
 * The data of the last `setData` call in a list of kept calls.
 *
 * @param calls - The kept calls, in call order.
 * @returns The data of the last `SET_DATA` call, or undefined when the list has none.
 */
export function lastKeptData(calls: readonly KeptFormCall[]): Record<string, any> | undefined {
  for (let index = calls.length - 1; index >= 0; index -= 1) {
    const call = calls[index];
    if (call.type === 'SET_DATA') {
      return call.payload.data;
    }
  }
  return undefined;
}

