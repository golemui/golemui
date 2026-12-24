import { describe, expect, it } from 'vitest';
import type { Cause } from '../runtime-core.js';
import type { RowFollower } from '../surface/followed-rows.js';
import type { Surface } from '../surface/surface.js';
import { lateAnswer, type LateAnswer, refusal } from '../testing/run-app.js';
import { button, input, type Json, repeater, text } from '../testing/widgets.js';
import type { HandlerStart } from './handler-start.js';
import { appOf, openPage, promisesDone, runHandlers } from './handlers.spec.utils.js';
import { createStartQueue } from './second-start.js';

/** A click on a row of a table, as a widget sends it. */
const rowPick = (id: number) => ({ row: { id, name: `Customer ${id}` }, index: id });

/** The answers that a spec gives later, one for each call. */
const lateAnswers = (count: number): LateAnswer[] => Array.from({ length: count }, lateAnswer);

/** Each start of this handler calls the host, so the calls show the runs and their order. */
const CALL = {
  effect: 'request',
  id: 'answer',
  request: 'requests.call',
  args: { detail: '{{ $event.detail }}', data: '{{ $event.data }}', row: '{{ $event.row }}' },
} as const;

function appWithCalls(body: Json[], more: Json = {}, answers = lateAnswers(6)) {
  const app = runHandlers(appOf(body, { call: [CALL], other: [CALL], ...more.handlers }, more), {
    answers: { call: answers.map(({ answer }) => answer) },
  });
  return {
    ...app,
    answers,
    /** What each call got. The pick of a row is only its number. */
    picks: () => app.calls.map(({ args }) => (args['detail'] as Json)?.row.id),
  };
}

const ON_CLICK = { on: { click: 'handlers.call' } };
/** A widget that only shows data and sends the click on a row, as a table does. */
const TABLE = text('table', '', ON_CLICK);
const ON_CHANGE = { on: { change: 'handlers.call' } };

