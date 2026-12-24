import { formHealth } from '@golemui/core';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { tooManyRowsHealthCode } from '../app-health-codes.js';
import { MOST_WIDGETS } from '../runtime-limits.js';
import { openPage } from '../testing/open-page.js';
import { openSurface } from '../testing/open-surface.js';
import { input, type Json, repeater, text } from '../testing/widgets.js';

const WAIT = { status: 'errored', message: 'Wait' } as const;
const TOO_MANY_DEFAULT_ROWS = repeater('lines', [input('lines.items.a')], {
  defaultValue: Array.from({ length: MOST_WIDGETS }, () => ({})),
});
const CITY = [input('city', { defaultValue: 'Girona' }), input('name')];

beforeEach(() => {
  vi.useFakeTimers();
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe('a failed load during an error of the host', () => {
  it.each([
    ['the first failure', 1],
    ['the last failure', 2],
  ])('ends after a few actions for %s', (_name, failures) => {
    const issues: Json[] = [];
    const { runtime, form } = openPage([input('name')], { onIssue: (issue) => issues.push(issue) });
    runtime.start();
    for (let failure = 1; failure < failures; failure += 1) {
      form.failToLoad();
      vi.runAllTimers();
    }
    let actions = 0;
    form.view().store.state$.subscribe(() => {
      actions += 1;
    });

    runtime.setError({ message: 'Wait' });
    form.failToLoad();
    form.type('name', 'Ada');

    expect(actions).toBeLessThan(10);
    expect(issues).toEqual([]);
    expect(runtime.getData()).toEqual({ name: 'Ada' });
  });
});

describe('a failed load', () => {
  it('gets a second load for another type after the source had no data for some time', () => {
    const { surface, form } = openSurface([input('name')]);
    const fail = (type: string) => {
      form.failToLoad(type);
      surface.settle();
    };
    fail('chart');
    vi.runAllTimers();
    fail('chart');
    expect(surface.health().status).toBe('errored');
    surface.clear();

    fail('map');

    expect(surface.health().status).toBe('ok');
    expect(vi.getTimerCount()).toBe(1);
  });

  it('starts no second load after the source has no data any more, because the page is a new one', () => {
    const { surface, form } = openSurface([input('name')]);
    form.failToLoad();
    surface.settle();

    surface.clear();
    const key = surface.viewKey();

    expect(vi.getTimerCount()).toBe(0);
    form.failToLoad();
    surface.settle();
    expect(surface.health().status).toBe('ok');
    expect(surface.viewKey()).toBe(key);
  });

  it('ends the message of half a date, because the second load draws an empty input', () => {
    const { surface, form } = openSurface([input('birth')], { data: {} });
    const refused = { path: 'birth', issues: ['Incomplete date'], reportedByWidget: true };
    surface.store.dispatch({ type: 'INJECT_VALIDATION_ISSUES', payload: refused });
    form.failToLoad();
    surface.settle();
    expect(form.messages('birth')).toEqual(['Incomplete date']);

    vi.runAllTimers();

    expect(form.messages('birth')).toEqual([]);
    expect(surface.hasUnsavedChanges()).toBe(false);
    expect(surface.validate()).toBe(true);
  });

  it('starts one second load for two widget types', () => {
    const { surface, form } = openSurface([input('name')]);

    for (const type of ['chart', 'map']) {
      form.failToLoad(type);
      surface.settle();
    }

    expect(vi.getTimerCount()).toBe(1);
  });

  it('does not hide another error while it waits for the second load', () => {
    const { surface, form } = openSurface([input('name')]);
    form.failToLoad();
    surface.settle();
    expect(surface.health().status).toBe('ok');
    const formHealth = { status: 'errored', message: 'Another error', code: 12 } as const;

    surface.store.dispatch({ type: 'SET_FORM_HEALTH', payload: { formHealth } });

    expect(surface.health()).toEqual(formHealth);
  });

  it('keeps its error after a reload of the data', () => {
    const { surface, form } = openSurface([input('name')], { data: { name: 'Ada' } });
    for (let failure = 1; failure <= 2; failure += 1) {
      form.failToLoad();
      surface.settle();
      vi.runAllTimers();
    }
    expect(surface.health().status).toBe('errored');

    surface.fill({ name: 'Bob' });

    expect(surface.health().status).toBe('errored');
    expect(surface.data()).toEqual({ name: 'Bob' });
  });

  it('starts no second load after a reset of the page, because the reset draws the widgets', () => {
    const { surface, form } = openSurface([input('birth')], { data: {} });
    form.failToLoad('chart');
    surface.settle();

    surface.clear();
    surface.settle();
    vi.runAllTimers();

    expect(surface.viewKey()).toBe('page:1:1');
    expect(surface.health()).toEqual({ status: 'ok' });
  });

  it('keeps the message of half a date at the next second load, because the key stays', () => {
    const { surface, form } = openSurface([input('birth')], { data: {} });
    form.failToLoad('chart');
    surface.settle();
    vi.runAllTimers();
    const key = surface.viewKey();
    const refused = { path: 'birth', issues: ['Incomplete date'], reportedByWidget: true };
    surface.store.dispatch({ type: 'INJECT_VALIDATION_ISSUES', payload: refused });

    form.failToLoad('map');
    surface.settle();
    vi.runAllTimers();

    expect(surface.viewKey()).toBe(key);
    expect(form.messages('birth')).toEqual(['Incomplete date']);
    expect(surface.validate()).toBe(false);
  });

  it('starts nothing on a closed page', () => {
    const { surface, form } = openSurface([input('name')], { data: {} });
    surface.close();

    form.failToLoad();
    surface.settle();

    expect(vi.getTimerCount()).toBe(0);
  });
});

describe('the default of an input that the form wrote after an error', () => {
  it.each<[string, (opened: ReturnType<typeof openSurface>) => void]>([
    [
      'an error of the host at the first data',
      ({ surface }) => {
        surface.setHostError(WAIT);
        surface.fill({ name: 'Ada' });
        surface.setHostError(null);
      },
    ],
    [
      'an error of the host while the source has no data any more',
      ({ surface }) => {
        surface.fill({ name: 'Linus', city: 'Vic' });
        surface.setHostError(WAIT);
        surface.clear();
        surface.setHostError(null);
      },
    ],
    [
      'the wait for the second load of a widget',
      ({ surface, form }) => {
        form.failToLoad();
        surface.settle();
        surface.fill({ name: 'Ada' });
        vi.runAllTimers();
        surface.settle();
      },
    ],
  ])('is no change of the user after %s', (_name, open) => {
    const opened = openSurface(CITY);
    const { surface } = opened;

    open(opened);

    expect(surface.data()).toMatchObject({ city: 'Girona' });
    expect(surface.hasUnsavedChanges()).toBe(false);
    expect(surface.typedText()).toEqual({});
    surface.fill({ name: 'Ada', city: 'Paris' });
    expect(surface.data()).toEqual({ name: 'Ada', city: 'Paris' });
  });
});

describe('the first event `load` of a widget', () => {
  it('counts again for a row that went away during an error', () => {
    const { surface, form } = openSurface([repeater('lines', [input('lines.items.a')])], {
      data: { lines: [{}, {}] },
    });
    surface.isFirstLoadEvent('lines.items.a[1]');
    surface.setHostError(WAIT);
    surface.setData({ lines: [{}] });
    surface.setHostError(null);

    form.type('lines', [{}, {}]);

    expect(surface.isFirstLoadEvent('lines.items.a[1]')).toBe(true);
  });
});

describe('a page with too many default rows', () => {
  /** The number of widgets that the form made. */
  const widgetCount = ({ form }: ReturnType<typeof openSurface>) => form.uids().length;

  it.each<[string, (opened: ReturnType<typeof openSurface>) => void]>([
    [
      'the second load of a widget',
      ({ surface, form }) => {
        form.failToLoad();
        surface.settle();
        vi.runAllTimers();
      },
    ],
    [
      'an error of the host during which the source has no data any more',
      ({ surface }) => {
        surface.fill({ lines: [{}] });
        surface.setHostError(WAIT);
        surface.clear();
        surface.setHostError(null);
      },
    ],
  ])('makes no row after %s', (_name, change) => {
    const opened = openSurface([TOO_MANY_DEFAULT_ROWS]);

    change(opened);

    expect(widgetCount(opened)).toBeLessThan(10);
    expect(opened.surface.health().code).toBe(tooManyRowsHealthCode);
    // The form component writes the health of the store to the console.
    expect(opened.surface.store.getState().formHealth).toEqual(opened.surface.health());
  });

  it('keeps its error after a second data with too many rows', () => {
    const lines = Array.from({ length: MOST_WIDGETS }, () => ({}));
    const { surface } = openSurface([repeater('lines', [input('lines.items.a')])], {
      data: { lines },
    });

    expect(surface.fill({ lines })).toBe(false);

    expect(surface.health().code).toBe(tooManyRowsHealthCode);
    expect(surface.validate()).toBe(false);
  });
});

describe('the component', () => {
  it('gets no error of the time between two actions of one change', () => {
    const { surface } = openSurface([input('a'), input('b')], { data: {} });
    const seen: string[] = [];
    formHealth(surface.store.state$).subscribe(({ status }) => {
      seen.push(status);
    });

    surface.setData({ a: '1', b: '2' });
    surface.setErrors({ a: 'Taken', b: 'Taken' }, surface.data());
    surface.clear();
    surface.fill({ a: '3' });

    expect(seen).toEqual(['ok']);
  });

  it('gets the error of the host again after the source has no data any more', () => {
    const { surface } = openSurface([input('a')]);
    surface.fill({ a: '1' });
    surface.setHostError(WAIT);

    surface.clear();

    expect(surface.store.getState().formHealth).toMatchObject(WAIT);
  });

  it('has the same error in the store as for the component', () => {
    const { surface } = openSurface([TOO_MANY_DEFAULT_ROWS]);
    const tooManyRows = {
      status: 'errored',
      message: 'The data has too many rows for this page.',
      code: tooManyRowsHealthCode,
    };

    expect(surface.health()).toEqual(tooManyRows);
    expect(surface.store.getState().formHealth).toEqual(tooManyRows);

    surface.setHostError(WAIT);
    surface.clear();

    expect(surface.store.getState().formHealth).toMatchObject(WAIT);
  });

  it('is right again when the right data came during an error of the host', () => {
    const { surface, form } = openSurface([
      TOO_MANY_DEFAULT_ROWS,
      input('name'),
      text('copy', '{{ $form.name }}'),
    ]);
    surface.setHostError(WAIT);
    surface.fill({ lines: [{ a: '1' }], name: 'Ada' });

    surface.setHostError(null);

    expect(surface.health()).toEqual({ status: 'ok' });
    expect(form.widget('copy').props.value).toBe('Ada');
  });

  it('shows the component the empty form after the source has no data any more', () => {
    const { surface } = openSurface([input('name')]);
    surface.fill({ name: 'Ada' });
    const names: Json[] = [];
    surface.store.state$.subscribe(({ data }) => names.push(data['name']));

    surface.clear();

    expect(names).toEqual(['Ada', undefined]);
  });

  it('gets a new key for another record, because half a date is only in the web component', () => {
    const { surface } = openSurface([input('a')]);
    surface.fill({ a: '1' });
    const firstKey = surface.viewKey();
    surface.fill({ a: '2' });
    expect(surface.viewKey()).toBe(firstKey);

    surface.clear();
    const secondKey = surface.viewKey();
    surface.clear();

    expect(new Set([firstKey, secondKey, surface.viewKey()]).size).toBe(3);
  });

  it('gets one change for the opening of a page', () => {
    expect(openSurface([input('a')]).changeCount()).toBe(1);
  });
});

describe('several actions of one change', () => {
  it.each<[string, Json[], (opened: ReturnType<typeof openSurface>) => void]>([
    ['an error of the host', [], ({ surface }) => surface.setHostError(WAIT)],
    ['too many first rows', [TOO_MANY_DEFAULT_ROWS], () => undefined],
    [
      'a failed load during an error of the host',
      [],
      ({ surface, form }) => {
        surface.setHostError(WAIT);
        form.failToLoad();
        surface.settle();
      },
    ],
  ])('leave the form stopped after %s', (_name, more, stop) => {
    const count = vi.fn();
    const opened = openSurface(
      [input('a'), input('b'), text('counted', '{{ $fn.count($form.a) }}'), ...more],
      { data: {}, options: { functions: { count } } },
    );
    stop(opened);
    count.mockClear();

    opened.surface.setErrors({ a: 'Wrong', b: 'Wrong' }, opened.surface.data());
    opened.surface.store.dispatch({ type: 'SET_DATA', payload: { data: { a: 'x' } } });

    expect(count).not.toHaveBeenCalled();
    expect(opened.surface.store.getState().formHealth.status).toBe('errored');
  });

  it('tell the runtime about the change one time', () => {
    const { surface, changeCount } = openSurface([input('a'), input('b')], {
      data: {},
      options: {
        validator: () => ({ '~standard': { version: 1, vendor: 'x', validate: Object } }),
      },
    });
    const before = changeCount();

    surface.setData({ a: '1', b: '2' });

    expect(changeCount() - before).toBe(1);
  });

  it('compute the form one time also while a state needs too much work', () => {
    let calls = 0;
    const count = () => {
      calls += 1;
      return true;
    };
    const pairs = '$form.sizes.filter(a => $form.sizes.filter(b => a < b).length < 0).length';
    const rows = Array.from({ length: 3 }, () => ({ qty: '1' }));
    const { surface } = openSurface(
      [input('sizes'), repeater('lines', [input('lines.items.qty')])],
      {
        data: { lines: rows, sizes: [] },
        states: { large: `$fn.count() && ${pairs} > 0` },
        options: { functions: { count }, limits: { steps: 10_000_000 } },
      },
    );
    const callsOfMessages = (message: string) => {
      calls = 0;
      surface.setErrors(
        Object.fromEntries(rows.map((_row, index) => [`lines.${index}.qty`, message])),
        surface.data(),
      );
      return calls;
    };
    const callsWithNoError = callsOfMessages('Wrong');
    surface.setData({ sizes: Array.from({ length: 1_100 }, (_item, index) => index) });
    expect(surface.health().status).toBe('errored');

    expect(callsWithNoError).toBe(1);
    expect(callsOfMessages('Too few')).toBe(callsWithNoError);
  });

  /** Installs a browser extension that throws one time after a call of the result. */
  function stubExtension(): () => void {
    let throwsNext = false;
    const connection = {
      init: () => undefined,
      send: () => {
        if (throwsNext) {
          throwsNext = false;
          throw new Error('A fault of the extension.');
        }
      },
    };
    vi.stubGlobal('window', { __REDUX_DEVTOOLS_EXTENSION__: { connect: () => connection } });
    return () => {
      throwsNext = true;
    };
  }

  it('leave a form that gives its state when the browser extension throws in a reset', () => {
    const throwNext = stubExtension();
    const { surface } = openSurface([input('name')], { options: { devTools: true } });
    surface.fill({ name: 'Ada' });
    let names: Json[] = [];
    surface.store.state$.subscribe(({ data }) => names.push(data['name']));
    throwNext();

    expect(() => surface.clear()).toThrow('extension');

    names = [];
    surface.fill({ name: 'Bob' });
    expect(names).toContain('Bob');
    expect(surface.data()).toEqual({ name: 'Bob' });
  });

  it('leave a form that computes when the browser extension throws in one of them', () => {
    const throwNext = stubExtension();
    const { surface, form } = openSurface([input('a'), input('b'), text('copy', '{{ $form.a }}')], {
      data: { a: '1' },
      options: { devTools: true },
    });
    throwNext();

    expect(() => surface.setErrors({ a: 'x', b: 'y' }, surface.data())).toThrow('extension');

    expect(surface.health().status).toBe('ok');
    form.type('a', '2');
    expect(form.widget('copy').props.value).toBe('2');
    expect(surface.validate()).toBe(true);
  });
});
