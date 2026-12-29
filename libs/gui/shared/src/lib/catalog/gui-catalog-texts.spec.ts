import type { AppCatalog, AppWidget } from '@golemui/apps';
import type { AppWidgetText } from '@golemui/apps/agent';
import { validatePageBody } from '@golemui/apps/validator';
import { describe, expect, it } from 'vitest';
import { guiCatalog } from './gui-catalog.generated';
import { guiCatalogTexts } from './gui-catalog-texts';
import { guiExampleApp } from './gui-example-app';
import { guiMinorProps } from './gui-minor-props';
import { guiValidatorTexts } from './gui-validator-texts';

const catalog: AppCatalog = guiCatalog;
const widgetTexts: { readonly [widgetType: string]: AppWidgetText } = guiCatalogTexts.widgets ?? {};
const entries = Object.entries(widgetTexts);

/**
 * The events with a detail, and the keys of the detail. The catalog has only the names of the
 * events. A detail with no keys is a text, or an object whose keys come from the document.
 */
const EVENTS_WITH_DETAIL: { widgetType: string; event: string; keys: string[] }[] = [
  { widgetType: 'dropdown', event: 'filter', keys: [] },
  { widgetType: 'multiDropdown', event: 'filter', keys: [] },
  { widgetType: 'accordion', event: 'change', keys: [] },
  { widgetType: 'sidebar', event: 'change', keys: ['open'] },
  { widgetType: 'tabs', event: 'change', keys: [] },
  { widgetType: 'chart', event: 'click', keys: ['row', 'index', 'key'] },
  { widgetType: 'table', event: 'click', keys: ['row', 'index'] },
  { widgetType: 'link', event: 'click', keys: ['href'] },
  { widgetType: 'menuButton', event: 'click', keys: ['value'] },
  { widgetType: 'breadcrumb', event: 'click', keys: ['value'] },
  { widgetType: 'menu', event: 'click', keys: ['value'] },
];

/** Type names that a text of another type uses as a normal word, each with its meaning there. */
const NORMAL_WORDS: { [widgetType: string]: string } = {
  button: 'a part that the user clicks',
  image: 'a kind of file, as in `image/*`',
  list: 'several values, or a list of choices',
  number: 'how many',
  repeater: 'the one type that the format of an app knows, so a text about its rows names it',
};

