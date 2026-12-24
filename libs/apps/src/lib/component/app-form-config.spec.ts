import { identityTranslator } from '@golemui/core';
import type { WidgetSetDefinition } from '@golemui/core/internals';
import { describe, expect, it } from 'vitest';
import { type AppFormProps, createAppFormConfig } from './app-form-config';

const loader = () => Promise.resolve({});
const otherLoader = () => Promise.resolve({});

const widgetSet: WidgetSetDefinition = {
  widgetLoaders: { grid: loader, badge: loader },
  validators: () => () => {
    throw new Error('No spec here validates.');
  },
  dependencies: { markdown: 'of the widget set', charts: 'of the widget set' },
};

/** The props that are maps, with two different values for an entry of each one. */
const MAPS: { prop: keyof AppFormProps; value: unknown; otherValue: unknown }[] = [
  { prop: 'customWidgetLoaders', value: loader, otherValue: otherLoader },
  { prop: 'itemRenderers', value: () => 'one', otherValue: () => 'other' },
  { prop: 'dependencies', value: { parse: 'one' }, otherValue: { parse: 'one' } },
];

/** A map with one entry whose key a map literal cannot have, such as `__proto__`. */
const mapWithKey = (key: string, value: unknown): object =>
  Object.defineProperty({}, key, { value, enumerable: true, configurable: true, writable: true });

describe('the config of createAppFormConfig', () => {
  it('has the loaders of the widget set and of the host, and the ones of the host win', () => {
    const configOf = createAppFormConfig(widgetSet);

    const { initConfig } = configOf(
      { customWidgetLoaders: { badge: otherLoader, 'acme-map': otherLoader } },
      undefined,
    );

    expect(Object.keys(initConfig.widgetLoaders).sort()).toEqual(['acme-map', 'badge', 'grid']);
    expect(initConfig.widgetLoaders['grid']).toBe(loader);
    expect(initConfig.widgetLoaders['badge']).toBe(otherLoader);
    expect(initConfig.widgetLoaders['acme-map']).toBe(otherLoader);
  });

  it('has the item renderers, the dependencies and the translator', () => {
    const configOf = createAppFormConfig(widgetSet);
    const renderer = () => 'item';
    const localization = identityTranslator('es');

    const { initConfig } = configOf(
      { itemRenderers: { person: renderer }, dependencies: { markdown: 'of the host' } },
      localization,
    );

    expect(initConfig.itemRenderers).toEqual({ person: renderer });
    expect(initConfig.dependencies).toEqual({
      markdown: 'of the host',
      charts: 'of the widget set',
    });
    expect(initConfig.localization).toBe(localization);
  });
});

describe('the result of createAppFormConfig for equal props', () => {
  it('is the same object for no props and for empty maps', () => {
    const configOf = createAppFormConfig(widgetSet);
    const bundle = configOf({}, undefined);

    expect(configOf({}, undefined)).toBe(bundle);
    expect(
      configOf(
        { customWidgetLoaders: undefined, itemRenderers: undefined, dependencies: undefined },
        undefined,
      ),
    ).toBe(bundle);
    expect(
      configOf({ customWidgetLoaders: {}, itemRenderers: {}, dependencies: {} }, undefined),
    ).toBe(bundle);
  });

  it.each(MAPS)('is the same object for a new map $prop with equal entries', ({ prop, value }) => {
    const configOf = createAppFormConfig(widgetSet);
    const localization = identityTranslator('es');
    const bundle = configOf({ [prop]: { first: value, second: value } }, localization);

    expect(configOf({ [prop]: { first: value, second: value } }, localization)).toBe(bundle);
    expect(configOf({ [prop]: { second: value, first: value } }, localization)).toBe(bundle);
  });
});

