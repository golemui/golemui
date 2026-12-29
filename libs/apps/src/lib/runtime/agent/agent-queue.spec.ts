import { describe, expect, it, vi } from 'vitest';
import type { AppChangeToApprove } from '../app-runtime-options.js';
import { agentDocument } from '../fixtures/agent-app.js';
import { lateAnswer } from '../testing/run-app.js';
import type { Json } from '../testing/widgets.js';
import { change, codesOf, replace, runAgentApp, setApp } from './agent.spec.utils.js';

/** A change of a page that needs the host, and one that needs no answer. */
const ASKED = change('pages.signIn', 'send', { label: 'Go on' });
const FREE = replace('/pages/help/title', 'Questions');

/** A host that answers each question later. */
function lateHost() {
  const answers: ReturnType<typeof lateAnswer>[] = [];
  const answer = () => {
    const late = lateAnswer();
    answers.push(late);
    return late.answer();
  };
  return { answers, answer };
}

/** Lets each promise that is ready go on. */
const settle = async () => {
  for (let count = 0; count < 20; count += 1) {
    await Promise.resolve();
  }
};

describe('the queue of the batches', () => {
  it('asks about one batch at a time, in the order of the calls', async () => {
    const { answers, answer } = lateHost();
    const { send, questions, runtime } = runAgentApp({ answer });
    const ended: string[] = [];
    const batches = [
      send(ASKED).then(() => ended.push('first')),
      send(FREE).then(() => ended.push('second')),
      send(replace('/pages/signIn/path', '/login')).then(() => ended.push('third')),
    ];
    await settle();

    expect(questions).toHaveLength(1);
    expect(ended).toEqual([]);
    expect(runtime.document).toEqual(agentDocument);

    answers[0].give(true);
    await settle();

    expect(ended).toEqual(['first', 'second']);
    expect(questions).toHaveLength(2);
    // The second question starts from the document with the first two batches.
    expect(questions[1].before.pages['help'].title).toBe('Questions');

    answers[1].give(true);
    await Promise.all(batches);

    expect(runtime.document.pages['signIn'].path).toBe('/login');
  });

  it('works with the old document while the host decides', async () => {
    const { answers, answer } = lateHost();
    const { send, page, runtime } = runAgentApp({ answer });
    const result = send(ASKED);
    await settle();

    page.send('reset', 'click');
    await runtime.idle();

    expect(runtime.document).toEqual(agentDocument);
    expect(runtime.getAppValues()).toMatchObject({ warehouse: 'north' });

    answers[0].give(true);

    expect(await result).toMatchObject({ ok: true });
  });

  it('refuses the batch after 100 that wait, and accepts one more later', async () => {
    const { answers, answer } = lateHost();
    const { send, questions } = runAgentApp({ answer });
    const first = send(ASKED);
    const waiting = Array.from({ length: 100 }, () => send(FREE));

    expect(await send(FREE)).toEqual({
      ok: false,
      issues: [
        {
          code: 'TOO_MANY_BATCHES',
          severity: 'error',
          message: '100 batches wait already, so nothing changed. Wait for their results.',
          path: '',
          pathIn: 'operations',
        },
      ],
    });

    await settle();
    answers[0].give(true);
    await Promise.all([first, ...waiting]);

    expect(codesOf(await send(FREE))).toBe('applied');
    expect(questions).toHaveLength(1);
  });

  it('goes on after a batch that was refused', async () => {
    const { send, runtime } = runAgentApp({ answer: false });

    const results = await Promise.all([
      send(ASKED),
      send(replace('/pages/none/title', 'No')),
      send(FREE),
    ]);

    expect(results.map(codesOf)).toEqual([['CHANGE_NOT_APPROVED'], ['UNKNOWN_PATH'], 'applied']);
    expect(runtime.document.pages['help'].title).toBe('Questions');
  });

  it('copies a batch at the call, so a later change of it has no effect', async () => {
    const { answers, answer } = lateHost();
    const { send, runtime } = runAgentApp({ answer });
    const operations: Json[] = [structuredClone(ASKED)];
    const result = send(...operations);
    operations[0].widget.label = 'Delete all';
    await settle();
    operations[0].widget.label = 'Delete more';
    answers[0].give(true);
    await result;

    expect(JSON.stringify(runtime.document)).toContain('Go on');
    expect(JSON.stringify(runtime.document)).not.toContain('Delete all');
    expect(JSON.stringify(runtime.document)).not.toContain('Delete more');
  });

  it('ends each batch at `dispose()`, also the one with an open question', async () => {
    const { answers, answer } = lateHost();
    const { send, runtime, questions } = runAgentApp({ answer });
    const results = [send(ASKED), send(FREE), send(ASKED)];
    await settle();

    runtime.dispose();

    expect((await Promise.all(results)).map(codesOf)).toEqual([
      ['RUNTIME_DISPOSED'],
      ['RUNTIME_DISPOSED'],
      ['RUNTIME_DISPOSED'],
    ]);
    answers[0].give(true);
    await settle();

    expect(runtime.document).toEqual(agentDocument);
    expect(questions).toHaveLength(1);
    expect(await results[1]).toMatchObject({
      issues: [{ message: 'The app ended before the batch, so nothing changed.' }],
    });
    expect(await send(FREE)).toMatchObject({
      issues: [
        {
          code: 'RUNTIME_DISPOSED',
          message: 'The batch came after dispose(), so nothing changed.',
        },
      ],
    });
  });

  it('says that a batch applied when `dispose()` comes directly after it', async () => {
    const { send, runtime } = runAgentApp();

    const result = send(FREE);
    runtime.dispose();

    expect(runtime.document.pages['help'].title).toBe('Questions');
    expect(codesOf(await result)).toBe('applied');
  });

  it('refuses a batch that comes from `approveChange`, which would wait for itself', async () => {
    const inner: Promise<unknown>[] = [];
    const { send, runtime } = runAgentApp({
      answer: () => {
        inner.push(send(FREE));
        return true;
      },
    });

    expect(await send(ASKED)).toMatchObject({ ok: true });
    expect(await Promise.all(inner)).toMatchObject([
      {
        issues: [
          {
            code: 'CHANGE_NOT_APPROVED',
            message:
              'The function "approveChange" called applyOperations(). The new batch would wait ' +
              'for the answer of this function, so nothing changed.',
          },
        ],
      },
    ]);
    expect(runtime.document.pages['help'].title).toBe('Help');
    expect(codesOf(await send(FREE))).toBe('applied');
  });

  it('does not wait for the host in `idle()`', async () => {
    const { answers, answer } = lateHost();
    const { send, runtime, questions } = runAgentApp({ answer });
    // After this line no other work is open.
    await runtime.idle();
    const result = send(ASKED);

    await runtime.idle();
    expect(questions).toHaveLength(1);
    answers[0].give(true);
    await result;

    await expect(runtime.idle()).resolves.toBeUndefined();
  });

  it('waits in `idle()` for each batch, also for one after an answer of the host', async () => {
    const { answers, answer } = lateHost();
    const { send, runtime } = runAgentApp({ answer });
    await runtime.idle();
    void Array.from({ length: 20 }, (_, index) =>
      send(replace('/pages/help/title', `Title ${index}`)),
    );
    await runtime.idle();
    expect(runtime.document.pages['help'].title).toBe('Title 19');

    const asked = send(ASKED);
    void Array.from({ length: 20 }, (_, index) =>
      send(replace('/pages/help/title', `New title ${index}`)),
    );
    await settle();
    answers[0].give(true);
    await asked;
    await runtime.idle();

    expect(runtime.document.pages['help'].title).toBe('New title 19');
  });

  it('names each operation for an operation with no name', async () => {
    const { send } = runAgentApp();

    expect(await send({ path: '/app/tip' })).toMatchObject({
      issues: [
        {
          code: 'MISSING_KEY',
          message:
            'Missing required key "op" on an operation. It is one of "add", "replace", "remove", ' +
            '"move", "copy", "test", "upsertWidget", "removeWidget", "setProps", "setApp".',
        },
      ],
    });
  });

  it('keeps the state for a batch with no operation', async () => {
    const { send, core, runtime } = runAgentApp();
    await runtime.idle();
    const state = core.getState();

    expect(codesOf(await send())).toBe('applied');

    expect(core.getState()).toBe(state);
  });

  it('applies a batch that comes during other work', async () => {
    const { send, core, runtime } = runAgentApp();
    const results: ReturnType<typeof send>[] = [];

    core.update((state) => {
      results.push(send(FREE));
      return state;
    });

    expect((await Promise.all(results)).map(codesOf)).toEqual(['applied']);
    expect(runtime.document.pages['help'].title).toBe('Questions');
  });

  it('asks no question before the first `start()`, and applies a free batch', async () => {
    const { send, questions, runtime } = runAgentApp({ start: false });

    expect(codesOf(await send(FREE))).toBe('applied');
    const result = send(ASKED);
    await settle();

    expect(questions).toEqual([]);

    runtime.start();

    expect(codesOf(await result)).toBe('applied');
    expect(questions).toHaveLength(1);
  });

  it('rejects one batch with an unexpected error, and the next one works', async () => {
    const { send, core } = runAgentApp();
    const { followDocument } = core.parts.routes;
    const spy = vi.spyOn(core.parts.routes, 'followDocument');
    const fault = new Error('a fault of the library');
    spy.mockImplementationOnce(() => {
      throw fault;
    });
    const consoleError = vi.spyOn(console, 'error').mockImplementation(() => undefined);

    // `toThrow` passes for a rejection with `undefined`.
    await expect(send(FREE)).rejects.toBe(fault);

    spy.mockImplementation(followDocument);
    expect(codesOf(await send(FREE))).toBe('applied');
    // The agent has the error already.
    expect(consoleError).not.toHaveBeenCalled();
    consoleError.mockRestore();
  });

  it('writes a fault of the work after an applied batch to the console', async () => {
    const { send, core, runtime } = runAgentApp();
    const fault = new Error('a fault of the library');
    vi.spyOn(core.parts.sources, 'loadWhatIsNeeded').mockImplementationOnce(() => {
      throw fault;
    });
    const consoleError = vi.spyOn(console, 'error').mockImplementation(() => undefined);

    expect(codesOf(await send(FREE))).toBe('applied');
    await settle();

    expect(runtime.document.pages['help'].title).toBe('Questions');
    expect(consoleError).toHaveBeenCalledWith(fault);
    consoleError.mockRestore();
  });

  it('never applies a batch later when its answer says that nothing changed', async () => {
    const { send, core, runtime } = runAgentApp();
    const results: ReturnType<typeof send>[] = [];
    const other = () =>
      core.update((state) => {
        results.push(send(FREE));
        throw new Error('a fault of other work');
        return state;
      });

    expect(other).toThrow('a fault of other work');
    await settle();
    core.update((state) => state);

    expect(await Promise.all(results)).toMatchObject([
      {
        issues: [
          {
            code: 'TOO_MUCH_WORK',
            message: 'The app had too much work, so nothing changed.',
          },
        ],
      },
    ]);
    expect(runtime.document.pages['help'].title).toBe('Help');
  });
});