/** The value that a description shows: the first one after a colon. */
const VALUE = /[^`:.]: `([^`]+)`/;

/** Inputs with no value in their description. The type of the value in their line is enough. */
const NO_VALUE = [
  'checkbox',
  'checkboxGroup',
  'dropdown',
  'fileUpload',
  'list',
  'markdown',
  'multiDropdown',
  'multiFileUpload',
  'multiList',
  'number',
  'password',
  'radiogroup',
  'rating',
  'repeater',
  'select',
  'slider',
  'textarea',
  'textinput',
  'toggle',
];

/** Texts that use the name of their own widget type for another thing. */
const OWN_NAME: { [widgetType: string]: string } = {
  currency: 'is also a prop',
  markdown: 'is also the language of the value',
};

/** Names in backticks that are no prop of the type, each with its meaning in the texts. */
const OTHER_NAMES: { [name: string]: string } = {
  address: 'a uid in an example',
  body: 'a value of `variant`',
  end: 'a key of a range',
  exactLength: 'a rule of a validator',
  file: 'a type of a validator',
  files: 'a type of a validator',
  false: 'a value',
  h1: 'a value of `variant`',
  include: 'a key of a widget',
  key: 'a key of a column or a series',
  label: 'a key of a widget',
  maxLength: 'a rule of a validator',
  pie: 'a value of `chartType`',
  readonly: 'a key of an input',
  disabled: 'a key of a widget',
  size: 'a key of a widget',
  true: 'a value',
  uid: 'a key of a widget, a section or a tab',
  validator: 'a key of an input',
  value: 'a key of an item',
  weekdays: 'a key of a time that the user cannot pick',
  change: 'an event',
  click: 'an event',
  delete: 'the name of an icon',
  filter: 'an event',
  EUR: 'the code of a currency',
  USD: 'the code of a currency',
  email: 'a value of `autocomplete`',
  maximum: 'a rule of a validator, or a prop',
};

/** The form of each date and time in a value. The validator of apps accepts any text there. */
function temporalForm(widgetType: string): RegExp | undefined {
  if (/dateTime/i.test(widgetType)) {
    return /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}$/;
  }
  if (/time/i.test(widgetType)) {
    return /^\d{2}:\d{2}:\d{2}$/;
  }
  return /date|calendar/i.test(widgetType) ? /^\d{4}-\d{2}-\d{2}$/ : undefined;
}

/** Each text of a value, at each depth. */
function textsIn(value: unknown): string[] {
  if (typeof value === 'object' && value !== null) {
    return Object.values(value).flatMap(textsIn);
  }
  return typeof value === 'string' ? [value] : [];
}

/** Every word that stands alone between two backticks. */
function namesIn(text: string): string[] {
  return [...text.matchAll(/`([A-Za-z]\w*)`/g)].map(([, name]) => name ?? '');
}

function issuesOf(widget: AppWidget): unknown[] {
  return validatePageBody({ body: [widget] }, { catalog: guiCatalog }).issues;
}

describe('guiCatalogTexts', () => {
  it('has a description of each widget type of the catalog, and of no other one', () => {
    expect(Object.keys(widgetTexts).sort()).toEqual(Object.keys(catalog).sort());
    for (const [widgetType, { description }] of entries) {
      expect(description, widgetType).toBeTruthy();
    }
  });

  it('has the texts of the validators and the example app', () => {
    expect(guiCatalogTexts.validators).toBe(guiValidatorTexts);
    expect(guiCatalogTexts.exampleApp).toBe(guiExampleApp);
  });

  it('gives each widget type its minor props', () => {
    const minorProps = entries.flatMap(([widgetType, text]) =>
      text.minorProps === undefined ? [] : [[widgetType, text.minorProps]],
    );

    expect(Object.fromEntries(minorProps)).toEqual(guiMinorProps);
  });

  describe('the descriptions', () => {
    it('are one line of at most 250 characters', () => {
      for (const [widgetType, { description }] of entries) {
        expect(description, widgetType).toMatch(/^[\x20-\x7e]{1,250}$/);
        expect(description, widgetType).toMatch(/^[A-Z].*\.$/);
      }
    });

    it('do not repeat the name of their widget type', () => {
      const repeated = entries
        .filter(([widgetType, { description = '' }]) =>
          new RegExp(`\\b${widgetType}\\b`, 'i').test(description),
        )
        .map(([widgetType]) => widgetType);

      expect(repeated.sort()).toEqual(Object.keys(OWN_NAME).sort());
    });

    // An app can allow only some widget types, so a text about another type could name one that the
    // model must not use.
    it('and the texts of the events name no other widget type', () => {
      const named = entries.flatMap(([widgetType, { description = '', events = {} }]) =>
        [description, ...Object.values(events)].flatMap((text) =>
          Object.keys(catalog)
            .filter((other) => other !== widgetType && NORMAL_WORDS[other] === undefined)
            .filter((other) => new RegExp(`\\b${other}\\b`).test(text))
            .map((other) => `${widgetType}: ${other}`),
        ),
      );

      expect(named).toEqual([]);
    });

    it('name only props of their widget type and known keys', () => {
      const unknown = entries.flatMap(([widgetType, { description = '', events = {} }]) =>
        [description, ...Object.values(events)]
          .flatMap(namesIn)
          .filter((name) => OTHER_NAMES[name] === undefined)
          .filter((name) => !Object.hasOwn(catalog[widgetType]?.props ?? {}, name))
          .map((name) => `${widgetType}: ${name}`),
      );

      expect(unknown).toEqual([]);
    });

    it('show a value that the input accepts', () => {
      const values = entries.flatMap(([widgetType, { description = '' }]) => {
        const [, value] = VALUE.exec(description) ?? [];
        return value === undefined ? [] : [{ widgetType, value: JSON.parse(value) }];
      });

      const withNoValue = Object.keys(catalog).filter(
        (widgetType) =>
          catalog[widgetType]?.kind === 'input' &&
          !values.some((entry) => entry.widgetType === widgetType),
      );
      expect(withNoValue.sort()).toEqual([...NO_VALUE].sort());
      for (const { widgetType, value } of values) {
        const input: AppWidget = {
          kind: 'input',
          type: widgetType,
          path: 'value',
          defaultValue: value,
        };
        expect(issuesOf(input), widgetType).toEqual([]);
      }
    });

    it('show each date and each time in the ISO form that the input reads', () => {
      const temporal = entries.flatMap(([widgetType, { description = '' }]) => {
        const form = temporalForm(widgetType);
        const [, value = 'null'] = VALUE.exec(description) ?? [];
        return form === undefined ? [] : [{ widgetType, form, texts: textsIn(JSON.parse(value)) }];
      });

      expect(temporal.length).toBeGreaterThan(0);
      for (const { widgetType, form, texts } of temporal) {
        expect(texts.length, widgetType).toBeGreaterThan(0);
        expect(
          texts.filter((text) => !form.test(text)),
          widgetType,
        ).toEqual([]);
      }
    });

    it('show a `defaultOpen` that the accordion accepts', () => {
      const [, value = ''] =
        /`defaultOpen` is `([^`]+)`/.exec(widgetTexts['accordion']?.description ?? '') ?? [];
      const section = { uid: 'address', label: 'Address' };
      const props = { sections: [section], defaultOpen: JSON.parse(value) };
      const child: AppWidget = { kind: 'input', type: 'textinput', uid: 'address', path: 'street' };

      expect(props.defaultOpen).toEqual({ address: true });
      expect(
        issuesOf({ kind: 'layout', type: 'accordion', uid: 'parts', props, children: [child] }),
      ).toEqual([]);
    });

    it.each([
      { widgetType: 'fileUpload', prop: 'accept' },
      { widgetType: 'tags', prop: 'separators' },
    ])('show a list that the prop `$prop` accepts', ({ widgetType, prop }) => {
      const { description = '' } = widgetTexts[widgetType] ?? {};
      const [, list = ''] = new RegExp(`\`${prop}\` is \`([^\`]+)\``).exec(description) ?? [];
      const props = { [prop]: JSON.parse(list) };

      expect(props[prop].length).toBeGreaterThan(0);
      expect(issuesOf({ kind: 'input', type: widgetType, path: 'value', props })).toEqual([]);
    });

    // The page is wrong, and the checker gives no issue, so only the text can prevent the mistake.
    it.each<{ mistake: string; widget: AppWidget; sentence: string }>([
      {
        mistake: 'a column with a path as its key',
        widget: {
          kind: 'display',
          type: 'table',
          uid: 'orders',
          props: {
            caption: 'Orders',
            columns: [{ key: 'customer.name', label: 'Customer' }],
            rows: [{ customer: 'Ada' }],
          },
        },
        sentence: 'not a path such as `customer.name`',
      },
      {
        mistake: 'a message for no rows that also shows while they load',
        widget: {
          kind: 'display',
          type: 'table',
          uid: 'orders',
          props: {
            caption: 'Orders',
            columns: [{ key: 'customer', label: 'Customer' }],
            rows: '{{ $sources.orders.data }}',
            emptyMessage: 'No orders.',
          },
        },
        sentence: '`emptyMessage` also shows while the rows load.',
      },
      {
        mistake: 'a value that no option has',
        widget: {
          kind: 'input',
          type: 'select',
          path: 'status',
          defaultValue: 'canceled',
          props: { options: [{ label: 'Open', value: 'open' }] },
        },
        sentence: 'a value that is not in it stops the submit.',
      },
      {
        mistake: 'a saved value that comes after the items',
        widget: {
          kind: 'input',
          type: 'dropdown',
          path: 'customerId',
          props: { items: '{{ $sources.customers.data ?? [] }}', valueField: 'id' },
        },
        sentence: 'A value that comes later than `items` shows with no label.',
      },
      {
        mistake: 'a search that leaves out the items of the selected values',
        widget: {
          kind: 'input',
          type: 'multiDropdown',
          path: 'customers',
          props: { items: '{{ $sources.found.data ?? [] }}' },
          on: { filter: 'handlers.search' },
        },
        sentence: 'and the items of the selected values, or these show with no label.',
      },
      {
        mistake: 'a code of 4 digits with 6 boxes',
        widget: {
          kind: 'input',
          type: 'otp',
          path: 'pin',
          props: { groups: [2, 2] },
          validator: { type: 'string', pattern: '^[0-9]{4}$' },
        },
        sentence: '`exactLength` in `validator` is the number of boxes. Without it, there are 6',
      },
      {
        mistake: 'a first day with a time',
        widget: {
          kind: 'input',
          type: 'dateTimePicker',
          path: 'start',
          props: { minDate: '2027-03-01T09:30:00' },
        },
        sentence: '`minDate` is a day, such as `"2027-03-01"`, and `minTime` holds for each day.',
      },
      {
        mistake: 'an icon with the name of another font',
        widget: {
          kind: 'action',
          type: 'button',
          uid: 'remove',
          label: 'Remove',
          props: { icon: 'fa-solid fa-trash' },
        },
        sentence: '`icon` is a name of Material Icons, such as `delete`.',
      },
      {
        mistake: 'a save at each character',
        widget: {
          kind: 'input',
          type: 'textarea',
          path: 'note',
          on: { change: 'handlers.saveNote' },
        },
        sentence: '`change` comes at each character.',
      },
    ])('name a mistake that no check finds: $mistake', ({ widget, sentence }) => {
      const { description, events = {} } = widgetTexts[widget.type] ?? {};
      expect([description, ...Object.values(events)].join('\n')).toContain(sentence);
      expect(issuesOf(widget)).toEqual([]);
    });

    // A model takes a missing sentence in one of these texts as a difference between the types.
    it.each([
      {
        fact: '`change` comes at each',
        types: ['currency', 'markdown', 'number', 'otp', 'password', 'textarea', 'textinput'],
      },
      {
        fact: '`minuteStep` is 30 by default',
        types: Object.keys(catalog).filter(
          (type) =>
            Object.hasOwn(catalog[type]?.props ?? {}, 'minuteStep') && !type.endsWith('Input'),
        ),
      },
      {
        fact: '`minDate` is a day',
        types: Object.keys(catalog).filter(
          (type) => /dateTime/i.test(type) && Object.hasOwn(catalog[type]?.props ?? {}, 'minDate'),
        ),
      },
    ])('say "$fact" for each type that has it', ({ fact, types }) => {
      const typesWithFact = entries
        .filter(([, { description = '' }]) => description.includes(fact))
        .map(([widgetType]) => widgetType);

      expect(types.length).toBeGreaterThan(1);
      expect(typesWithFact.sort()).toEqual(types.sort());
    });

    // The text about one page body has the descriptions too, and there a widget names no handler.
    it('name no handler', () => {
      const withHandler = entries.filter(([, { description = '' }]) =>
        /handler/i.test(description),
      );

      expect(withHandler.map(([widgetType]) => widgetType)).toEqual([]);
    });

    it('show an object of a choice that the prop accepts', () => {
      const choices = entries.flatMap(([widgetType, { description = '' }]) => {
        const [, prop, choice] = /An object in `(\w+)` is `([^`]+)`/.exec(description) ?? [];
        return prop === undefined ? [] : [{ widgetType, prop, choice: JSON.parse(choice ?? '') }];
      });
      const withChoices = Object.keys(catalog).filter(
        (widgetType) => catalog[widgetType]?.props?.['labelField'] !== undefined,
      );

      expect(choices.map(({ widgetType }) => widgetType).sort()).toEqual(withChoices.sort());
      for (const { widgetType, prop, choice } of choices) {
        expect(Object.keys(choice)).toEqual(['label', 'value']);
        const props = { [prop]: [choice] };
        expect(issuesOf({ kind: 'input', type: widgetType, path: 'value', props })).toEqual([]);
      }
    });
  });

  describe('the texts of the events', () => {
    it('are there for each event with a detail, and for no other event', () => {
      const texts = entries.flatMap(([widgetType, { events = {} }]) =>
        Object.keys(events).map((event) => `${widgetType}.${event}`),
      );
      const expected = EVENTS_WITH_DETAIL.map(({ widgetType, event }) => `${widgetType}.${event}`);

      expect(texts.sort()).toEqual(expected.sort());
    });

    it('are for events that the widget type sends', () => {
      for (const [widgetType, { events = {} }] of entries) {
        expect(catalog[widgetType]?.events, widgetType).toEqual(
          expect.arrayContaining(Object.keys(events)),
        );
      }
    });

    it('are one line of at most 300 characters that names each key of the detail', () => {
      for (const { widgetType, event, keys } of EVENTS_WITH_DETAIL) {
        const text = widgetTexts[widgetType]?.events?.[event] ?? '';
        expect(text, widgetType).toMatch(/^[\x20-\x7e]{1,300}$/);
        const names = [...text.matchAll(/\$event\.detail\.(\w+)/g)].map(([, name]) => name);
        expect([...new Set(names)], widgetType).toEqual(keys);
        expect(text, widgetType).toContain('`$event.detail');
      }
    });
  });

  describe('the examples', () => {
    const examples = entries.flatMap(([widgetType, { example }]) =>
      example === undefined ? [] : [{ widgetType, example }],
    );

    it.each(examples)('of "$widgetType" is a widget of this type with no issue', (entry) => {
      expect(entry.example.type).toBe(entry.widgetType);
      expect(issuesOf(entry.example)).toEqual([]);
    });
  });
});
