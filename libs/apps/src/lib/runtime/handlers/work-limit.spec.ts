import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { AppRouter } from '../app-router.js';
import { createDialogs } from '../dialogs/create-dialogs.js';
import { createMemoryRouter } from '../routes/routers.js';
import type { Cause, RuntimeCore } from '../runtime-core.js';
import { runApp, type RunAppSetup, type TestApp } from '../testing/run-app.js';
import { button, input, type Json, text } from '../testing/widgets.js';
import { appOf, hostRequests, openPage, routesWith, runHandlers } from './handlers.spec.utils.js';
import { createWorkLimit, MOST_OPENINGS, MOST_RUNS } from './work-limit.js';

/** The moments in which a form component draws the page after a change. */
const MOMENTS: { [name: string]: (draw: () => void) => void } = {
  'at once': (draw) => draw(),
  'in a microtask': (draw) => queueMicrotask(draw),
  'in a timer': (draw) => setTimeout(draw),
};

/**
 * A widget that sends `change` each time when its prop changes, as a custom widget can do. It ends
 * after two times the limit, so a spec fails and does not run for ever.
 */
function sendChanges(app: TestApp, prop: () => unknown, drawLater: (draw: () => void) => void) {
  const [{ store }] = app.runtime.view.surfaces();
  let known = prop();
  let sent = 0;
  store.state$.subscribe(() => {
    if (prop() !== known && sent < MOST_RUNS * 2) {
      known = prop();
      drawLater(() => {
        sent += 1;
        app.page.send('picker', 'change');
      });
    }
  });
  return { sent: () => sent };
}

const PICKER = input('picker', { on: { change: 'handlers.pick' }, props: {} });
const COUNT: Json = { effect: 'set', path: 'app.count', value: '{{ $app.count + 1 }}' };

function countingApp(steps: Json[] = [COUNT], more: Json = {}, setup: RunAppSetup = {}) {
  const body = [
    PICKER,
    text('count', '{{ $app.count }}'),
    button('go', { on: { click: 'handlers.pick' } }),
  ];
  return runHandlers(appOf(body, { pick: steps }, { app: { count: 0 }, ...more }), setup);
}

/** Ends each run with no wait. No timer runs, so the page is not drawn yet. */
async function runsDone(): Promise<void> {
  for (let count = 0; count < 30; count += 1) {
    await Promise.resolve();
  }
}

/**
 * Runs the timers and the promises until nothing is left. `vi.runAllTimersAsync()` does the same,
 * but it needs a real timer for each one, and a loop has thousands of them.
 */
async function allDone(): Promise<void> {
  await runsDone();
  while (vi.getTimerCount() > 0) {
    vi.advanceTimersToNextTimer();
    await runsDone();
  }
}