describe('the result of createAppFormConfig for the props of an earlier call', () => {
  const propsWith = (markdown: string): AppFormProps => ({ dependencies: { markdown } });

  it('is the object of that call, because React can throw away the render between them', () => {
    const configOf = createAppFormConfig(widgetSet);
    const bundle = configOf(propsWith('shown'), undefined);

    configOf(propsWith('thrown away'), undefined);

    expect(configOf(propsWith('shown'), undefined)).toBe(bundle);
  });

  it('stays the same object while a render with other props starts again and again', () => {
    const configOf = createAppFormConfig(widgetSet);
    const bundle = configOf(propsWith('shown'), undefined);

    const isSame = [1, 2, 3, 4, 5, 6].map((attempt) => {
      configOf(propsWith(`thrown away ${attempt}`), undefined);
      return configOf(propsWith('shown'), undefined) === bundle;
    });

    expect(isSame).toEqual([true, true, true, true, true, true]);
  });

  it('is a new object after many other props, so the function does not keep each map', () => {
    const configOf = createAppFormConfig(widgetSet);
    const bundle = configOf(propsWith('first'), undefined);
    ['second', 'third', 'fourth', 'fifth'].forEach((markdown) =>
      configOf(propsWith(markdown), undefined),
    );

    expect(configOf(propsWith('first'), undefined)).not.toBe(bundle);
  });
});

describe('the result of createAppFormConfig for other props', () => {
  it.each(MAPS)('is another object for a change of $prop', ({ prop, value, otherValue }) => {
    const configOf = createAppFormConfig(widgetSet);
    const before: object = { first: value, second: value };
    const changedMaps: { [name: string]: object | undefined } = {
      'another value': { first: value, second: otherValue },
      'a key more': { first: value, second: value, third: value },
      'a key less': { first: value },
      'another key': { first: value, third: value },
      'no map': undefined,
    };

    const keptFor = Object.keys(changedMaps).filter((name) => {
      const bundle = configOf({ [prop]: before }, undefined);
      return configOf({ [prop]: changedMaps[name] }, undefined) === bundle;
    });

    expect(keptFor).toEqual([]);
  });

  it('is another object for another key when both values are undefined', () => {
    const configOf = createAppFormConfig(widgetSet);
    const bundle = configOf({ dependencies: { markdown: undefined } }, undefined);

    expect(configOf({ dependencies: { charts: undefined } }, undefined)).not.toBe(bundle);
  });

  it.each(MAPS)(
    'is another object when the host changed its map $prop in place',
    ({ prop, value, otherValue }) => {
      const configOf = createAppFormConfig(widgetSet);
      const map: { [key: string]: unknown } = { first: value };
      const bundle = configOf({ [prop]: map }, undefined);

      map['first'] = otherValue;
      const afterChange = configOf({ [prop]: map }, undefined);
      map['second'] = value;
      const afterNewKey = configOf({ [prop]: map }, undefined);

      expect(afterChange).not.toBe(bundle);
      expect(afterNewKey).not.toBe(afterChange);
    },
  );

  it('is another object for another translator', () => {
    const configOf = createAppFormConfig(widgetSet);
    const withNone = configOf({}, undefined);
    const withOne = configOf({}, identityTranslator('es'));
    const other = identityTranslator('es');
    const withOther = configOf({}, other);

    expect(withOne).not.toBe(withNone);
    expect(withOther).not.toBe(withOne);
    expect(withOther.initConfig.localization).toBe(other);
  });

  it.each(['constructor', 'toString', '__proto__'])(
    'compares the key "%s" as each other key',
    (key) => {
      const configOf = createAppFormConfig(widgetSet);
      const withoutKey = configOf({}, undefined);
      const first = configOf({ itemRenderers: mapWithKey(key, loader) as never }, undefined);
      const equal = configOf({ itemRenderers: mapWithKey(key, loader) as never }, undefined);
      const other = configOf({ itemRenderers: mapWithKey(key, otherLoader) as never }, undefined);

      expect(first).not.toBe(withoutKey);
      expect(equal).toBe(first);
      expect(other).not.toBe(first);
      expect(Object.entries(other.initConfig.itemRenderers ?? {})).toEqual([[key, otherLoader]]);
    },
  );
});

describe('two results of createAppFormConfig', () => {
  it('share no config, and one does not make the other forget its config', () => {
    const configOfFirst = createAppFormConfig(widgetSet);
    const configOfSecond = createAppFormConfig(widgetSet);
    const first = configOfFirst({ dependencies: { markdown: 'first' } }, undefined);
    const second = configOfSecond({ dependencies: { markdown: 'second' } }, undefined);

    expect(configOfFirst({ dependencies: { markdown: 'first' } }, undefined)).toBe(first);
    expect(configOfSecond({ dependencies: { markdown: 'second' } }, undefined)).toBe(second);
    expect(configOfSecond({ dependencies: { markdown: 'first' } }, undefined)).not.toBe(first);
  });
});
