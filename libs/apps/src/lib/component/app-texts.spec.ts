import { type I18nTranslator, identityTranslator } from '@golemui/core';
import { describe, expect, it } from 'vitest';
import { type AppTexts, appTexts } from './app-texts';

const ENGLISH: AppTexts = {
  pageError: 'This page cannot be shown.',
  tooManyRows: 'The data has too many rows for this page.',
  widgetError: 'This part cannot be shown.',
  close: 'Close',
  leaveTitle: 'Leave this page?',
  leaveText: 'Your changes on this page are not saved.',
  stay: 'Stay',
  leave: 'Leave',
  pageChanged: 'The page has changed.',
};

// A host has these keys in its translation files.
const KEYS: { [Name in keyof AppTexts]: string } = {
  pageError: 'golemui.app.pageError',
  tooManyRows: 'golemui.app.tooManyRows',
  widgetError: 'golemui.app.widgetError',
  close: 'golemui.app.close',
  leaveTitle: 'golemui.app.leaveTitle',
  leaveText: 'golemui.app.leaveText',
  stay: 'golemui.app.stay',
  leave: 'golemui.app.leave',
  pageChanged: 'golemui.app.pageChanged',
};

/** The same text for each name of `AppTexts`. */
const eachText = (text: string) =>
  Object.fromEntries(Object.keys(KEYS).map((name) => [name, text])) as AppTexts;

/** A translator of a host. It is a class, so `translate` works only as a method. */
class HostTranslator implements I18nTranslator {
  readonly lang = 'es';
  readonly calls: { key: string; defaultValue: string | undefined }[] = [];

  constructor(private readonly translationOf: (key: string) => unknown) {}

  translate(key: string, _params?: unknown, defaultValue?: string): string {
    this.calls.push({ key, defaultValue });
    return this.translationOf(key) as string;
  }

  subscribe(): () => void {
    return () => undefined;
  }
}

describe('appTexts', () => {
  it('gives the English texts with no translator', () => {
    expect(appTexts(undefined)).toStrictEqual(ENGLISH);
  });

  it('asks the translator for each public key, with the English text as the default', () => {
    const translator = new HostTranslator((key) => `translated ${key}`);

    appTexts(translator);

    const names = Object.keys(KEYS) as (keyof AppTexts)[];
    expect(translator.calls).toHaveLength(names.length);
    expect(translator.calls).toEqual(
      expect.arrayContaining(
        names.map((name) => ({ key: KEYS[name], defaultValue: ENGLISH[name] })),
      ),
    );
  });

  it('gives the translation of each text', () => {
    const translator = new HostTranslator((key) => `translated ${key}`);

    expect(appTexts(translator)).toStrictEqual(
      Object.fromEntries(Object.entries(KEYS).map(([name, key]) => [name, `translated ${key}`])),
    );
  });

  it('does not change the spaces of a translation', () => {
    const translator = new HostTranslator(() => ' Salir ');

    expect(appTexts(translator)).toStrictEqual(eachText(' Salir '));
  });

  it.each([
    { name: 'an empty translation', translation: '' },
    { name: 'a translation with only spaces', translation: ' \n\t ' },
  ])('gives an empty text only for `pageChanged` for $name', ({ translation }) => {
    const translator = new HostTranslator(() => translation);

    expect(appTexts(translator)).toStrictEqual({ ...ENGLISH, pageChanged: '' });
  });

  it('gives the English texts for a translator that gives each key back', () => {
    expect(appTexts(identityTranslator('es'))).toStrictEqual(ENGLISH);
  });

  it('gives the English texts for a translator that throws', () => {
    const translator = new HostTranslator(() => {
      throw new Error('The translations are not loaded.');
    });

    expect(appTexts(translator)).toStrictEqual(ENGLISH);
  });

  it('keeps the other translations when the translator throws for one key', () => {
    const translator = new HostTranslator((key) => {
      if (key === KEYS.stay) {
        throw new Error('The translation has a fault.');
      }
      return 'Texto';
    });

    expect(appTexts(translator)).toStrictEqual({ ...eachText('Texto'), stay: ENGLISH.stay });
  });

  it.each([
    { name: 'undefined', translation: undefined },
    { name: 'null', translation: null },
    { name: 'a number', translation: 0 },
    { name: 'an object', translation: { text: 'Salir' } },
  ])('gives the English texts for a translator that gives $name', ({ translation }) => {
    const translator = new HostTranslator(() => translation);

    expect(appTexts(translator)).toStrictEqual(ENGLISH);
  });
});
