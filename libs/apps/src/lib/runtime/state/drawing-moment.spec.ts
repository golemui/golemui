import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createDrawingMoment } from './drawing-moment.js';

describe('the moment in which the page is drawn', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it('is not now before the first change', () => {
    expect(createDrawingMoment().isNow()).toBe(false);
  });

  it('is from a change until a timer that a component starts for it has run', () => {
    const drawing = createDrawingMoment();
    const seen: boolean[] = [];

    drawing.change(() => {
      setTimeout(() => seen.push(drawing.isNow()));
    });
    seen.push(drawing.isNow());
    vi.runAllTimers();

    expect(seen).toEqual([true, true]);
    expect(drawing.isNow()).toBe(false);
  });

  it('starts again with each change, and `note` counts as one', () => {
    const drawing = createDrawingMoment();
    drawing.note();
    // The second change comes between the two timers of the first one.
    setTimeout(() => drawing.note());
    vi.advanceTimersToNextTimer();
    vi.advanceTimersToNextTimer();

    expect(drawing.isNow()).toBe(true);
    vi.runAllTimers();
    expect(drawing.isNow()).toBe(false);
  });

  describe('a question', () => {
    function asked() {
      const drawing = createDrawingMoment();
      const state = { isOpen: true };
      const isEndedByPerson = drawing.watchQuestion(() => state.isOpen);
      const answer = () => drawing.change(() => void (state.isOpen = false));
      return { drawing, answer, isEndedByPerson };
    }

    it('is ended by a person when the app changed nothing before the answer', () => {
      const { answer, isEndedByPerson } = asked();
      expect(isEndedByPerson()).toBe(false);

      answer();

      expect(isEndedByPerson()).toBe(true);
    });

    it('is not ended by a person while the page is drawn', () => {
      const { drawing, answer, isEndedByPerson } = asked();
      drawing.change(() => undefined);

      answer();

      expect(isEndedByPerson()).toBe(false);
    });

    it('keeps its result when the app changes something after the answer', () => {
      const { drawing, answer, isEndedByPerson } = asked();
      answer();

      drawing.change(() => undefined);

      expect(isEndedByPerson()).toBe(true);
    });

    it('that is not open at the start is not ended by a person', () => {
      const drawing = createDrawingMoment();
      const isEndedByPerson = drawing.watchQuestion(() => false);

      drawing.change(() => undefined);

      expect(isEndedByPerson()).toBe(false);
    });
  });
});
