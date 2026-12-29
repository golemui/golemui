import type { I18nTranslator } from '@golemui/core';

/** The fixed texts of the component that shows an app, in the language of the runtime. */
export type AppTexts = {
  /** Stands in the place of a page or dialog that has an error. */
  pageError: string;
  /** Stands in the place of a page or dialog whose first data makes too many widgets. */
  tooManyRows: string;
  /** Stands in the place of one widget that has an error. */
  widgetError: string;
  /** The button that closes a dialog that has an error. */
  close: string;
  /** The title of the question about unsaved changes. */
  leaveTitle: string;
  /** The text of the question about unsaved changes. */
  leaveText: string;
  /** The button that closes the question and keeps the page. */
  stay: string;
  /** The button that leaves the page. */
  leave: string;
  /** For a screen reader, after an agent changed the page. An empty text turns it off. */
  pageChanged: string;
};

// The keys are public: a host translates them. A change of a key is a breaking change.
const TEXTS: {
  readonly [Name in keyof AppTexts]: { readonly key: string; readonly english: string };
} = {
  pageError: { key: 'golemui.app.pageError', english: 'This page cannot be shown.' },
  tooManyRows: {
    key: 'golemui.app.tooManyRows',
    english: 'The data has too many rows for this page.',
  },
  widgetError: { key: 'golemui.app.widgetError', english: 'This part cannot be shown.' },
  close: { key: 'golemui.app.close', english: 'Close' },
  leaveTitle: { key: 'golemui.app.leaveTitle', english: 'Leave this page?' },
  leaveText: {
    key: 'golemui.app.leaveText',
    english: 'Your changes on this page are not saved.',
  },
  stay: { key: 'golemui.app.stay', english: 'Stay' },
  leave: { key: 'golemui.app.leave', english: 'Leave' },
  pageChanged: { key: 'golemui.app.pageChanged', english: 'The page has changed.' },
};

/**
 * Gives the fixed texts of the component. A key with no translation gives the English text, and so
 * does an empty translation, because an empty error box or button helps nobody. Only `pageChanged`
 * can be empty.
 *
 * @param localization - The translator of the runtime. With none, each text is the English one.
 * @returns A new object with a text for each name.
 */
export function appTexts(localization: I18nTranslator | undefined): AppTexts {
  const textOf = (name: keyof AppTexts): string => {
    const { key, english } = TEXTS[name];
    return translationOf(localization, key, english) || english;
  };
  return {
    pageError: textOf('pageError'),
    tooManyRows: textOf('tooManyRows'),
    widgetError: textOf('widgetError'),
    close: textOf('close'),
    leaveTitle: textOf('leaveTitle'),
    leaveText: textOf('leaveText'),
    stay: textOf('stay'),
    leave: textOf('leave'),
    pageChanged: translationOf(localization, TEXTS.pageChanged.key, TEXTS.pageChanged.english),
  };
}

/** A text with only spaces counts as empty. */
function translationOf(
  localization: I18nTranslator | undefined,
  key: string,
  english: string,
): string {
  if (localization === undefined) {
    return english;
  }
  let translation: unknown;
  try {
    translation = localization.translate(key, undefined, english);
  } catch {
    // The page must show without the translator. Each widget with a translated text has the error.
    return english;
  }
  // A translator can give the key back for a key that it does not know, as `identityTranslator`
  // does for each key.
  if (typeof translation !== 'string' || translation === key) {
    return english;
  }
  return translation.trim() === '' ? '' : translation;
}
