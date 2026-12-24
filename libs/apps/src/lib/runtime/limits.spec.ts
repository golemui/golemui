import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { MOST_ROUNDS, MOST_WIDGETS } from './runtime-limits.js';
import type { AppRuntimeIssue } from './app-runtime-issue.js';
import { tooManyRowsHealthCode } from './app-health-codes.js';
import { openPage } from './testing/open-page.js';
import { button, input, repeater, text } from './testing/widgets.js';

const LINES = repeater('lines', [input('lines.items.price')]);
const TOO_MANY_LINES = Array.from({ length: MOST_WIDGETS }, () => ({ price: '1' }));

describe('the limits of a page', () => {
  it('has the code 100 for too many rows, because a host can compare with the number', () => {
    expect(tooManyRowsHealthCode).toBe(100);
  });

  beforeEach(() => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
  });
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('stops a page whose first data makes too many widgets, and sends no submit', async () => {
    const issues: AppRuntimeIssue[] = [];
    const onHealth = vi.fn();
    const onSubmit = vi.fn();
    const { runtime, form } = openPage([LINES, button('send', { actionType: 'submit' })], {
      data: { lines: TOO_MANY_LINES },
      onIssue: (issue) => issues.push(issue),
      onHealth,
      onSubmit,
    });
    runtime.start();

    form.submit();
    runtime.view.handleFormSubmit(form.view().key);
    await runtime.idle();

    const health = {
      status: 'errored',
      message: 'The data has too many rows for this page.',
      code: tooManyRowsHealthCode,
    };
    expect(form.view().health).toEqual(health);
    expect(onHealth.mock.calls).toEqual([[health]]);
    expect(issues.map(({ code }) => code)).toEqual(['VALUE_TOO_LARGE']);
    expect(onSubmit).not.toHaveBeenCalled();
    // No row of the data reached the form.
    expect(form.uids()).not.toContain('lines.items.price[0]');
  });

  it('counts the rows of a first value of the document', () => {
    const { form } = openPage([
      repeater('lines', [input('lines.items.price')], { defaultValue: TOO_MANY_LINES }),
    ]);

    expect(form.view().health.code).toBe(tooManyRowsHealthCode);
  });

  it('counts the default rows of repeaters in each other, before it makes a row', () => {
    const rows = Array.from({ length: 30 }, () => ({}));
    const inner = repeater('a.items.b.items.c', [input('a.items.b.items.c.items.d')], {
      defaultValue: rows,
    });
    const middle = repeater('a.items.b', [inner], { defaultValue: rows });

    const { form } = openPage([repeater('a', [middle], { defaultValue: rows })]);

    expect(form.view().health.code).toBe(tooManyRowsHealthCode);
    expect(form.uids()).toHaveLength(2);
  });

  it('counts a widget with a value for each of many states as more than one', () => {
    const names = Array.from({ length: 2_000 }, (_, index) => `s${index}`);
    const states = Object.fromEntries(names.map((name) => [name, 'false']));
    const labels = Object.fromEntries(names.map((name) => [`label.${name}`, 'x']));
    const body = [repeater('lines', [input('lines.items.price', { label: 'Price', ...labels })])];
    const linesOf = (count: number) => ({ lines: Array.from({ length: count }, () => ({})) });

    expect(openPage(body, { states, data: linesOf(5) }).form.view().health.status).toBe('ok');
    expect(openPage(body, { states, data: linesOf(1_000) }).form.view().health.code).toBe(
      tooManyRowsHealthCode,
    );
  });

  it('keeps the error view after `updateData`, because the refused data is gone', () => {
    const { runtime, form } = openPage([LINES], { data: { id: 7, lines: TOO_MANY_LINES } });

    runtime.updateData({ lines: [{ price: '1' }] });

    expect(form.view().health.code).toBe(tooManyRowsHealthCode);
  });

  it('gives the health `errored` before `start()`, so a server can read it', () => {
    const { runtime } = openPage([LINES], { data: { lines: TOO_MANY_LINES } });

    expect(runtime.view.surfaces()[0].health.status).toBe('errored');
  });

  it('gives an error to the widget with a value that is too large, and the page works', () => {
    const issues: AppRuntimeIssue[] = [];
    const { runtime, form } = openPage(
      [input('name'), text('list', '{{ $meta.rows }}'), text('shown', '{{ $form.name }}')],
      { values: { rows: [1, 2, 3] }, limits: { valuePlaces: 10 }, onIssue: (i) => issues.push(i) },
    );
    runtime.start();

    runtime.setValues({ rows: Array.from({ length: 20 }, (_, index) => index) });
    form.type('name', 'Ada');

    expect(issues).toMatchObject([{ code: 'VALUE_TOO_LARGE', uid: 'list' }]);
    expect(form.widget('list').props.value).toEqual([1, 2, 3]);
    expect(form.widget('shown').props.value).toBe('Ada');
    expect(form.view().health).toEqual({ status: 'ok' });
  });

  it('gives one issue for a computation that is too large, one entry for each widget, and no submit', async () => {
    const issues: AppRuntimeIssue[] = [];
    const lists: string[][] = [];
    const onSubmit = vi.fn();
    const count = '{{ $meta.rows.filter(row => row > $form.name.length).length }}';
    const { runtime, form } = openPage(
      [
        input('name'),
        text('a', count),
        text('b', count),
        text('c', count),
        button('send', { actionType: 'submit' }),
      ],
      {
        values: { rows: [1] },
        limits: { steps: 100 },
        onIssue: (issue) => issues.push(issue),
        onWidgetErrors: (errors) => lists.push(errors.map(({ code, uid }) => `${code} ${uid}`)),
        onSubmit,
      },
    );
    runtime.start();

    // The first text alone is over the limit, so each later computation is too large too.
    runtime.setValues({ rows: Array.from({ length: 200 }, (_, index) => index) });
    form.submit();
    runtime.view.handleFormSubmit(form.view().key);
    await runtime.idle();

    expect(issues).toHaveLength(1);
    expect(issues[0]).toMatchObject({ code: 'COMPUTATION_TOO_LARGE', severity: 'error' });
    expect(lists.at(-1)).toEqual(['a', 'b', 'c'].map((uid) => `COMPUTATION_TOO_LARGE ${uid}`));
    expect(onSubmit).not.toHaveBeenCalled();

    runtime.setValues({ rows: [1] });
    form.submit();
    await runtime.idle();
    expect(lists.at(-1)).toEqual([]);
    expect(onSubmit).toHaveBeenCalledTimes(1);
  });

  it('ends the work of a callback that changes the page in each call, and keeps the page', () => {
    const issues: AppRuntimeIssue[] = [];
    let calls = 0;
    const { runtime, form } = openPage([input('name'), input('other')], {
      onIssue: (issue) => issues.push(issue),
    });
    runtime.start();
    runtime.view.subscribe(() => {
      calls += 1;
      runtime.setError(calls % 2 === 0 ? null : { message: `Error ${calls}` });
    });

    runtime.setError({ message: 'First' });

    expect(calls).toBe(MOST_ROUNDS);
    expect(issues).toEqual([
      {
        code: 'TOO_MUCH_WORK',
        severity: 'error',
        message:
          'One change caused more than 1000 rounds of work, so the runtime stopped. A callback or a ' +
          'listener changes the runtime in each call.',
      },
    ]);
    form.type('other', 'x');
    expect(runtime.getData()).toEqual({ name: null, other: 'x' });
  });
});
