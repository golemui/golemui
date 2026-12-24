import { quoteText } from '../../decode/describe-value.js';
import type { Cause, RuntimeCore } from '../runtime-core.js';

/** The most runs of handlers with no action of the user between. */
export const MOST_RUNS = 1_000;

/** The most pages and dialogs that steps open with no action of the user between. */
export const MOST_OPENINGS = 20;

type Counts = { readonly runs: number; readonly openings: number };

const NO_WORK: Counts = { runs: 0, openings: 0 };

function sumOf(first: Counts, second: Counts): Counts {
  return { runs: first.runs + second.runs, openings: first.openings + second.openings };
}

/** Counts the work that a widget can cause again and again with no person. */
export type WorkLimit = {
  /** An event or a submit arrived. An action of the user sets both counts to 0. */
  noteStart(cause: Cause): void;
  /**
   * A step starts. A widget that changes itself answers soon after the work of a step.
   *
   * @returns The function to call at the end of the step.
   */
  startStep(): () => void;
  /** A dialog or a question ended. A person did it when no step works. */
  noteAnswer(): void;
  /**
   * Counts a run that starts.
   *
   * @returns The function to call at the end of the run. `undefined` means that it must not start.
   */
  startRun(handlerId: string): (() => void) | undefined;
  /** Counts a page or a dialog. `false` means that it must not open. */
  countOpening(handlerId: string): boolean;
};

/**
 * Creates the limit for work that no person started. An example is a widget that sends `change`
 * each time when its prop changes, with a handler that changes this prop.
 *
 * The form components send the same `change` for a widget that changes itself and for a user. Only
 * the moment is different: the widget sends it while the page is drawn after a step, and the user
 * acts in another task. So a `change` in the moment of a step counts as work of the app.
 *
 * @param core - What the part gets from the runtime.
 * @returns The limit. It gives the issue `TOO_MUCH_WORK` one time until the next action of the
 * user.
 */
export function createWorkLimit(core: RuntimeCore): WorkLimit {
  let counts = NO_WORK;
  let isReported = false;
  let isSoonAfterWork = false;
  let openSteps = 0;
  /**
   * The counts before a change that came while a step waited. A step that ends in the same moment
   * says that it was no user.
   */
  let uncertainCounts: Counts | undefined;
  /**
   * The runs that work now and that no action of the user started. Such a run can go on with the
   * loop, for example in the `onError` of a refused step.
   */
  let runsOfLoop = { open: 0 };
  let moment = 0;
  let timer: ReturnType<typeof setTimeout> | undefined;

  function noteUser(): void {
    counts = NO_WORK;
    uncertainCounts = undefined;
    isReported = false;
    runsOfLoop = { open: 0 };
  }

  const allCounts = () => sumOf(counts, uncertainCounts ?? NO_WORK);

  /** Ends the moment of now after the page is drawn. */
  function endMomentLater(): void {
    clearTimeout(timer);
    // Two timers, because a framework can draw the page in a timer that starts after this one.
    timer = setTimeout(() => {
      timer = setTimeout(() => {
        isSoonAfterWork = false;
        moment += 1;
        // No step ended in this moment, so an uncertain change was one of the user.
        uncertainCounts = undefined;
        if (isReported && runsOfLoop.open === 0) {
          // The limit ended the loop, so the next change is one of the user.
          noteUser();
        }
      });
    });
  }

  function noteWork(): void {
    isSoonAfterWork = true;
    endMomentLater();
  }

  function report(message: string): false {
    if (!isReported) {
      isReported = true;
      core.report({ code: 'TOO_MUCH_WORK', severity: 'error', message });
    }
    return false;
  }

  return {
    noteStart({ by }) {
      const isInWork = isSoonAfterWork || openSteps > 0;
      if (by === 'click' || by === 'submit' || !isInWork) {
        noteUser();
      } else if (!isSoonAfterWork) {
        uncertainCounts = allCounts();
        counts = NO_WORK;
        endMomentLater();
      }
    },
    startStep() {
      const momentOfStart = moment;
      openSteps += 1;
      noteWork();
      return () => {
        openSteps -= 1;
        if (moment !== momentOfStart) {
          // The step waited for an answer, and the page is drawn before the step gets it.
          counts = allCounts();
          uncertainCounts = undefined;
        }
        noteWork();
      };
    },
    noteAnswer() {
      if (!isSoonAfterWork) {
        noteUser();
      }
    },
    startRun(handlerId) {
      // A page can read the status of the handler, also when each step of the run is left out.
      noteWork();
      const isOfUser = allCounts().runs === 0;
      counts = sumOf(counts, { runs: 1, openings: 0 });
      if (allCounts().runs > MOST_RUNS) {
        report(
          `The handler ${quoteText(handlerId)} did not start, because the app ran ${MOST_RUNS} ` +
            'handlers with no action of the user between. The usual cause is a widget that sends ' +
            '"change" each time when its prop changes.',
        );
        return undefined;
      }
      const runs = isOfUser ? { open: 0 } : runsOfLoop;
      runs.open += 1;
      return () => {
        runs.open -= 1;
      };
    },
    countOpening(handlerId) {
      counts = sumOf(counts, { runs: 0, openings: 1 });
      return (
        allCounts().openings <= MOST_OPENINGS ||
        report(
          `The handler ${quoteText(handlerId)} opened no page and no dialog, because the app opened ` +
            `${MOST_OPENINGS} of them with no action of the user between.`,
        )
      );
    },
  };
}
