import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { JsonObject } from '../../format/json-value.js';
import type { AppRequest } from '../app-request.js';
import type { AppRuntimeOptions } from '../app-runtime-options.js';
import type { Cause } from '../runtime-core.js';
import { WHERE_CAUSE_IS } from '../secrets/cause-of-expression.js';
import { lateAnswer, refusal, runApp, type TestAnswer } from '../testing/run-app.js';
import { input } from '../testing/widgets.js';
import { callRequest } from './call-request.js';

const CLICK: Cause = { caller: 'user', by: 'click' };

const DOCUMENT = {
  formatVersion: 1,
  start: 'pages.home',
  pages: { home: { path: '/', body: [input('name')] } },
};

/** Starts an app with the request `notes.add` and gives a function that calls it. */
function appWith(
  answer: TestAnswer,
  request: Partial<AppRequest> = {},
  options: Partial<AppRuntimeOptions> = {},
) {
  const app = runApp(DOCUMENT, {
    answers: { 'notes.add': [answer] },
    requests: { 'notes.add': request },
    options,
  });
  const call = (args: JsonObject = {}, cause: Cause = CLICK) =>
    callRequest(app.core, { requestId: 'notes.add', args, cause, kind: 'step' });
  return { ...app, call };
}

describe('callRequest', () => {
  beforeEach(() => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
  });
  afterEach(() => {
    vi.restoreAllMocks();
  });

  describe('before the call', () => {
    it('refuses a cause that cannot start the request, and does not call the host', async () => {
      const { call, calls } = appWith('done');

      await expect(call({}, { caller: 'user', by: 'blur' }).answer).rejects.toEqual({
        kind: 'stepFailure',
        code: 'REQUEST_NOT_ALLOWED',
        error: { message: 'The request needs a click, a submit or a changed input.' },
      });
      expect(calls).toEqual([]);
    });

    it('refuses an agent when the host wrote no `callers`', async () => {
      const { call, calls } = appWith('done', { readOnly: true });

      await expect(call({}, { caller: 'agent', by: 'click' }).answer).rejects.toMatchObject({
        code: 'REQUEST_NOT_ALLOWED',
      });
      expect(calls).toEqual([]);
    });

    it('refuses a request that the host does not have', async () => {
      const { core } = appWith('done');
      const call = { requestId: 'constructor', args: {}, cause: CLICK, kind: 'step' } as const;

      await expect(callRequest(core, call).answer).rejects.toEqual({
        kind: 'stepFailure',
        code: 'REQUEST_NOT_ALLOWED',
        error: { message: 'The host has no such request.' },
      });
    });

    it('refuses args that do not fit the schema, with no value in the message', async () => {
      const args = {
        type: 'object',
        properties: { title: { type: 'string' }, count: { type: 'integer' } },
        required: ['title'],
      };
      const { call, calls } = appWith('done', { args });

      await expect(call({ count: 'my secret' }).answer).rejects.toEqual({
        kind: 'stepFailure',
        code: 'INVALID_REQUEST_ARGS',
        error: {
          message:
            'The args do not fit the request: "title" is missing, "count" has a wrong value.',
        },
      });
      expect(calls).toEqual([]);
    });

    it('refuses args that are no JSON', async () => {
      const { call, calls } = appWith('done');
      const args = { count: Number.NaN };

      await expect(call(args).answer).rejects.toEqual({
        kind: 'stepFailure',
        code: 'INVALID_REQUEST_ARGS',
        error: { message: 'The args are no JSON: "count" has the number NaN.' },
        issueText:
          'The args are no JSON: "count" has the number NaN. The option "devTools: true" writes ' +
          'the complete places to the console. A place can have a value that the user typed.',
      });
      expect(calls).toEqual([]);
    });

    it.each([false, true])(
      'writes a key that the user typed to the console only with `devTools`, here %s',
      async (devTools) => {
        const { call } = appWith('done', {}, { devTools });

        await expect(call({ map: { Ada: Number.NaN } }).answer).rejects.toMatchObject({
          error: { message: 'The args are no JSON: "map" has the number NaN.' },
        });

        const text =
          'The object with the args of the request "notes.add" is no JSON:\n' +
          '- /map/Ada: the number NaN';
        expect(vi.mocked(console.error).mock.calls).toEqual(devTools ? [[text]] : []);
      },
    );

    it.each([false, true])(
      'refuses args with a key that throws, and writes the error only with `devTools`, here %s',
      async (devTools) => {
        const { call, calls } = appWith('done', {}, { devTools });
        const args = Object.defineProperty({}, 'user', { enumerable: true, get: fail });

        await expect(call(args).answer).rejects.toEqual({
          kind: 'stepFailure',
          code: 'INVALID_REQUEST_ARGS',
          error: { message: 'The args cannot be read.' },
          issueText: `The args cannot be read. ${WHERE_CAUSE_IS}`,
        });
        expect(calls).toEqual([]);
        expect(vi.mocked(console.error).mock.calls).toEqual(
          devTools ? [[new Error('no access')]] : [],
        );
      },
    );
  });

  describe('the call', () => {
    it.each([
      [CLICK, true],
      [{ caller: 'user', by: 'submit' }, true],
      [{ caller: 'user', by: 'change' }, false],
      [{ caller: 'agent', by: 'click' }, false],
    ] as [Cause, boolean][])('tells the host who caused it: %j', async (cause, userGesture) => {
      const { call, calls } = appWith('done', { callers: ['user', 'agent'] });

      await call({ title: 'New' }, cause).answer;

      expect(calls).toEqual([
        {
          request: 'notes.add',
          args: { title: 'New' },
          context: { caller: cause.caller, userGesture, signal: expect.any(AbortSignal) },
        },
      ]);
    });

    it('gives the host its own copy of the args', async () => {
      const args = { note: { title: 'New' } };
      const { call } = appWith((given: JsonObject) => {
        (given['note'] as JsonObject)['title'] = 'Changed';
      });

      await call(args).answer;

      expect(args).toEqual({ note: { title: 'New' } });
    });
  });

  describe('the answer', () => {
    it('is a copy, so a later change of the host does not reach the app', async () => {
      const answerOfHost = { title: 'New', done: undefined };
      const { call } = appWith(answerOfHost);

      const answer = await call().answer;
      answerOfHost.title = 'Changed';

      expect(answer).toStrictEqual({ title: 'New' });
    });

    it('can be `undefined`, `null` or a value that is no object', async () => {
      expect(await appWith(undefined).call().answer).toBeUndefined();
      expect(await appWith(null).call().answer).toBeNull();
      expect(await appWith(0).call().answer).toBe(0);
    });

    it.each([
      ['a function', () => ({ save: () => undefined })],
      ['a class', () => ({ at: new Map() })],
      ['a key that throws', () => Object.defineProperty({}, 'a', { enumerable: true, get: fail })],
    ])('is an error with %s in it', async (_name, answerOfHost) => {
      const { call } = appWith(answerOfHost);

      await expect(call().answer).rejects.toEqual({
        kind: 'stepFailure',
        code: 'INVALID_REQUEST_RESULT',
        error: { message: 'The answer of the request is no JSON. The place is in the console.' },
      });
      expect(console.error).toHaveBeenCalledTimes(1);
    });

    it('with a key that throws has the thrown error in the console', async () => {
      const { call } = appWith(() =>
        Object.defineProperty({}, 'a', { enumerable: true, get: fail }),
      );
      await expect(call().answer).rejects.toMatchObject({ code: 'INVALID_REQUEST_RESULT' });

      expect(console.error).toHaveBeenCalledWith(new Error('no access'));
    });

    it('that is no JSON has each wrong place in the console', async () => {
      const save = () => undefined;
      const wrongKeys = appWith(() => ({ rows: [{ save }], at: new Map() }));
      await expect(wrongKeys.call().answer).rejects.toBeDefined();
      const wrongAnswer = appWith(() => save);
      await expect(wrongAnswer.call().answer).rejects.toBeDefined();

      const [[first], [second]] = vi.mocked(console.error).mock.calls;
      expect(first).toMatch(
        /^The answer of the request "notes\.add" is no JSON:\n- \/rows\/0\/save: .+\n- \/at: .+$/,
      );
      expect(second).toBe(
        'The answer of the request "notes.add" is no JSON:\n- the complete value: a function',
      );
    });

    it('with many wrong rows has the first 20 places and the number of the others', async () => {
      const rows = Array.from({ length: 21 }, () => ({ at: new Map() }));
      await expect(appWith(() => rows).call().answer).rejects.toBeDefined();
      await expect(appWith(() => rows.slice(1)).call().answer).rejects.toBeDefined();

      const [many, few] = vi.mocked(console.error).mock.calls.map(([text]) => text.split('\n'));
      expect(many).toHaveLength(22);
      expect(many.slice(-2)).toEqual(['- /19/at: an object of the class "Map"', '- and 1 more']);
      expect(few).toHaveLength(21);
      expect(few.at(-1)).toBe('- /19/at: an object of the class "Map"');
    });
  });

  describe('a rejection', () => {
    it('gives its three values, and the cause goes to the console', async () => {
      const reason = { message: 'Not saved', fields: { title: 'Taken' }, code: 'conflict' };
      const { call, issues } = appWith(refusal({ ...reason, token: 'secret' } as never));

      await expect(call().answer).rejects.toEqual({
        kind: 'stepFailure',
        code: 'REQUEST_FAILED',
        error: reason,
      });
      expect(console.error).toHaveBeenCalledWith({ ...reason, token: 'secret' });
      expect(issues).toEqual([]);
    });

    it('is also an error that `run` throws at once', async () => {
      const { call } = appWith(() => fail());

      await expect(call().answer).rejects.toMatchObject({
        code: 'REQUEST_FAILED',
        error: { message: 'no access' },
      });
    });

    it('with fields that are no texts gives one warning with no text of the server', async () => {
      const fields = { secretOne: 7, secretTwo: {} } as never;
      const { call, issues } = appWith(refusal({ message: 'secret', fields }));

      await expect(call().answer).rejects.toMatchObject({ error: { message: 'secret' } });

      expect(issues).toEqual([
        {
          code: 'REQUEST_FAILED',
          severity: 'warning',
          message:
            'The request "notes.add" rejected with "fields" that the app cannot read completely. ' +
            'Each key needs a text or a list of texts. The cause is in the console.',
        },
      ]);
      expect(JSON.stringify(issues)).not.toContain('secret');
    });
  });

  describe('the end with no answer', () => {
    it('is a failed step also when the host made `console.error` throw', async () => {
      vi.mocked(console.error).mockImplementation(() => fail());
      const { call } = appWith(refusal({ message: 'Not saved' }));

      await expect(call().answer).rejects.toEqual({
        kind: 'stepFailure',
        code: 'REQUEST_FAILED',
        error: { message: 'The request failed.' },
      });
    });

    it('comes at once with `abort()`, also when the host does not read the signal', async () => {
      const { call, calls } = appWith(() => new Promise(() => undefined));
      const running = call();

      running.abort();

      await expect(running.answer).rejects.toEqual({
        kind: 'stepFailure',
        code: 'REQUEST_FAILED',
        error: { message: 'The request was stopped.' },
      });
      expect(calls[0].context.signal.aborted).toBe(true);
    });

    it('writes nothing to the console for a late answer that is no JSON', async () => {
      const late = lateAnswer();
      const { call } = appWith(late.answer);
      const running = call();
      running.abort();
      await expect(running.answer).rejects.toBeDefined();

      late.give({ save: () => undefined });
      await afterAllPromises();

      expect(console.error).not.toHaveBeenCalled();
    });

    it('comes at once with `dispose()`, and a later rejection is not in the console', async () => {
      const late = lateAnswer();
      const { call, calls, runtime } = appWith(late.answer);
      const running = call();

      runtime.dispose();

      await expect(running.answer).rejects.toMatchObject({ code: 'REQUEST_FAILED' });
      expect(calls[0].context.signal.aborted).toBe(true);
      late.refuse(new Error('aborted'));
      await afterAllPromises();
      expect(console.error).not.toHaveBeenCalled();
    });

    it('comes with no call of the host after `dispose()`', async () => {
      const { call, calls, runtime } = appWith('done');
      runtime.dispose();

      await expect(call().answer).rejects.toMatchObject({ code: 'REQUEST_FAILED' });
      expect(calls).toEqual([]);
    });

    it('does not come after a success, so the signal of an old call stays as it is', async () => {
      const { call, calls, runtime } = appWith('done');
      await call().answer;

      runtime.dispose();

      expect(calls[0].context.signal.aborted).toBe(false);
    });
  });
});

function fail(): never {
  throw new Error('no access');
}

function afterAllPromises(): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve));
}
