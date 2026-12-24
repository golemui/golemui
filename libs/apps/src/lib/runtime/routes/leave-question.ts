import type { RuntimeCore } from '../runtime-core.js';

/** The question about unsaved changes. The component of the host shows it. */
export type LeaveQuestion = {
  /**
   * Asks the user. Only the last navigation waits for the answer. An earlier one gets `false`,
   * because the user chose another target after it.
   *
   * @param isForRouter - `true` when the router waits for the answer, for example after "back".
   * @returns `true` when the user leaves the page.
   */
  ask(isForRouter?: boolean): Promise<boolean>;
  /** Says if the question is open and the router waits for the answer. */
  isForRouter(): boolean;
  /** Gives the answer to the navigation that waits. With no question it does nothing. */
  end(mayLeave: boolean): void;
  /** Another page is open now, so the navigation that waited gets `false`. */
  drop(): void;
};

/**
 * Creates the question about unsaved changes.
 *
 * @param core - What the part gets from the runtime.
 * @returns The question. It is not open.
 */
export function createLeaveQuestion(core: RuntimeCore): LeaveQuestion {
  let waiting:
    | { readonly resolve: (mayLeave: boolean) => void; readonly isForRouter: boolean }
    | undefined;

  function answer(mayLeave: boolean): void {
    const answered = waiting;
    waiting = undefined;
    answered?.resolve(mayLeave);
  }

  return {
    ask(isForRouter = false) {
      answer(false);
      return new Promise((resolve) => {
        const asked = { resolve, isForRouter };
        waiting = asked;
        core.update((state) =>
          // An earlier change of the same callback can open another page before this one runs. For a
          // second navigation, the component draws the open question one time.
          waiting !== asked || state.leaveQuestion !== null
            ? state
            : { ...state, leaveQuestion: { page: state.page.id } },
        );
      });
    },
    isForRouter: () => waiting?.isForRouter === true,
    end(mayLeave) {
      // First, because a listener of the state can open another address and start a new question.
      answer(mayLeave);
      core.update((state) =>
        state.leaveQuestion === null ? state : { ...state, leaveQuestion: null },
      );
    },
    drop: () => answer(false),
  };
}
