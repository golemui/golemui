import type { ValidatorFn } from '@golemui/core';
import type { AppCatalog } from '../../catalog/app-catalog.js';

const TEXT = { type: 'string' } as const;

/** A widget set with each kind of value that an input can have. */
export const CATALOG: AppCatalog = {
  textinput: { kind: 'input', events: ['load', 'change', 'blur'], props: { autocomplete: TEXT } },
  numberinput: { kind: 'input', events: ['change'], props: {} },
  checkbox: { kind: 'input', events: ['change'], props: {} },
  dropdown: { kind: 'input', events: ['change', 'filter'], props: { items: { type: 'array' } } },
  datePicker: { kind: 'input', events: ['change'], props: {} },
  dateTimePicker: { kind: 'input', events: ['change'], props: {}, dateTime: 'value' },
  rangePicker: { kind: 'input', events: ['change'], props: {}, dateTime: 'range' },
  rangesPicker: { kind: 'input', events: ['change'], props: {}, dateTime: 'ranges' },
  file: { kind: 'input', events: ['change'], props: {} },
  tags: { kind: 'input', events: ['change'], props: {} },
  timeRange: { kind: 'input', events: ['change'], props: {} },
  repeater: {
    kind: 'input',
    events: ['change'],
    props: { template: { type: 'object' } },
    required: ['template'],
  },
  button: { kind: 'action', events: ['load', 'click'], props: { variant: TEXT } },
  text: { kind: 'display', events: ['click'], props: { value: {}, note: TEXT } },
  alert: {
    kind: 'display',
    events: [],
    props: { text: TEXT, hint: TEXT },
    required: ['text'],
  },
  table: {
    kind: 'display',
    events: ['click'],
    props: {
      rows: { type: ['array', 'null'] },
      caption: TEXT,
      columns: { type: 'array' },
      total: { type: ['array', 'string'] },
    },
  },
  stack: { kind: 'layout', events: [], props: {} },
  card: { kind: 'layout', events: ['click'], props: {} },
  tabs: { kind: 'layout', events: ['change'], props: { labels: { type: 'array' } } },
};

/** A validator with the two rules `required` and `minLength`, so no spec needs another package. */
export const validator: ValidatorFn<{ required?: boolean; minLength?: number }> = (rules) => ({
  '~standard': {
    version: 1,
    vendor: 'spec',
    validate(value) {
      const text = typeof value === 'string' ? value : '';
      if (rules.required === true && (value === undefined || value === null || value === '')) {
        return { issues: [{ message: 'Required' }] };
      }
      return text !== '' && text.length < (rules.minLength ?? 0)
        ? { issues: [{ message: 'Too short' }] }
        : { value };
    },
  },
});
