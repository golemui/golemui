import { quoteText } from '../../decode/describe-value.js';
import type { Cause, RuntimeCore } from '../runtime-core.js';

/** The most runs of handlers with no action of the user between. */
export const MOST_RUNS = 1_000;

/** The most pages and dialogs that steps open with no action of the user between. */
export const MOST_OPENINGS = 20;

/** Counts the work that a widget can cause again and again with no person. */
export type WorkLimit = {
  /** An event or a submit arrived. An action of the user sets both counts to 0. */
  noteStart(cause: Cause): void;
  /** A person acted, for example answered a question. Both counts are 0 again. */
  noteUser(): void;
  /** A person or a widget acted. When nothing changes at that moment, it counts as a person. */
  notePossibleUser(): void;
  /** Counts a run that starts. `false` means that it must not start. */
  countRun(handlerId: string): boolean;
  /** Counts a page or a dialog. `false` means that it must not open. */
  countOpening(handlerId: string): boolean;
};

/**
 * Creates the limit for work that no person started. An example is a widget that sends `change`
 * each time when its prop changes, with a handler that changes this prop. A `change` that comes
 * while the page is drawn after a change of the app counts as work of the app.
 *
 * @param core - What the part gets from the runtime.
 * @returns The limit. It gives the issue `TOO_MUCH_WORK` one time until the next action of the
 * user.
 */
export function createWorkLimit(core: RuntimeCore): WorkLimit {
  let runs = 0;
  let openings = 0;
  let isReported = false;

  function noteUser(): void {
    runs = 0;
    openings = 0;
    isReported = false;
  }

  function notePossibleUser(): void {
    if (!core.isChanging()) {
      noteUser();
    }
  }

  function report(message: string): false {
    if (!isReported) {
      isReported = true;
      core.report({ code: 'TOO_MUCH_WORK', severity: 'error', message });
    }
    return false;
  }

  return {
    noteUser,
    notePossibleUser,
    noteStart({ by }) {
      if (by === 'click' || by === 'submit') {
        noteUser();
      } else {
        notePossibleUser();
      }
    },
    countRun(handlerId) {
      runs += 1;
      return (
        runs <= MOST_RUNS ||
        report(
          `The handler ${quoteText(handlerId)} did not start, because the app ran ${MOST_RUNS} ` +
            'handlers with no action of the user between. The usual cause is a widget that sends ' +
            '"change" each time when its prop changes.',
        )
      );
    },
    countOpening(handlerId) {
      openings += 1;
      return (
        openings <= MOST_OPENINGS ||
        report(
          `The handler ${quoteText(handlerId)} opened no page and no dialog, because the app opened ` +
            `${MOST_OPENINGS} of them with no action of the user between.`,
        )
      );
    },
  };
}