describe('the start of a handler that runs already', () => {
  describe('in the queue of the starts', () => {
    const start = (by: Cause['by'], detail?: unknown, more: Json = {}): HandlerStart =>
      ({
        record: more.record ?? 'home:1',
        handlerId: more.handlerId ?? 'open',
        event: { data: {}, detail, widget: more.widget },
        row: more.row,
        cause: { caller: 'user', by },
      }) as unknown as HandlerStart;

    const click = (detail?: unknown) => start('click', detail);

    /** Adds the starts in their order and gives the one that waits then. */
    function waitingAfter(...starts: HandlerStart[]): HandlerStart | undefined {
      const queue = createStartQueue();
      expect(starts.map(queue.add)).toEqual(starts.map((_start, index) => index === 0));
      return queue.end(starts[0]);
    }

    it('starts the first one at once, and again after its end', () => {
      const queue = createStartQueue();
      expect(queue.add(click())).toBe(true);
      expect(queue.end(click())).toBeUndefined();
      expect(queue.add(click())).toBe(true);
    });

    it('runs the waiting one next, and then a new one can wait', () => {
      const queue = createStartQueue();
      const [first, second, third] = [1, 2, 3].map((id) => click(rowPick(id)));
      queue.add(first);
      queue.add(second);

      expect(queue.end(first)).toBe(second);
      expect(queue.add(third)).toBe(false);
      expect(queue.end(second)).toBe(third);
      expect(queue.end(third)).toBeUndefined();
    });

    it.each<[string, HandlerStart, HandlerStart]>([
      ['two clicks with no detail', click(), click()],
      ['a click and a submit', click(), start('submit')],
      ['a submit and a click', start('submit'), click()],
      ['two submits', start('submit'), start('submit')],
      ['a click with `null` and a pick', click(null), click(rowPick(1))],
      ['a pick and a click with `null`', click(rowPick(1)), click(null)],
      ['a pick and a click with no detail', click(rowPick(1)), click()],
      ['a click with no detail and a pick', click(), click(rowPick(1))],
      ['a change with no detail and a pick', start('change'), click(rowPick(1))],
      ['a pick and a detail that is no JSON', click(rowPick(1)), click(new Date(0))],
      ['a detail that is no JSON and a pick', click(new Date(0)), click(rowPick(1))],
      ['two numbers of clicks, as a double click gives them', click(1), click(2)],
      ['two picks of one row', click(rowPick(1)), click(rowPick(1))],
      [
        'two picks of one row that has new values and another place',
        click({ row: { id: 1, status: 'open' }, index: 0 }),
        click({ row: { id: 1, status: 'paid' }, index: 1 }),
      ],
      [
        'two picks of one row whose id is a text',
        click({ row: { id: 'a', status: 'open' } }),
        click({ row: { id: 'a', status: 'paid' } }),
      ],
      [
        'two equal picks with their keys in another order',
        click({ a: 1, b: 2 }),
        click({ b: 2, a: 1 }),
      ],
    ])('ignores the second one of %s', (_name, first, second) => {
      expect(waitingAfter(first, second)).toBeUndefined();
    });

    it.each<[string, unknown, unknown]>([
      ['two rows of a table', rowPick(3), rowPick(4)],
      ['two equal rows at two positions', { row: {}, index: 0 }, { row: {}, index: 1 }],
      ['two items of a menu', { value: 'copy' }, { value: 'delete' }],
      ['two series of one row', { row: { id: 1 }, key: 'in' }, { row: { id: 1 }, key: 'out' }],
      ['one row with no id that has new values', { row: { paid: false } }, { row: { paid: true } }],
      ['two rows with an empty id', { row: { id: '', a: 1 } }, { row: { id: '', a: 2 } }],
      ['two texts', 'c-42', 'c-43'],
      ['two objects with a number', { id: 42 }, { id: 43 }],
      ['two points of a chart', { row: {}, index: 0, key: 'in' }, { row: {}, index: 1, key: 'in' }],
      [
        'two series with one index',
        { row: {}, index: 0, key: 'in' },
        { row: {}, index: 0, key: 'out' },
      ],
    ])('lets the second pick of %s wait', (_name, first, second) => {
      const waiting = click(second);
      expect(waitingAfter(click(first), waiting)).toBe(waiting);
    });

    it('lets a pick of another table wait, also when the two records have one `id`', () => {
      const pick = (uid: string, name: string) =>
        start('click', { row: { id: 1, name }, index: 0 }, { widget: { uid } });
      const customer = pick('customers', 'Ada');

      expect(waitingAfter(pick('orders', 'pens'), customer)).toBe(customer);
      expect(waitingAfter(pick('orders', 'pens'), pick('orders', 'ink'))).toBeUndefined();
      // Two tables can show one record.
      expect(waitingAfter(pick('orders', 'pens'), pick('late', 'pens'))).toBeUndefined();
    });

    it.each(['change', 'filter', 'blur'] as const)('lets only the newest `%s` wait', (by) => {
      const newest = start(by);
      expect(waitingAfter(start(by), start(by), newest)).toBe(newest);
    });

    it('lets a change wait for the run of a click, and a pick replaces it', () => {
      const change = start('change');
      expect(waitingAfter(click(), change)).toBe(change);
      const pick = click(rowPick(4));
      expect(waitingAfter(click(rowPick(3)), change, pick)).toBe(pick);
      expect(waitingAfter(click(rowPick(3)), pick, change)).toBe(change);
    });

    describe('while the run of row 3 works and row 4 waits', () => {
      const four = click(rowPick(4));
      const after = (...starts: HandlerStart[]) => waitingAfter(click(rowPick(3)), four, ...starts);

      it('keeps the first click on row 4 after another one', () => {
        expect(after(click(rowPick(4)))).toBe(four);
      });

      it('takes a click on row 5 in place of row 4', () => {
        const five = click(rowPick(5));
        expect(after(five)).toBe(five);
      });

      it('removes row 4 after a click on row 3', () => {
        expect(after(click(rowPick(3)))).toBeUndefined();
        const again = click(rowPick(4));
        expect(after(click(rowPick(3)), again)).toBe(again);
      });

      it('keeps row 4 after a click with no detail and after a submit', () => {
        expect(after(click(), start('submit'), click(new Date(0)))).toBe(four);
      });
    });

    it('keeps a waiting change after a click on the row whose run works', () => {
      const change = start('change');
      expect(waitingAfter(click(rowPick(3)), change, click(rowPick(3)))).toBe(change);
    });

    it.each<[string, Json, Json]>([
      ['another page, dialog or record', { record: 'home:1' }, { record: 'home:2' }],
      ['another handler', { handlerId: 'open' }, { handlerId: 'close' }],
      ['another row', { row: { key: '1' } }, { row: { key: '2' } }],
      ['no row', { row: { key: '1' } }, {}],
      [
        'ids that give one text',
        { record: 'a', handlerId: 'b,c' },
        { record: 'a,b', handlerId: 'c' },
      ],
    ])('runs a start of %s at once', (_name, first, second) => {
      const queue = createStartQueue();
      const starts = [start('click', undefined, first), start('click', undefined, second)];
      expect(starts.map(queue.add)).toEqual([true, true]);
      expect(starts.map(queue.add)).toEqual([false, false]);
    });
  });

  describe('in a running app', () => {
    it('ignores the same button, another button and the Enter key, with no issue', async () => {
      const { page, calls, issues, answers, runtime } = appWithCalls(
        [
          button('top', ON_CLICK),
          input('name'),
          button('bottom', { ...ON_CLICK, actionType: 'submit' }),
        ],
        { page: { on: { submit: 'handlers.call' } } },
      );

      page.send('top', 'click');
      page.send('top', 'click');
      page.send('bottom', 'click');
      page.submit();
      answers[0].give(null);
      await runtime.idle();

      expect(calls).toHaveLength(1);
      expect(issues).toEqual([]);
      page.send('bottom', 'click');
      page.submit();
      expect(calls).toHaveLength(2);
    });

    it('starts another row, another handler, a dialog and the page of another record', () => {
      const { page, dialog, core, calls } = appWithCalls(
        [
          button('call', ON_CLICK),
          button('other', { on: { click: 'handlers.other' } }),
          repeater('lines', [button('line', ON_CLICK)], { defaultValue: [{}, {}] }),
        ],
        { dialogs: { more: { body: [button('call', ON_CLICK)] } } },
      );
      const clickEach = () => {
        page.send('call', 'click');
        page.send('other', 'click');
        page.send('line[0]', 'click');
        page.send('line[1]', 'click');
      };

      clickEach();
      clickEach();
      expect(calls).toHaveLength(4);
      const { key, id } = core.getState().page;
      const open = {
        key: core.newSurfaceKey('more'),
        id: 'more',
        context: {},
        opener: { key, id },
      };
      core.update((state) => ({ ...state, dialog: open }));
      dialog.send('call', 'click');
      dialog.send('call', 'click');
      expect(calls).toHaveLength(5);
      openPage(core, 'home', { id: '2' });
      page.send('call', 'click');
      expect(calls).toHaveLength(6);
    });

    it('runs the last one of the changes that came during a run', async () => {
      const { page, calls, answers, runtime } = appWithCalls([input('name', ON_CHANGE)]);

      page.type('name', 'A');
      page.type('name', 'Ad');
      page.type('name', 'Ada');
      expect(calls).toHaveLength(1);
      answers[0].give(null);
      answers[1].give(null);
      await runtime.idle();

      expect(calls.map(({ args }) => args['data'])).toEqual([{ name: 'A' }, { name: 'Ada' }]);
    });

    it('calls the host for row 4 only after the answer for row 3, and shows row 4', async () => {
      const { page, picks, answers, runtime } = appWithCalls(
        [TABLE, text('shown', '{{ $app.shown }}')],
        {
          app: { shown: null },
          handlers: {
            call: [CALL, { effect: 'set', path: 'app.shown', value: '{{ $results.answer }}' }],
          },
        },
      );
      answers[1].give('orders of 4');

      page.send('table', 'click', rowPick(3));
      page.send('table', 'click', rowPick(4));
      await promisesDone();
      expect(picks()).toEqual([3]);
      answers[0].give('orders of 3');
      await runtime.idle();

      expect(picks()).toEqual([3, 4]);
      expect(page.widget('shown').props.value).toBe('orders of 4');
    });

    it.each([
      { clicks: [3, 4, 3], runs: [3] },
      { clicks: [3, 4, 3, 4], runs: [3, 4] },
      { clicks: [3, 4, 5], runs: [3, 5] },
    ])('runs $runs after clicks on $clicks before the first answer', async ({ clicks, runs }) => {
      const { page, picks, answers, runtime } = appWithCalls([TABLE]);

      clicks.forEach((id) => page.send('table', 'click', rowPick(id)));
      answers.forEach(({ give }) => give(null));
      await runtime.idle();

      expect(picks()).toEqual(runs);
    });

    it('has one place for a run and one for a start that waits in each row of a repeater', async () => {
      const { page, calls, answers, runtime } = appWithCalls([
        repeater('teams', [TABLE], { defaultValue: [{}, {}] }),
      ]);

      for (const id of [3, 4]) {
        page.send('table[0]', 'click', rowPick(id));
        page.send('table[1]', 'click', rowPick(id));
      }
      answers.forEach(({ give }) => give(null));
      await runtime.idle();

      expect(calls.map(({ args }) => args)).toMatchObject([
        { row: { index: 0 }, detail: { index: 3 } },
        { row: { index: 1 }, detail: { index: 3 } },
        { row: { index: 0 }, detail: { index: 4 } },
        { row: { index: 1 }, detail: { index: 4 } },
      ]);
    });

    describe('in a row that moves', () => {
      const PAY = repeater('lines', [input('lines.items.name'), button('pay', ON_CLICK)]);
      const names = ({ calls }: ReturnType<typeof appWithCalls>) =>
        calls.map(({ args }) => (args['data'] as Json).lines[(args['row'] as Json).index].name);

      function payApp(...lines: Json[]) {
        const app = appWithCalls([PAY]);
        app.page.type('lines', lines);
        return app;
      }

      it.each([
        ['an `id`', { id: 1 }, { id: 2 }, { id: 3 }],
        ['no `id`', {}, {}, {}],
      ])(
        'starts one run for one record with %s, and one for the next record',
        async (_name, a, b, c) => {
          const app = payApp({ ...a, name: 'a' }, { ...b, name: 'b' }, { ...c, name: 'c' });

          app.page.send('pay[1]', 'click');
          app.page.removeRow('lines', 0);
          app.page.send('pay[0]', 'click');
          expect(names(app)).toEqual(['b']);
          app.page.send('pay[1]', 'click');
          app.answers.forEach(({ give }) => give(null));
          await app.runtime.idle();

          expect(names(app)).toEqual(['b', 'c']);
        },
      );

      it('follows the row of a run while another row starts a handler that is gone', async () => {
        const late = lateAnswer();
        const app = runHandlers(
          appOf([PAY], {
            call: [CALL, { effect: 'formProp', uid: 'pay', prop: 'variant', value: 'ghost' }],
          }),
          { answers: { call: [late.answer] } },
        );
        app.page.type('lines', [{ id: 1 }, { id: 2 }, { id: 3 }]);

        app.page.send('pay[1]', 'click');
        app.core.update((state) => ({ ...state, document: { ...state.document, handlers: {} } }));
        app.page.send('pay[2]', 'click');
        app.page.removeRow('lines', 0);
        late.give(1);
        await app.runtime.idle();

        expect(app.page.widget('pay[0]').props).toMatchObject({ variant: 'ghost' });
        expect(app.page.widget('pay[1]').props).not.toMatchObject({ variant: 'ghost' });
      });

      it('starts a run for a new row at the index of a removed one', async () => {
        const app = payApp({ name: 'a' });

        app.page.send('pay[0]', 'click');
        app.page.removeRow('lines', 0);
        app.page.addRow('lines');
        app.page.send('pay[0]', 'click');

        expect(app.calls).toHaveLength(2);
      });

      it('follows no row any more after 100 runs, also of a handler that does not exist', async () => {
        const app = runHandlers(appOf([PAY], { call: [CALL] }), {
          answers: { call: Array.from({ length: 100 }, () => null) },
        });
        const { rows } = app.core.surface(app.core.getState().page.key) as Surface;
        const count = () => (rows as RowFollower).count();
        app.page.type(
          'lines',
          Array.from({ length: 10 }, () => ({})),
        );

        for (let run = 0; run < 100; run += 1) {
          app.page.send(`pay[${run % 10}]`, 'click');
          app.page.send(`pay[${run % 10}]`, 'click');
          if (run % 10 === 9) {
            expect(count()).toBe(10);
            await app.runtime.idle();
          }
        }

        expect(app.calls).toHaveLength(100);
        expect(count()).toBe(0);
        app.core.update((state) => ({ ...state, document: { ...state.document, handlers: {} } }));
        app.page.send('pay[0]', 'click');
        expect(count()).toBe(0);
      });
    });

    it('keeps the event and the cause of the click, also when the row changed meanwhile', async () => {
      const { page, calls, answers, runtime } = appWithCalls([input('name'), TABLE]);
      const pick = rowPick(4);

      page.send('table', 'click', rowPick(3));
      page.send('table', 'click', pick);
      pick.row.name = 'Changed';
      page.type('name', 'Ada');
      answers.forEach(({ give }) => give(null));
      await runtime.idle();

      expect(calls[1].args).toMatchObject({ detail: rowPick(4), data: { name: null } });
      expect(calls[1].context).toMatchObject({ caller: 'user', userGesture: true });
    });

    it('takes the steps of the handler at its start, and the first run keeps the old ones', async () => {
      const { page, core, calls, toasts, answers, runtime } = appWithCalls([TABLE], {
        handlers: { call: [CALL, { effect: 'toast', level: 'info', text: 'old' }] },
      });
      const newSteps = [{ effect: 'toast', level: 'info', text: 'new' }] as const;

      page.send('table', 'click', rowPick(3));
      page.send('table', 'click', rowPick(4));
      core.update((state) => ({
        ...state,
        document: { ...state.document, handlers: { call: [...newSteps] } },
      }));
      answers[0].give(null);
      await runtime.idle();

      expect(calls).toHaveLength(1);
      expect(toasts.map(({ text }) => text)).toEqual(['old', 'new']);
    });

    it('does not start after the host called `dispose()` in the message of the failed run', async () => {
      const app = runHandlers(
        appOf([input('name', { on: { change: 'handlers.go' } })], {
          go: [
            { effect: 'request', request: 'requests.save' },
            { effect: 'request', request: 'requests.log' },
          ],
        }),
        {
          answers: { save: [refusal({}), 2], log: [3] },
          options: { onToast: () => app.runtime.dispose() },
        },
      );

      app.page.type('name', 'a');
      app.page.type('name', 'b');
      await app.runtime.idle();
      await promisesDone();

      expect(app.calls).toHaveLength(1);
    });

    it('does not start any more after `dispose()`', async () => {
      const { page, calls, answers, runtime } = appWithCalls([TABLE]);

      page.send('table', 'click', rowPick(3));
      page.send('table', 'click', rowPick(4));
      runtime.dispose();
      answers.forEach(({ give }) => give(null));
      await promisesDone();

      expect(calls).toHaveLength(1);
    });
  });
});
