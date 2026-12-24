/** Knows if the page is drawn now because the app changed something. */
export type DrawingMoment = {
  /** The app changes something now, outside its state. */
  note(): void;
  /** Does a change of the state. */
  change(work: () => void): void;
  /** `true` from a change of the app until the page is drawn. */
  isNow(): boolean;
  /**
   * Watches a question to a person, such as an open dialog.
   *
   * @param isOpen - Reads the state.
   * @returns A function that says if a person ended the question: `isNow()` was `false` directly
   * before the change that ended it.
   */
  watchQuestion(isOpen: () => boolean): () => boolean;
};

/**
 * Creates the record of the moments in which a widget can answer to a change of the app. The form
 * components send the same `change` for such a widget and for a user. Only the moment is different:
 * the widget sends it while the page is drawn, and the user acts in another task.
 *
 * @returns The record. The app did not change yet.
 */
export function createDrawingMoment(): DrawingMoment {
  let isDrawing = false;
  let timer: ReturnType<typeof setTimeout> | undefined;
  const openQuestions = new Set<{ readonly isOpen: () => boolean; isEndedByPerson: boolean }>();

  function note(): void {
    isDrawing = true;
    clearTimeout(timer);
    // Two timers, because a framework can draw the page in a timer that starts after this one.
    timer = setTimeout(() => {
      timer = setTimeout(() => {
        isDrawing = false;
      });
    });
  }

  return {
    note,
    change(work) {
      const wasDrawing = isDrawing;
      note();
      work();
      for (const question of openQuestions) {
        if (!question.isOpen()) {
          question.isEndedByPerson = !wasDrawing;
          openQuestions.delete(question);
        }
      }
    },
    isNow: () => isDrawing,
    watchQuestion(isOpen) {
      const question = { isOpen, isEndedByPerson: false };
      if (isOpen()) {
        openQuestions.add(question);
      }
      return () => question.isEndedByPerson;
    },
  };
}