describe('the limit for work with no person', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it.each(Object.entries(MOMENTS))(
    'stops a widget that changes itself when the page is drawn %s',
    async (_name, drawLater) => {
      const app = countingApp();
      sendChanges(app, () => app.page.widget('count').props.value, drawLater);

      app.page.send('picker', 'change');
      await allDone();

      expect(app.runtime.getAppValues()).toEqual({ count: MOST_RUNS });
      expect(app.issues).toEqual([
        {
          code: 'TOO_MUCH_WORK',
          severity: 'error',
          message:
            'The handler "pick" did not start, because the app ran 1000 handlers with no action of ' +
            'the user between. The usual cause is a widget that sends "change" each time when its ' +
            'prop changes.',
        },
      ]);
      expect(app.core.getState().handlers).toEqual({ pick: { status: 'idle' } });
    },
  );

  it('stops a widget that shows the status of a handler whose steps are all left out', async () => {
    const app = countingApp([{ ...COUNT, when: 'false' }], {
      pages: { home: { path: '/', body: [PICKER, text('count', '{{ $handlers.pick.status }}')] } },
    });
    const widget = sendChanges(app, () => app.page.widget('count').props.value, MOMENTS['at once']);

    app.page.send('picker', 'change');
    await allDone();

    expect(widget.sent()).toBeLessThan(MOST_RUNS * 2);
    expect(app.issues.map(({ code }) => code)).toEqual(['TOO_MUCH_WORK']);
  });

  it('stops a widget that shows the status of a handler with no steps', async () => {
    const app = countingApp([], {
      pages: { home: { path: '/', body: [PICKER, text('count', '{{ $handlers.pick.status }}')] } },
    });
    const widget = sendChanges(app, () => app.page.widget('count').props.value, MOMENTS['at once']);

    app.page.send('picker', 'change');
    await allDone();

    expect(widget.sent()).toBeLessThan(MOST_RUNS * 2);
    expect(app.issues.map(({ code }) => code)).toEqual(['TOO_MUCH_WORK']);
  });

  it('starts a `change` of the user again after it stopped a loop beside a request that works', async () => {
    const app = runHandlers(
      appOf(
        [
          PICKER,
          text('count', '{{ $app.count }}'),
          button('wait', { on: { click: 'handlers.wait' } }),
        ],
        { pick: [COUNT], wait: [{ effect: 'request', request: 'requests.wait' }] },
        { app: { count: 0 } },
      ),
      { answers: { wait: [() => new Promise(() => undefined)] } },
    );
    const widget = sendChanges(app, () => app.page.widget('count').props.value, MOMENTS['at once']);
    app.page.send('wait', 'click');
    await allDone();
    app.page.send('picker', 'change');
    await allDone();
    const countOfLoop = app.runtime.getAppValues()['count'];
    expect(app.issues).toHaveLength(1);

    expect(widget.sent()).toBeLessThan(MOST_RUNS * 2);
    app.page.send('picker', 'change');
    await runsDone();

    expect(app.runtime.getAppValues()['count']).toBeGreaterThan(Number(countOfLoop));
  });

  it('stops a widget that answers to each load of a step `reload`', async () => {
    let loads = 0;
    const app = countingApp(
      [{ effect: 'reload', source: 'sources.items' }],
      { sources: { items: { request: 'requests.list' } }, page: { uses: ['sources.items'] } },
      {
        requests: { list: { readOnly: true } },
        parts: {
          sources: (core) => ({
            ...hostRequests(core),
            async reload() {
              await new Promise((resolve) => setTimeout(resolve, 100));
              loads += 1;
              core.update((state) => ({ ...state, app: { count: loads } }));
            },
          }),
        },
      },
    );
    sendChanges(app, () => app.page.widget('count').props.value, MOMENTS['at once']);

    app.page.send('picker', 'change');
    await allDone();

    expect(loads).toBe(MOST_RUNS);
    expect(app.issues.map(({ code }) => code)).toEqual(['TOO_MUCH_WORK']);
  });

  it('stops the same widget after the user answered a question of its handler', async () => {
    let loads = 0;
    const app = countingApp(
      [
        { effect: 'openDialog', id: 'ok', dialog: 'dialogs.ask', when: '$app.count === 0' },
        { effect: 'reload', source: 'sources.items' },
      ],
      {
        sources: { items: { request: 'requests.list' } },
        page: { uses: ['sources.items'] },
        dialogs: { ask: { body: [] } },
      },
      {
        requests: { list: { readOnly: true } },
        parts: {
          sources: (core) => ({
            ...hostRequests(core),
            async reload() {
              await new Promise((resolve) => setTimeout(resolve, 100));
              loads += 1;
              core.update((state) => ({ ...state, app: { count: loads } }));
            },
          }),
        },
      },
    );
    sendChanges(app, () => app.page.widget('count').props.value, MOMENTS['at once']);

    app.page.send('picker', 'change');
    await allDone();
    app.runtime.view.closeDialog();
    await allDone();

    expect(loads).toBe(MOST_RUNS + 1);
    expect(app.issues.map(({ code }) => code)).toEqual(['TOO_MUCH_WORK']);
  });

  /** A page with a picker whose items come from a source, and a save that loads it again. */
  function savingApp(delay = 0) {
    let version = 0;
    const app = runApp(
      appOf(
        [PICKER, text('items', '{{ $sources.orders.data.version }}')],
        { pick: [{ effect: 'request', request: 'requests.save' }] },
        {
          sources: { orders: { request: 'requests.list', auto: true } },
          page: { uses: ['sources.orders'] },
        },
      ),
      {
        requests: {
          save: { invalidates: ['list'], run: () => null },
          list: {
            readOnly: true,
            async run() {
              await new Promise((resolve) => setTimeout(resolve, delay));
              version += 1;
              return { version };
            },
          },
        },
      },
    );
    return { app, loads: () => version };
  }

  it.each([0, 100])(
    'stops a widget that answers to each load of a source after a save, with a load of %i ms',
    async (delay) => {
      const { app, loads } = savingApp(delay);
      await allDone();
      expect(loads()).toBe(1);
      const items = () => app.page.widget('items').props.value;
      sendChanges(app, items, MOMENTS['in a timer']);

      app.page.send('picker', 'change');
      await allDone();

      expect(loads()).toBe(MOST_RUNS + 1);
      expect(app.issues.map(({ code }) => code)).toEqual(['TOO_MUCH_WORK']);
    },
  );

  it('does not stop a user who types while a source loads each second', async () => {
    const { app, loads } = savingApp();
    await allDone();

    for (let count = 0; count < MOST_RUNS + 10; count += 1) {
      if (count % 10 === 0) {
        // The next key comes in the moment in which the page is drawn after a change of the app.
        app.runtime.refresh(['list']);
        expect(app.core.isChanging()).toBe(true);
      }
      app.page.type('picker', String(count));
      await allDone();
    }

    expect(loads()).toBeGreaterThan(MOST_RUNS);
    expect(app.issues).toEqual([]);
  });

  it('stops a widget that answers to a step `formData` after a slow request', async () => {
    const app = countingApp(
      [
        { effect: 'request', request: 'requests.log' },
        { effect: 'formData', path: 'total', value: '{{ $fn.next() }}' },
        { effect: 'request', request: 'requests.log' },
      ],
      { pages: { home: { path: '/', body: [PICKER, input('total')] } } },
      {
        options: { functions: { next: () => (count += 1) } },
        requests: { log: { run: () => new Promise((resolve) => setTimeout(resolve, 100)) } },
      },
    );
    let count = 0;
    const total = () => app.runtime.getData()['total'];
    const widget = sendChanges(app, total, MOMENTS['in a timer']);

    app.page.send('picker', 'change');
    await allDone();

    expect(widget.sent()).toBeLessThan(MOST_RUNS * 2);
    expect(app.issues.map(({ code }) => code)).toEqual(['TOO_MUCH_WORK']);
  });

  it('does not count an event whose handler does not exist any more', async () => {
    const app = countingApp();
    app.core.update((state) => ({
      ...state,
      document: { ...state.document, handlers: undefined },
    }));

    for (let count = 0; count <= MOST_RUNS; count += 1) {
      app.page.send('picker', 'change');
    }
    await allDone();

    expect(new Set(app.issues.map(({ code }) => code))).toEqual(new Set(['PART_MISSING']));
  });

  it('does not count the changes of a user who types', async () => {
    const app = countingApp();

    for (let count = 0; count <= MOST_RUNS; count += 1) {
      app.page.type('picker', String(count));
      await allDone();
    }

    expect(app.runtime.getAppValues()).toEqual({ count: MOST_RUNS + 1 });
    expect(app.issues).toEqual([]);
  });

  it('starts again after a change that the user typed in another moment', async () => {
    const app = countingApp();
    for (let count = 0; count < MOST_RUNS + 2; count += 1) {
      app.page.send('picker', 'change');
      await runsDone();
    }
    expect(app.runtime.getAppValues()).toEqual({ count: MOST_RUNS });
    expect(app.issues).toHaveLength(1);

    await allDone();
    app.page.type('picker', 'a');
    await allDone();

    expect(app.runtime.getAppValues()).toEqual({ count: MOST_RUNS + 1 });
    expect(app.issues).toHaveLength(1);
  });

  it.each<[string, Json[]]>([
    ['', []],
    [
      ' while a dialog waits for an answer',
      [{ effect: 'openDialog', id: 'ok', dialog: 'dialogs.ask' }],
    ],
  ])(
    'starts for a change of the user after 1,000 runs that ended by themselves%s',
    async (_name, ask) => {
      const app = countingApp([COUNT], {
        dialogs: { ask: { body: [] } },
        handlers: { pick: [COUNT], ask },
        page: { on: { submit: 'handlers.ask' } },
      });
      app.page.submit();
      await allDone();
      for (let count = 0; count < MOST_RUNS; count += 1) {
        app.page.send('picker', 'change');
        await runsDone();
      }
      await allDone();

      app.page.type('picker', 'a');
      await allDone();

      expect(app.runtime.getAppValues()).toEqual({ count: MOST_RUNS + 1 });
      expect(app.issues).toEqual([]);
    },
  );

  it('does not stop a user who types while loads end again and again', async () => {
    const app = countingApp(
      [{ effect: 'reload', source: 'sources.items' }, COUNT],
      { sources: { items: { request: 'requests.list' } }, page: { uses: ['sources.items'] } },
      {
        requests: { list: { readOnly: true } },
        parts: {
          sources: (core) => ({
            ...hostRequests(core),
            reload: () => new Promise((resolve) => setTimeout(resolve, 100)),
          }),
        },
      },
    );

    // Each second change comes in the moment in which a load ends.
    for (let count = 0; count < MOST_RUNS * 2 + 10; count += 1) {
      app.page.type('picker', String(count));
      vi.advanceTimersByTime(50);
      await runsDone();
    }
    await allDone();

    expect(app.core.getState().app['count']).toBeGreaterThan(MOST_RUNS);
    expect(app.issues).toEqual([]);
  });

  it.each(['click', 'submit'])('starts again at a %s, also in the moment of a step', async (by) => {
    const app = runHandlers(
      appOf(
        [text('count', '{{ $app.count }}'), button('go', { on: { click: 'handlers.pick' } })],
        { pick: [COUNT] },
        { app: { count: 0 }, page: { on: { submit: 'handlers.pick' } } },
      ),
    );

    for (let count = 0; count <= MOST_RUNS; count += 1) {
      if (by === 'click') {
        app.page.send('go', 'click');
      } else {
        app.page.submit();
      }
      await runsDone();
    }

    expect(app.runtime.getAppValues()).toEqual({ count: MOST_RUNS + 1 });
    expect(app.issues).toEqual([]);
  });

  describe('for new pages and dialogs', () => {
    const PAGES = {
      pages: { next: { path: '/next/:count', body: [PICKER] } },
      dialogs: { info: { body: [PICKER] } },
    };
    /** Each page has another address, because the address of the open page opens nothing. */
    const TO_NEXT: Json[] = [
      COUNT,
      { effect: 'navigate', page: 'pages.next', params: { count: '{{ $app.count }}' } },
    ];
    const OPEN: Json = { effect: 'openDialog', dialog: 'dialogs.info' };

    /** Each new page sends `change` when it is drawn, so its handler opens the next one. */
    function openAgainAndAgain(
      steps: Json[],
      setup: RunAppSetup = {},
      drawLater = MOMENTS['in a microtask'],
      more: Json = {},
    ) {
      const app = countingApp(steps, { ...PAGES, ...more }, setup);
      const keys = new Set<string>();
      app.runtime.view.subscribe(() => {
        const [open] = app.runtime.view.surfaces().slice(-1);
        if (!keys.has(open.key) && open.id !== 'home' && keys.size < MOST_OPENINGS * 2) {
          keys.add(open.key);
          drawLater(() => (open.kind === 'page' ? app.page : app.dialog).send('picker', 'change'));
        }
      });
      return { ...app, opened: () => keys.size };
    }

    it.each<[string, Json[]]>([
      ['pages', TO_NEXT],
      ['dialogs', [OPEN]],
    ])('opens at most 20 %s, and the run of the last one fails', async (_name, steps) => {
      const app = openAgainAndAgain(steps);

      app.page.send('picker', 'change');
      await allDone();

      expect(app.opened()).toBe(MOST_OPENINGS);
      expect(app.issues).toEqual([
        {
          code: 'TOO_MUCH_WORK',
          severity: 'error',
          message:
            'The handler "pick" opened no page and no dialog, because the app opened 20 of them ' +
            'with no action of the user between.',
        },
      ]);
      expect(app.core.getState().handlers).toEqual({ pick: { status: 'failed' } });
      expect(app.toasts).toHaveLength(1);
    });

    it('gives the reason to the `onError` of the step', async () => {
      const onError = [{ effect: 'toast', level: 'error', text: '{{ $error.message }}' }];
      const app = openAgainAndAgain([{ ...OPEN, onError }]);

      app.page.send('picker', 'change');
      await allDone();

      expect(app.toasts.map(({ text }) => text)).toEqual([
        'The app opened too many pages and dialogs.',
      ]);
    });

    /** A router that needs some time and asks nobody. */
    const SLOW_ROUTER = routesWith((core) => ({
      async navigate(id) {
        await new Promise((resolve) => setTimeout(resolve, 100));
        core.update((state) => ({ ...state, dialog: null }));
        openPage(core, id);
        return true;
      },
    }));

    it.each(['in a microtask', 'in a timer'])(
      'opens at most 20 pages with a slow router that asks nobody, drawn %s',
      async (moment) => {
        const app = openAgainAndAgain(TO_NEXT, { parts: SLOW_ROUTER }, MOMENTS[moment]);

        app.page.send('picker', 'change');
        await allDone();

        expect(app.opened()).toBe(MOST_OPENINGS);
        expect(app.issues.map(({ code }) => code)).toEqual(['TOO_MUCH_WORK']);
      },
    );

    it('starts again after the user answered the question of the first step', async () => {
      const opened: string[] = [];
      let leave: () => void = () => undefined;
      const steps = Array.from({ length: MOST_OPENINGS + 1 }, (_step, count) => ({
        ...TO_NEXT[1],
        params: { count },
      }));
      const app = countingApp(steps, PAGES, {
        parts: routesWith((core) => ({
          async navigate(id) {
            if (opened.length === 0) {
              core.update((state) => ({ ...state, leaveQuestion: { page: id } }));
              await new Promise<void>((resolve) => (leave = resolve));
              core.update((state) => ({ ...state, leaveQuestion: null }));
            }
            opened.push(id);
            openPage(core, id);
            return true;
          },
        })),
      });

      app.page.send('picker', 'change');
      await allDone();
      leave();
      await allDone();

      expect(opened).toHaveLength(MOST_OPENINGS + 1);
      expect(app.issues).toEqual([]);
    });

    it('counts a dialog that a new page opens before its slow router ends', async () => {
      let count = 0;
      const next = () => (count += 1);
      const toNext = { ...TO_NEXT[1], params: { count: '{{ $fn.next() }}' } };
      const app = openAgainAndAgain(
        [OPEN],
        { parts: SLOW_ROUTER, options: { functions: { next } } },
        MOMENTS['at once'],
        {
          handlers: { pick: [OPEN], leave: [toNext] },
          dialogs: { info: { body: [input('picker', { on: { change: 'handlers.leave' } })] } },
        },
      );

      app.page.send('picker', 'change');
      await allDone();

      expect(app.opened()).toBe(MOST_OPENINGS);
      expect(app.issues.map(({ code }) => code)).toEqual(['TOO_MUCH_WORK']);
    });

    it.each<[string, Json]>([
      ['opens a page', TO_NEXT[1]],
      ['changes a prop of a widget that sends `change`', { ...COUNT, path: 'app.other' }],
    ])('ends a loop whose `onError` waits and then %s', async (_name, step) => {
      const waitForLog = () => new Promise((resolve) => setTimeout(resolve, 20));
      const log = Array.from({ length: MOST_RUNS * 2 }, () => waitForLog);
      const app = openAgainAndAgain(
        [COUNT, { ...TO_NEXT[1], onError: [{ effect: 'request', request: 'requests.log' }, step] }],
        { answers: { log } },
        MOMENTS['in a microtask'],
        {
          app: { count: 0, other: 0 },
          pages: {
            next: { path: '/next/:count', body: [PICKER, text('other', '{{ $app.other }}')] },
          },
        },
      );
      const keys = new Set<string>();
      app.runtime.view.subscribe(() => {
        const [open] = app.runtime.view.surfaces();
        if (open.id === 'next' && !keys.has(open.key)) {
          keys.add(open.key);
          sendChanges(app, () => app.page.widget('other').props.value, MOMENTS['in a timer']);
        }
      });

      app.page.send('picker', 'change');
      await allDone();

      expect(app.opened()).toBe(MOST_OPENINGS);
      expect(app.issues.map(({ code }) => code)).toEqual(['TOO_MUCH_WORK']);
    });

    it('counts again from 0 after a click', async () => {
      const app = openAgainAndAgain(TO_NEXT);

      app.page.send('go', 'click');
      await allDone();
      openPage(app.core, 'home');
      app.page.send('go', 'click');
      await allDone();

      expect(app.opened()).toBeGreaterThan(MOST_OPENINGS);
    });

    it('counts again from 0 after a `change` of the user closed a dialog', async () => {
      const app = runHandlers(
        appOf(
          [button('go', { on: { click: 'handlers.ask' } })],
          {
            ask: Array.from({ length: MOST_OPENINGS + 5 }, (_item, index) => ({
              ...OPEN,
              id: `d${index}`,
            })),
            pick: [{ effect: 'closeDialog' }],
          },
          { dialogs: PAGES.dialogs },
        ),
      );

      app.page.send('go', 'click');
      for (let count = 0; count < MOST_OPENINGS + 5; count += 1) {
        await allDone();
        expect(app.core.getState().dialog).not.toBeNull();
        app.dialog.send('picker', 'change');
      }
      await allDone();

      expect(app.core.getState().dialog).toBeNull();
      expect(app.issues).toEqual([]);
    });

    it('goes on after a dialog that the component closed at once, because no person is so fast', async () => {
      const app = countingApp(
        Array.from({ length: MOST_OPENINGS + 1 }, (_item, index) => ({ ...OPEN, id: `d${index}` })),
        PAGES,
      );
      app.runtime.view.subscribe(() => {
        if (app.core.getState().dialog !== null) {
          setTimeout(() => app.runtime.view.closeDialog());
        }
      });

      app.page.send('go', 'click');
      await allDone();

      expect(app.issues.map(({ code }) => code)).toEqual(['TOO_MUCH_WORK']);
    });

    it('goes on after a dialog that a step closed after a slow request', async () => {
      const slow = () => new Promise((resolve) => setTimeout(resolve, 100));
      const app = countingApp(
        [],
        {
          dialogs: { info: { body: [PICKER] } },
          handlers: {
            pick: [
              { effect: 'request', request: 'requests.slow' },
              { effect: 'closeDialog', result: true },
            ],
            ask: Array.from({ length: MOST_OPENINGS + 1 }, (_item, index) => ({
              ...OPEN,
              id: `d${index}`,
            })),
          },
          pages: { home: { path: '/', body: [button('go', { on: { click: 'handlers.ask' } })] } },
        },
        { requests: { slow: { run: slow } } },
      );
      let sentFor: string | undefined;
      app.runtime.view.subscribe(() => {
        const key = app.core.getState().dialog?.key;
        if (key !== undefined && key !== sentFor) {
          sentFor = key;
          setTimeout(() => app.dialog.send('picker', 'change'));
        }
      });

      app.page.send('go', 'click');
      await allDone();

      expect(app.issues.map(({ code }) => code)).toEqual(['TOO_MUCH_WORK']);
    });

    /** An app whose pages open a dialog each time when they are drawn. No step waits for it. */
    function dialogOnEachPage(setup: RunAppSetup = {}) {
      const app = countingApp([OPEN], PAGES, {
        ...setup,
        parts: { dialogs: createDialogs, ...setup.parts },
      });
      const drawn = new Set<string>();
      app.runtime.view.subscribe(() => {
        const [{ key, id }] = app.runtime.view.surfaces();
        if (id !== 'home' && !drawn.has(key)) {
          drawn.add(key);
          queueMicrotask(() => app.page.send('picker', 'change'));
        }
      });
      return { ...app, drawn };
    }

    it('counts again from 0 after a click on a link', async () => {
      const app = dialogOnEachPage();

      for (let count = 0; count < MOST_OPENINGS + 5; count += 1) {
        app.runtime.view.openAddress(`/next/${count}`);
        await allDone();
        expect(app.core.getState().dialog).not.toBeNull();
      }

      expect(app.drawn.size).toBe(MOST_OPENINGS + 5);
      expect(app.issues).toEqual([]);
    });

    it('counts again from 0 after another page of the router, such as "back"', async () => {
      const router = createMemoryRouter('/');
      const app = dialogOnEachPage({ options: { router } });

      for (let count = 0; count < MOST_OPENINGS + 5; count += 1) {
        router.push(`/next/${count}`);
        await allDone();
        expect(app.core.getState().dialog).not.toBeNull();
      }

      expect(app.drawn.size).toBe(MOST_OPENINGS + 5);
      expect(app.issues).toEqual([]);
    });

    it('counts again from 0 after the user closed a dialog that no step waits for', async () => {
      const app = countingApp([OPEN], PAGES, { parts: { dialogs: createDialogs } });
      app.page.send('go', 'click');
      await allDone();

      for (let count = 0; count < MOST_OPENINGS + 5; count += 1) {
        expect(app.core.getState().dialog).not.toBeNull();
        app.runtime.view.closeDialog();
        app.page.send('picker', 'change');
        await allDone();
      }

      expect(app.issues).toEqual([]);
    });

    it('goes on after a dialog that a slow navigation of the app closed', async () => {
      const memory = createMemoryRouter('/');
      const router: AppRouter = {
        ...memory,
        async push(address, options) {
          await new Promise((resolve) => setTimeout(resolve, 10));
          memory.push(address, options);
        },
      };
      const body = [PICKER, input('other', { on: { change: 'handlers.leave' } })];
      const app = countingApp(
        [],
        {
          ...PAGES,
          pages: { next: { path: '/next/:count', body } },
          handlers: { pick: [{ ...OPEN, id: 'ok' }], leave: TO_NEXT },
        },
        { options: { router }, parts: { dialogs: createDialogs } },
      );
      const drawn = new Set<string>();
      app.runtime.view.subscribe(() => {
        const [{ key, id }] = app.runtime.view.surfaces();
        if (id === 'next' && !drawn.has(key) && drawn.size < MOST_OPENINGS * 2) {
          drawn.add(key);
          queueMicrotask(() => {
            app.page.send('picker', 'change');
            app.page.send('other', 'change');
          });
        }
      });

      app.runtime.view.openAddress('/next/first');
      await allDone();

      expect(drawn.size).toBeLessThan(MOST_OPENINGS);
      expect(app.issues.map(({ code }) => code)).toEqual(['TOO_MUCH_WORK']);
    });

    it('counts again from 0 after the user closed a dialog', async () => {
      const app = countingApp(
        Array.from({ length: MOST_OPENINGS + 1 }, (_item, index) => ({ ...OPEN, id: `d${index}` })),
        PAGES,
      );

      app.page.send('go', 'click');
      for (let count = 0; count <= MOST_OPENINGS; count += 1) {
        await allDone();
        expect(app.core.getState().dialog).not.toBeNull();
        app.runtime.view.closeDialog();
      }
      await allDone();

      expect(app.issues).toEqual([]);
    });
  });
});

