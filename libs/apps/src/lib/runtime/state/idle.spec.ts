import { afterEach, describe, expect, it, vi } from 'vitest';
import { runApp } from '../testing/run-app.js';
import { input } from '../testing/widgets.js';

/**
 * Starts an app with work that waits for a person while a question is open. The question is a value
 * of the app, because `stop()` ends the question of the routes, and with it the work of a real run.
 */
function runWithWork() {
  const { core, runtime } = runApp({
    formatVersion: 1,
    start: 'pages.home',
    app: { isAsked: false },
    pages: { home: { path: '/', body: [input('name')] } },
  });
  const isQuestionOpen = vi.fn(() => core.getState().app['isAsked'] === true);
  const setQuestion = (isAsked: boolean) =>
    core.update((state) => ({ ...state, app: { isAsked } }));
  return {
    core,
    runtime,
    isQuestionOpen,
    ask: () => setQuestion(true),
    answer: () => setQuestion(false),
    end: core.busy(isQuestionOpen),
  };
}

/** Says after all open promises whether `idle()` ended. */
async function isIdle(idle: Promise<void>): Promise<boolean> {
  const done = vi.fn();
  void idle.then(done);
  await new Promise((resolve) => setTimeout(resolve));
  return done.mock.calls.length > 0;
}

describe('`idle()` and work that waits for a person', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('ends when the work starts to wait during `idle()`', async () => {
    const { runtime, ask } = runWithWork();
    const idle = runtime.idle();
    expect(await isIdle(idle)).toBe(false);

    ask();

    expect(await isIdle(idle)).toBe(true);
  });

  it('waits for the work again from the moment of the answer', async () => {
    const { runtime, ask, answer, end } = runWithWork();
    ask();
    expect(await isIdle(runtime.idle())).toBe(true);

    answer();
    const idle = runtime.idle();

    expect(await isIdle(idle)).toBe(false);
    end();
    expect(await isIdle(idle)).toBe(true);
  });

  it('waits for other work while a person is asked', async () => {
    const { core, runtime, ask } = runWithWork();
    const endOther = core.busy();
    ask();
    const idle = runtime.idle();

    expect(await isIdle(idle)).toBe(false);
    endOther();
    expect(await isIdle(idle)).toBe(true);
  });

  it.each(['stop', 'dispose'] as const)(
    'ends after `%s()` while a person is asked',
    async (life) => {
      const { runtime, ask } = runWithWork();
      const idle = runtime.idle();

      ask();
      runtime[life]();

      expect(await isIdle(idle)).toBe(true);
      expect(await isIdle(runtime.idle())).toBe(true);
    },
  );

  it('ends at `dispose()` while the work does not wait', async () => {
    const { runtime } = runWithWork();
    const idle = runtime.idle();

    runtime.dispose();

    expect(await isIdle(idle)).toBe(true);
  });

  it('asks the function only while somebody waits in `idle()`', async () => {
    const { runtime, isQuestionOpen, ask, answer } = runWithWork();
    ask();
    answer();
    expect(isQuestionOpen).not.toHaveBeenCalled();

    const idle = runtime.idle();
    ask();
    await idle;
    isQuestionOpen.mockClear();
    answer();

    expect(isQuestionOpen).not.toHaveBeenCalled();
  });

  it('counts the work when the function throws, and the runtime goes on', async () => {
    const log = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const { core, runtime, isQuestionOpen, end } = runWithWork();
    const cause = new Error('No');
    isQuestionOpen.mockImplementation(() => {
      throw cause;
    });
    const idle = runtime.idle();

    core.update((state) => ({ ...state, app: { count: 1 } }));

    expect(runtime.getAppValues()).toEqual({ count: 1 });
    expect(await isIdle(idle)).toBe(false);
    expect(log).toHaveBeenCalledWith(cause);
    end();
    expect(await isIdle(idle)).toBe(true);
  });
});
