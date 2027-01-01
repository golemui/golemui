import { errorCodes } from '@golemui/core';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { LOAD_AGAIN_DELAY, MOST_WIDGETS } from '../runtime-limits.js';
import { tooManyRowsHealthCode } from '../app-health-codes.js';
import { openSurface } from '../testing/open-surface.js';
import { validator } from '../testing/spec-catalog.js';
import { input, type Json, repeater, text } from '../testing/widgets.js';
import { localTimeOf } from './local-time.js';

// Two texts for one moment, so the local text is the same one in each time zone.
const NINE = '2026-01-01T09:00:00+05:00';
const NINE_IN_CAIRO = '2026-01-01T06:00:00+02:00';
const picker = (path: string) => input(path, { type: 'dateTimePicker' });

const LINES = repeater('lines', [
  input('lines.items.price'),
  input('lines.items.note', { defaultValue: 'none' }),
]);

describe('an open page', () => {
  describe('that waits for its first data', () => {
    it('has only read-only inputs, also with a `readonly` of the author and in a row', () => {
      const { surface, form } = openSurface(
        [
          input('name', { 'readonly.edit:deep': false, readonly: false }),
          input('locked', { readonly: true }),
          LINES,
        ],
        { states: { edit: 'true', 'edit:deep': 'true' } },
      );
      const isReadonly = (uid: string) => form.widget(uid).readonly === true;
      expect(['name', 'locked', 'lines'].map(isReadonly)).toEqual([true, true, true]);

      surface.fill({ name: 'Ada', lines: [{ price: '1' }] });

      expect(['name', 'locked', 'lines', 'lines.items.price[0]'].map(isReadonly)).toEqual([
        false,
        true,
        false,
        false,
      ]);
    });

    it('keeps the condition of the author, also one with 400 characters', () => {
      const start = "$form.name === 'Ada' || $form.name === '";
      const condition = `${start}${'x'.repeat(399 - start.length)}'`;
      expect(condition).toHaveLength(400);
      const { surface, form } = openSurface([
        input('name'),
        input('note', { readonly: { when: condition } }),
      ]);
      expect(form.widget('note').readonly).toBe(true);

      surface.fill({ name: 'Linus' });
      expect(form.widget('note').readonly).toBe(false);
      surface.fill({ name: 'Ada' });
      expect(form.widget('note').readonly).toBe(true);
    });

    it('sends nothing before the first data, because each value would be `null`', () => {
      const { surface } = openSurface([input('name')]);

      expect(surface.validate()).toBe(false);
      surface.fill({ name: 'Ada' });
      expect(surface.validate()).toBe(true);
    });

    it('reads the names of the app in its first computation', () => {
      const { form } = openSurface([text('customer', '{{ $route.params.id }}')], {
        values: { route: { params: { id: '42' } } },
      });

      expect(form.widget('customer').props.value).toBe('42');
    });

    it('has no name of the lock in its data', () => {
      const { surface } = openSurface([input('name')]);

      surface.fill({ name: 'Ada' });

      expect(JSON.stringify([surface.data(), surface.typedText()])).not.toContain('draft');
    });
  });

  describe('fill', () => {
    it('makes a `null` at an input an input that nobody touched, and keeps no first value there', () => {
      const optional = { validator: { type: 'string', minLength: 3 } };
      const { surface, form } = openSurface(
        [
          input('phone', { defaultValue: '555', ...optional }),
          input('city', { defaultValue: 'Girona' }),
          repeater('lines', [input('lines.items.note', { defaultValue: 'x', ...optional })]),
        ],
        { options: { validator } },
      );

      surface.fill({ phone: null, lines: [{ note: null, key: null }] });

      expect(surface.store.getState().data).toEqual({
        phone: undefined,
        city: 'Girona',
        lines: [{ note: undefined, key: null }],
      });
      expect(surface.validate()).toBe(true);
      expect(form.messages('phone')).toEqual([]);
      expect(surface.data()).toEqual({
        phone: null,
        city: 'Girona',
        lines: [{ note: null, key: null }],
      });
      expect(surface.hasUnsavedChanges()).toBe(false);
    });

    it('keeps the typed text of an input and takes each other new value', () => {
      const { surface, form } = openSurface([input('name'), input('phone')]);
      surface.fill({ name: 'Ada', phone: '1', version: 1 });
      form.type('name', 'Ada L');

      surface.fill({ name: 'Ada B', phone: '2', version: 2 });

      expect(surface.data()).toEqual({ name: 'Ada L', phone: '2', version: 2 });
      expect(Object.keys(surface.typedText())).toEqual(['name']);
      form.type('name', 'Ada B');
      expect(surface.hasUnsavedChanges()).toBe(false);
    });

    it('keeps the typed text of one cell while the rows are the same ones', () => {
      const { surface, form } = openSurface([LINES]);
      surface.fill({
        lines: [
          { id: 1, price: '1' },
          { id: 2, price: '2' },
        ],
      });
      form.type('lines.items.price[1]', '9');

      surface.fill({
        lines: [
          { id: 1, price: '5' },
          { id: 2, price: '6' },
        ],
      });

      expect(surface.data()['lines']).toEqual([
        { id: 1, price: '5', note: 'none' },
        { id: 2, price: '9', note: 'none' },
      ]);
      expect(Object.keys(surface.typedText())).toEqual(['lines']);
    });

    it.each([
      [
        'another order',
        [
          { id: 2, price: '6' },
          { id: 1, price: '5' },
        ],
        [
          { id: 2, price: '9', note: 'none' },
          { id: 1, price: '5', note: 'none' },
        ],
      ],
      [
        'one more row',
        [
          { id: 0, price: '0' },
          { id: 1, price: '5' },
          { id: 2, price: '6' },
        ],
        [
          { id: 0, price: '0', note: 'none' },
          { id: 1, price: '5', note: 'none' },
          { id: 2, price: '9', note: 'none' },
        ],
      ],
    ])('writes the typed text into the row with the same id after %s', (_name, lines, expected) => {
      const { surface, form } = openSurface([LINES]);
      surface.fill({
        lines: [
          { id: 1, price: '1' },
          { id: 2, price: '2' },
        ],
      });
      form.type('lines.items.price[1]', '9');

      surface.fill({ lines });

      expect(surface.data()['lines']).toEqual(expected);
      expect(surface.hasUnsavedChanges()).toBe(true);
    });

    it('stops the page for a first data with too many rows, and keeps the values at a later one', () => {
      const tooMany = { lines: Array.from({ length: MOST_WIDGETS }, () => ({})) };
      const { surface, issues, changeCount } = openSurface([LINES]);
      const before = changeCount();

      expect(surface.fill(tooMany)).toBe(false);
      // The health is another one, so the runtime must tell the component and the host.
      expect(changeCount()).toBeGreaterThan(before);
      expect(surface.health().code).toBe(tooManyRowsHealthCode);
      expect(surface.fill({ lines: [{ price: '1' }] })).toBe(true);
      expect(surface.health()).toEqual({ status: 'ok' });
      expect(surface.fill(tooMany)).toBe(false);

      expect(surface.health()).toEqual({ status: 'ok' });
      expect(surface.data()).toEqual({ lines: [{ price: '1', note: 'none' }] });
      const issue = {
        code: 'VALUE_TOO_LARGE',
        severity: 'error',
        message:
          'The data makes more than 10000 widgets of the page "page". A repeater makes its ' +
          'widgets for each row. Load fewer rows.',
        page: 'pages.page',
      };
      expect(issues).toEqual([issue, issue]);
    });

    it('keeps the texts of the times of a list that the user changed, and takes each other one', () => {
      const visits = repeater('visits', [picker('visits.items.at')]);
      const { surface, form } = openSurface([visits, picker('since')]);
      surface.fill({ visits: [{ at: NINE }], since: NINE });
      form.type('visits', [...surface.store.getState().data['visits'], {}]);

      surface.fill({ visits: [{ at: NINE_IN_CAIRO }], since: NINE_IN_CAIRO });

      expect(surface.data()).toEqual({
        visits: [{ at: NINE }, { at: null }],
        since: NINE_IN_CAIRO,
      });
    });

    it('gives a time that the user typed in a new row no text of the new data', () => {
      const { surface, form } = openSurface([repeater('visits', [picker('visits.items.at')])]);
      surface.fill({ visits: [{}] });
      form.type('visits', [{}, { at: localTimeOf(NINE) }]);

      surface.fill({ visits: [{}, { at: NINE }] });

      expect(surface.data()).toEqual({
        visits: [{ at: null }, { at: new Date(NINE).toISOString() }],
      });
    });

    it('takes the new text of a time below the path of an input that the user changed', () => {
      const { surface, form } = openSurface([input('stay', { type: 'tags' }), picker('stay.at')]);
      surface.fill({ stay: { at: NINE } });
      form.type('stay', { at: localTimeOf(NINE), note: 'x' });

      surface.fill({ stay: { at: NINE_IN_CAIRO } });

      expect(surface.data()).toEqual({ stay: { at: NINE_IN_CAIRO, note: 'x' } });
    });
  });

  describe('hasUnsavedChanges', () => {
    const BODY = [
      input('name'),
      input('count', { type: 'numberinput' }),
      input('city', { defaultValue: 'Girona' }),
      input('hidden', { include: { when: "$form.name === 'show'" } }),
      input('at', { type: 'dateTimePicker' }),
      LINES,
    ];

    it.each<[string, (form: Json) => void, boolean]>([
      ['nothing', () => undefined, false],
      ['an empty text at an input with no value', (form) => form.type('name', ''), false],
      ['no number at an input with no value', (form) => form.type('count', undefined), false],
      ['a text', (form) => form.type('name', 'a'), true],
      ['a changed first value of the document', (form) => form.type('city', ''), true],
      ['the same time in another form', (form) => form.type('at', '2026-11-26T10:00'), false],
      ['another time', (form) => form.type('at', '2026-11-26T10:01'), true],
      ['a value in a row', (form) => form.type('lines.items.price[0]', '2'), true],
      [
        'a text and then the text of before',
        (form) => {
          form.type('lines.items.price[0]', '2');
          form.type('lines.items.price[0]', '1');
        },
        false,
      ],
      [
        'a value of an input that is hidden now',
        (form) => {
          form.type('name', 'show');
          form.type('hidden', 'typed');
          form.type('name', '');
        },
        false,
      ],
    ])('after %s', (_name, act, expected) => {
      const { surface, form } = openSurface(BODY);
      surface.fill({ name: null, at: '2026-11-26T10:00:00', lines: [{ price: '1' }] });

      act(form);

      expect(surface.hasUnsavedChanges()).toBe(expected);
    });

    it('is false after the save of these values, and true for a text typed after it', () => {
      const { surface, form } = openSurface(BODY);
      surface.fill({ id: 1, name: 'Ada', at: '2026-10-25T01:30:00Z' });
      form.type('name', 'Linus');
      const sent = surface.data();

      form.type('name', 'Linus T');
      surface.markSaved(sent);
      expect(surface.hasUnsavedChanges()).toBe(true);

      form.type('name', 'Linus');
      expect(surface.hasUnsavedChanges()).toBe(false);
    });
  });

  it('counts a saved part of the data as saved, and keeps the start values of the other inputs', () => {
    const { surface } = openSurface([input('name'), input('phone')], {
      data: { name: 'Ada', phone: '1' },
    });

    surface.markSaved({ name: 'Ada' });

    expect(surface.hasUnsavedChanges()).toBe(false);
  });

  describe('typedText', () => {
    it('has only the changed inputs, and no secret one, and a later page gets it again', () => {
      const secret = (path: string, autocomplete: string) =>
        input(path, { props: { autocomplete } });
      const body = [
        input('address.city'),
        input('phone'),
        input('note'),
        secret('password', 'section-a Current-Password'),
        secret('code', 'one-time-code'),
        secret('email', 'email'),
        repeater('cards', [secret('cards.items.number', 'cc-number'), input('cards.items.name')]),
      ];
      const { surface, form } = openSurface(body, { data: { phone: '1', cards: [{}] } });

      form.type('address.city', 'Girona');
      form.type('phone', '');
      form.type('password', 'secret one');
      form.type('code', 'secret two');
      form.type('email', 'a@b.c');
      form.type('cards', [
        { number: 'secret three', name: 'Ada' },
        { number: 'secret four', name: 'Linus' },
      ]);

      const typed = surface.typedText();
      expect(Object.keys(typed).sort()).toEqual(['address.city', 'cards', 'email', 'phone']);
      // A row with no `id` says with `null` that the user changed the secret value.
      expect(typed['cards']).toMatchObject({ value: [{ number: null }, { number: null }] });
      expect(JSON.stringify(typed)).not.toMatch(/secret|password|code/);

      const next = openSurface(body, { typedText: typed });
      expect(next.surface.typedText()).toEqual(typed);
      next.surface.fill({ phone: '1', cards: [{}] });
      expect(next.surface.data()).toEqual({
        address: { city: 'Girona' },
        phone: null,
        note: null,
        password: null,
        code: null,
        email: 'a@b.c',
        cards: [
          { number: null, name: 'Ada' },
          { number: null, name: 'Linus' },
        ],
      });
      expect(Object.keys(next.surface.typedText()).sort()).toEqual(Object.keys(typed).sort());
      expect(next.issues).toEqual([]);
    });
  });

  it.each([
    ['current-password', false],
    ['new-password', false],
    ['one-time-code', false],
    ['cc-number', false],
    ['billing CC-CSC', false],
    ['cc-name', true],
    ['username', true],
    ['{{ $form.kind }}', false],
    [{ key: 'secret' }, false],
    [undefined, true],
  ])(
    'keeps the text of an input with `autocomplete` %j for a later visit: %s',
    (autocomplete, isKept) => {
      const props = autocomplete === undefined ? {} : { autocomplete };
      const body = [
        input('a', { props }),
        input('b', { props: { 'autocomplete.busy': 'cc-csc' } }),
      ];
      const { surface, form } = openSurface(body as Json[], {
        data: {},
        states: { busy: 'false' },
      });

      form.type('a', 'typed');
      form.type('b', 'typed');

      expect(Object.keys(surface.typedText())).toEqual(isKept ? ['a'] : []);
    },
  );

  describe('setProp', () => {
    const BODY = [
      text('total', 'x', { props: { value: '{{ $form.name }}', note: 'first' } }),
      input('name'),
      repeater('lines', [text('found', 'y'), input('lines.items.price')]),
    ];
    const noteOf = (form: Json, uid: string) => form.widget(uid).props.note;

    it('changes one prop of the widget and keeps the others', () => {
      const { surface, form } = openSurface(BODY, { data: {} });

      surface.setProp('total', 'note', 'second');
      form.type('name', 'Ada');

      expect(form.widget('total').props).toEqual({ value: 'Ada', note: 'second' });
    });

    it('changes the widget of one row, or of every row, also of a row that comes later', () => {
      const { surface, form } = openSurface(BODY, { data: { lines: [{}, {}] } });

      surface.setProp('found', 'note', 'one', { index: 1, indexes: [1], path: 'lines.1' });
      expect([0, 1].map((row) => noteOf(form, `found[${row}]`))).toEqual([undefined, 'one']);

      surface.setProp('found', 'note', 'all');
      form.type('lines', [{}, {}, {}]);
      surface.settle();
      expect([0, 1, 2].map((row) => noteOf(form, `found[${row}]`))).toEqual(['all', 'all', 'all']);
    });

    it('gives a new row the props of all rows, and keeps the ones of a single row', () => {
      const { surface, form } = openSurface(BODY, { data: { lines: [{}] } });
      surface.setProp('found', 'note', 'all');
      surface.setProp('found', 'label', 'also');
      surface.setProp('found', 'note', 'one', { index: 0, indexes: [0], path: 'lines.0' });

      form.type('lines', [{}, {}]);
      surface.settle();

      const propsOf = (row: number) => form.widget(`found[${row}]`).props;
      expect(propsOf(0)).toMatchObject({ note: 'one', label: 'also' });
      expect(propsOf(1)).toMatchObject({ note: 'all', label: 'also' });
    });

    it('changes only one row of a repeater in a repeater', () => {
      const inner = repeater('teams.items.people', [text('found', 'y')]);
      const { surface, form } = openSurface([repeater('teams', [inner])], {
        data: { teams: [{ people: [{}, {}] }, { people: [{}, {}] }] },
      });

      const row = { index: 0, indexes: [1, 0], path: 'teams.1.people.0' };
      surface.setProp('found', 'note', 'one', row);

      const rows = ['[0][0]', '[0][1]', '[1][0]', '[1][1]'];
      expect(rows.map((indexes) => noteOf(form, `found${indexes}`))).toEqual([
        undefined,
        undefined,
        'one',
        undefined,
      ]);
    });
  });

  describe('setHostError', () => {
    const BODY = [input('name'), text('shown', '{{ $form.name }}')];
    const DOWN = { status: 'errored', message: 'The server is down.' } as const;

    it('stops the computations of the page until the host ends the error', () => {
      const { surface, form } = openSurface(BODY, { data: { name: 'Ada' } });

      surface.setHostError(DOWN);
      surface.setData({ name: 'Linus' });
      expect(form.widget('shown').props.value).toBe('Ada');

      surface.setHostError(null);
      expect(form.widget('shown').props.value).toBe('Linus');
    });

    it('gives the store the message and the code of the host, for the form component', () => {
      const { surface } = openSurface(BODY, { data: {} });
      const healthOfStore = () => surface.store.getState().formHealth;

      surface.setHostError(DOWN);
      expect(healthOfStore()).toEqual({ ...DOWN, code: 1000 });
      surface.setHostError({ ...DOWN, code: 2000 });
      expect(healthOfStore()).toEqual({ ...DOWN, code: 2000 });
      surface.setHostError(null);
      expect(healthOfStore()).toEqual({ status: 'ok' });
    });

    it('changes nothing for the end of an error that the page does not have', () => {
      const { surface } = openSurface(BODY, { data: {} });
      const before = surface.store.getState();

      surface.setHostError(null);

      expect(surface.store.getState()).toBe(before);
    });
  });

  describe('setErrors', () => {
    it('shows a message at a list that the user did not change', () => {
      const { surface, form, issues } = openSurface([input('tags', { type: 'tags' })], {
        data: { tags: ['a'] },
      });

      // The host sends a copy of the data, so the list is another object.
      const isShown = surface.setErrors({ tags: 'Too few' }, structuredClone(surface.data()));

      expect(isShown()).toBe(true);
      expect(form.messages('tags')).toEqual(['Too few']);
      expect(issues).toEqual([]);
    });

    it('names the path, the page and the reason for a message with no place', () => {
      const { surface, issues } = openSurface(
        [input('name'), input('locked', { readonly: true })],
        { data: { name: 'Ada', locked: 'x' } },
      );

      const messages = { wrong: 'a', locked: 'b', name: 'c' };

      expect(surface.setErrors(messages, { locked: 'x', name: 'Linus' })()).toBe(false);

      const issue = (reason: string, path: string) => ({
        code: 'INPUT_NOT_FOUND',
        severity: 'warning',
        message: `${reason} the path "${path}" of the page "page".`,
        page: 'pages.page',
      });
      expect(issues).toEqual([
        issue('A message is not shown, because the user sees no input with', 'wrong'),
        issue('A message is not shown, because the user cannot change the input with', 'locked'),
        issue('A message is not shown, because the user already changed the input with', 'name'),
      ]);
    });
  });

  it('writes nothing for values with no known path, and names each path', () => {
    const { surface, issues } = openSurface([input('name')], { data: {} });
    const before = surface.store.getState();

    surface.setData({ wrong: 1 });

    expect(surface.store.getState()).toBe(before);
    expect(issues.map(({ message }) => message)).toEqual([
      'A value was not written, because no input has the path "wrong" of the page "page".',
    ]);
  });

  it('shows the messages of the inputs that nobody touched when it checks the form', () => {
    const { surface, form } = openSurface([input('name', { validator: { required: true } })], {
      data: {},
      options: { validator },
    });

    expect(surface.validate()).toBe(false);

    expect(form.messages('name')).toEqual(['Required']);
  });

  it('gives the same list of errors while the errors are equal', () => {
    const throws = '{{ $form.name.length.map(part => part) }}';
    const { surface } = openSurface([input('name'), text('total', throws)], {
      data: { name: 'Ada' },
    });
    const errors = surface.widgetErrors();
    expect(errors).toHaveLength(1);

    surface.setData({ name: 'Linus' });

    expect(surface.widgetErrors()).toBe(errors);
  });

  describe('a widget whose code did not load', () => {
    beforeEach(() => {
      vi.useFakeTimers();
    });
    afterEach(() => {
      vi.useRealTimers();
    });

    /** A page with the function that a widget calls after a failed load of its type. */
    function pageWithLoads() {
      const opened = openSurface([input('name')], { data: {} });
      const { surface, form } = opened;
      const failToLoad = (type: string) => {
        form.failToLoad(type);
        surface.settle();
      };
      const view = () => [
        surface.viewKey(),
        surface.health().status,
        surface.store.getState().formHealth.status,
      ];
      return { ...opened, failToLoad, view };
    }

    it('loads one more time, and the second failure shows the error', () => {
      const { failToLoad, view, surface } = pageWithLoads();

      failToLoad('chart');
      // The form stays on the screen in this time, and it cannot send a submit.
      expect(view()).toEqual(['page:1', 'ok', 'errored']);
      expect(surface.validate()).toBe(false);
      vi.advanceTimersByTime(LOAD_AGAIN_DELAY);
      expect(view()).toEqual(['page:1:again', 'ok', 'ok']);
      expect(surface.validate()).toBe(true);

      failToLoad('chart');
      vi.runAllTimers();
      expect(view()).toEqual(['page:1:again', 'errored', 'errored']);
      expect(surface.health().code).toBe(errorCodes.widgetCouldNotBeLoaded);
    });

    it.each([
      ['two types', ['chart', 'map']],
      ['one type', ['chart', 'chart']],
    ])('counts the failures of two widgets of %s in one draw as one', (_name, types) => {
      const { failToLoad, view } = pageWithLoads();

      types.forEach(failToLoad);
      expect(view()).toEqual(['page:1', 'ok', 'errored']);
      vi.runAllTimers();

      expect(view()).toEqual(['page:1:again', 'ok', 'ok']);
    });

    it('does not count a late failure of another type as the second one', () => {
      const { failToLoad, view } = pageWithLoads();
      failToLoad('chart');
      vi.runAllTimers();

      // The new draw waits for the same load as the old one, because a type loads one time.
      failToLoad('map');
      expect(view()).toEqual(['page:1:again', 'ok', 'errored']);
      vi.runAllTimers();
      expect(view()).toEqual(['page:1:again', 'ok', 'ok']);

      failToLoad('map');
      expect(view()).toEqual(['page:1:again', 'errored', 'errored']);
    });

    it('shows the error at once when a type of before fails beside a new one', () => {
      const { failToLoad, view } = pageWithLoads();
      failToLoad('chart');
      vi.runAllTimers();

      failToLoad('map');
      failToLoad('chart');

      expect(view()).toEqual(['page:1:again', 'errored', 'errored']);
      expect(vi.getTimerCount()).toBe(0);
    });

    it('keeps the error of the host during the loads', () => {
      const { failToLoad, view, surface } = pageWithLoads();
      surface.setHostError({ status: 'errored', message: 'Wait' });

      failToLoad('chart');
      expect(surface.health()).toEqual({ status: 'errored', message: 'Wait' });
      vi.runAllTimers();
      expect(view()).toEqual(['page:1:again', 'errored', 'errored']);
      surface.setHostError(null);
      expect(view()).toEqual(['page:1:again', 'ok', 'ok']);

      surface.setHostError({ status: 'errored', message: 'Wait' });
      failToLoad('chart');
      expect(surface.health()).toEqual({ status: 'errored', message: 'Wait' });
      surface.setHostError(null);
      expect(surface.health().code).toBe(errorCodes.widgetCouldNotBeLoaded);
    });

    it('loads nothing after the page is closed', () => {
      const { failToLoad, surface } = pageWithLoads();
      failToLoad('chart');

      surface.close();

      expect(vi.getTimerCount()).toBe(0);
      expect(surface.viewKey()).toBe('page:1');
    });
  });

  it('keeps the error of a state whose condition needs too much work', () => {
    const list = '[1,1,1,1,1,1,1,1,1,1]';
    const levels = Array.from({ length: 8 });
    const tooMuchWork = levels.reduce<string>((inner) => `${list}.map(n => ${inner})`, 'n');

    const { surface } = openSurface([input('name')], {
      data: {},
      states: { heavy: `${tooMuchWork}.length > 0` },
    });

    expect(surface.health()).toMatchObject({
      status: 'errored',
      code: errorCodes.expressionRejectedError,
      message: expect.stringContaining('Rejected expression'),
    });
  });

  it('gives one issue with no widget for states that need too much work together', () => {
    const state = '$form.sizes.filter(a => a < 0).length > 0';
    const { surface, issues } = openSurface([input('sizes')], {
      data: { sizes: [] },
      states: Object.fromEntries(
        Array.from({ length: 20 }, (_item, index) => [`s${index}`, state]),
      ),
      options: { limits: { steps: 10_000 } },
    });
    surface.settle();
    expect(issues).toEqual([]);

    surface.setData({ sizes: Array.from({ length: 1_000 }, (_item, index) => index) });
    surface.settle();
    surface.settle();

    expect(issues).toEqual([
      {
        code: 'COMPUTATION_TOO_LARGE',
        severity: 'error',
        message: 'The expressions of the page "page" need too much work.',
        path: '/pages/page',
        page: 'pages.page',
      },
    ]);
  });

  it('gives a second issue for too much work after its widget had another error', () => {
    const fail = () => {
      throw new Error('no');
    };
    const value = '{{ $form.isBroken ? $fn.fail() : $form.sizes.filter(a => a < 0).length }}';
    const { surface, issues } = openSurface([input('sizes'), input('isBroken'), text('a', value)], {
      data: { sizes: [] },
      options: { functions: { fail }, limits: { steps: 1_000 } },
    });
    const sizes = Array.from({ length: 1_000 }, (_item, index) => index);

    for (const isBroken of [false, true, false]) {
      surface.setData({ sizes, isBroken });
      surface.settle();
    }

    expect(issues.map(({ code, uid }) => [code, uid])).toEqual([
      ['COMPUTATION_TOO_LARGE', 'a'],
      ['WIDGET_ERROR', 'a'],
      ['COMPUTATION_TOO_LARGE', 'a'],
    ]);
  });

  it('sends nothing after it is closed', () => {
    const { surface } = openSurface([input('name')], { data: { name: 'Ada' } });
    expect(surface.validate()).toBe(true);

    surface.close();

    expect(surface.validate()).toBe(false);
  });

  it('keeps the text of an entered time with its row when another row goes', () => {
    const { surface } = openSurface(
      [repeater('visits', [input('visits.items.at', { type: 'dateTimePicker' })])],
      {
        data: {
          visits: [
            { at: '2026-01-01T09:00:00Z' },
            { at: '2026-10-25T01:30:00+01:00' },
            { at: '2026-10-25T00:30:00Z' },
          ],
        },
      },
    );
    const { store } = surface;
    const { visits } = store.getState().data;

    store.dispatch({
      type: 'SET_WIDGET_DATA',
      payload: { path: 'visits', data: visits.slice(1), rowChange: { type: 'removed', index: 0 } },
    });

    // Both times are one moment, so only the text says which row it is.
    expect(surface.data()).toEqual({
      visits: [{ at: '2026-10-25T01:30:00+01:00' }, { at: '2026-10-25T00:30:00Z' }],
    });
  });

  it('gives a component the state of an action after the work that follows the action', () => {
    const { surface } = openSurface([input('name')], { data: {} });
    const seen: unknown[] = [];
    surface.store.state$.subscribe((state) => seen.push(state));

    surface.store.dispatch({ type: 'SET_WIDGET_DATA', payload: { path: 'name', data: 'Ada' } });

    expect(seen.at(-1)).toBe(surface.store.getState());
  });
});