describe('the counts of the limit', () => {
  const CHANGE: Cause = { caller: 'user', by: 'change' };
  const CLICK: Cause = { caller: 'user', by: 'click' };

  function startedLimit() {
    const report = vi.fn();
    const app = { isChanging: true };
    const core = { report, isChanging: () => app.isChanging };
    const limit = createWorkLimit(core as unknown as RuntimeCore);
    /** Counts runs, and says if the last one can start. */
    function runTimes(count: number): boolean {
      return Array.from({ length: count }, () => limit.countRun('pick')).at(-1) === true;
    }
    return { app, limit, report, runTimes };
  }

  it('do not have the openings in the number of the runs', () => {
    const { limit, runTimes } = startedLimit();
    limit.countOpening('pick');

    expect(runTimes(MOST_RUNS)).toBe(true);
    expect(runTimes(1)).toBe(false);
  });

  it('go on at a `change` while the page is drawn, and start again at one in another moment', () => {
    const { app, limit, runTimes } = startedLimit();
    runTimes(MOST_RUNS);

    limit.noteStart(CHANGE);
    expect(runTimes(1)).toBe(false);
    app.isChanging = false;
    limit.noteStart(CHANGE);

    expect(runTimes(MOST_RUNS)).toBe(true);
  });

  it('start again after an action with no handler, except while the page is drawn', () => {
    const { app, limit, runTimes } = startedLimit();
    runTimes(MOST_RUNS);

    limit.notePossibleUser();
    expect(runTimes(1)).toBe(false);
    app.isChanging = false;
    limit.notePossibleUser();

    expect(runTimes(MOST_RUNS)).toBe(true);
  });

  it('give one report for each loop between two clicks', () => {
    const { limit, report, runTimes } = startedLimit();

    runTimes(MOST_RUNS + 5);
    expect(report).toHaveBeenCalledTimes(1);
    limit.noteStart(CLICK);
    runTimes(MOST_RUNS + 5);

    expect(report).toHaveBeenCalledTimes(2);
  });
});