describe('the answer of the host', () => {
  it.each([1, 'true', {}, [], undefined, null, false, 0])('refuses for %j', async (answer) => {
    const { send, runtime } = runAgentApp({ answer: () => answer });
    const promised = runAgentApp({ answer: () => Promise.resolve(answer) });

    expect(codesOf(await send(ASKED))).toEqual(['CHANGE_NOT_APPROVED']);
    expect(codesOf(await promised.send(ASKED))).toEqual(['CHANGE_NOT_APPROVED']);
    expect(runtime.document).toEqual(agentDocument);
  });

  it('refuses for an error and for a rejection, and tells the host', async () => {
    const failures = [
      () => {
        throw new Error('No');
      },
      () => Promise.reject(new Error('No')),
    ];
    for (const answer of failures) {
      const { send, issues, runtime } = runAgentApp({ answer });

      expect(codesOf(await send(ASKED))).toEqual(['CHANGE_NOT_APPROVED']);
      await runtime.idle();
      expect(issues.map(({ code }) => code)).toEqual(['CALLBACK_FAILED']);
      expect(JSON.stringify(issues)).not.toContain('"No"');
    }
  });

  it('refuses for an answer that throws at each read, and the next batch works', async () => {
    const { proxy, revoke } = Proxy.revocable({}, {});
    revoke();
    const answers: unknown[] = [proxy, true];
    const { send, issues, questions } = runAgentApp({ answer: () => answers.shift() });

    expect(codesOf(await send(ASKED))).toEqual(['CHANGE_NOT_APPROVED']);
    expect(issues.map(({ code }) => code)).toEqual(['CALLBACK_FAILED']);
    expect(codesOf(await send(ASKED))).toBe('applied');
    expect(questions).toHaveLength(2);
  });

  it('refuses with no function, and says why and for which page', async () => {
    const { send, issues } = runAgentApp({ answer: null });

    const result = await send(ASKED);

    expect(issues).toEqual([]);
    expect(result).toStrictEqual({
      ok: false,
      issues: [
        {
          code: 'CHANGE_NOT_APPROVED',
          severity: 'error',
          message:
            'The batch needs the approval of the host, and the host has no function ' +
            '"approveChange". The batch changes the page "signIn" or a part that it uses. The page ' +
            '"signIn" gets a secret value from an input.',
          path: '',
          pathIn: 'operations',
          page: 'pages.signIn',
        },
      ],
    });
  });

  it.each<[string, Json[], string, Json]>([
    [
      'a dialog',
      [replace('/dialogs/confirmDelete/title', 'Close?')],
      'The batch changes the dialog "confirmDelete" or a part that it uses. The dialog ' +
        '"confirmDelete" can start a request that an agent cannot start alone.',
      { dialog: 'dialogs.confirmDelete' },
    ],
    [
      'a live value',
      [setApp('app.warehouse', 'south')],
      'The batch changes a live value of "app". A request that an agent cannot start alone, or ' +
        'what the user reads before it, depends on this value.',
      {},
    ],
  ])(
    'says in two sentences why it refuses a change of %s',
    async (_what, operations, why, place) => {
      const { send } = runAgentApp({ answer: false });

      const result = await send(...operations);

      const message = `The host did not approve the batch. ${why}`;
      expect(result.ok ? [] : result.issues).toContainEqual({
        code: 'CHANGE_NOT_APPROVED',
        severity: 'error',
        message,
        path: '',
        pathIn: 'operations',
        ...place,
      });
    },
  );

  it('gives the host a copy, so the host cannot change what applies', async () => {
    const { send, runtime } = runAgentApp({
      answer: ({ before, after }: AppChangeToApprove) => {
        before.pages['help'].title = 'Changed before';
        after.pages['help'].title = 'Changed after';
        return true;
      },
    });

    expect(codesOf(await send(ASKED))).toBe('applied');
    expect(runtime.document.pages['help'].title).toBe('Help');
  });

  it('gives the agent a copy, so a change of the result does not change the app', async () => {
    const { send, runtime } = runAgentApp();
    const value = { from: ['a'] };

    const result = await send(FREE, setApp('app.filter', value));
    if (result.ok) {
      result.value.pages['help'].title = 'Changed later';
      (result.liveValues[0].value as typeof value).from.push('b');
    }

    expect(runtime.document.pages['help'].title).toBe('Questions');
    expect(runtime.getAppValues()).toMatchObject({ filter: { from: ['a'] } });
  });

  it('gives the two documents, the changes, the live values and the reasons', async () => {
    const { send, questions } = runAgentApp();

    const result = await send(ASKED, setApp('app.filter', 'closed'));

    expect(questions).toEqual([
      {
        before: agentDocument,
        after: expect.objectContaining({ start: 'pages.orders' }),
        changes: [{ page: 'pages.signIn', uid: 'send', change: 'changed' }],
        liveValues: [{ path: 'app.filter', before: 'open', value: 'closed' }],
        reasons: [
          {
            kind: 'sensitiveInput',
            page: 'pages.signIn',
            changes: [{ page: 'pages.signIn', uid: 'send', change: 'changed' }],
          },
        ],
      },
    ]);
    expect(result).toMatchObject({
      ok: true,
      value: questions[0].after,
      changes: questions[0].changes,
      liveValues: questions[0].liveValues,
    });
  });

  it('gives no question for a part that is replaced by an equal one', async () => {
    const { send, questions } = runAgentApp();

    const result = await send(
      replace('/handlers/saveOrder', structuredClone(agentDocument.handlers?.['saveOrder'])),
      replace('/pages/signIn/path', '/sign-in'),
    );

    expect(codesOf(result)).toBe('applied');
    expect(questions).toEqual([]);
  });
});
