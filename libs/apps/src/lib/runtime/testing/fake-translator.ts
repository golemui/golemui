import type { I18nTranslator } from '@golemui/core';

/**
 * Makes a translator whose texts have the language in them, such as `name in es`.
 *
 * @param first - The first language.
 * @returns The translator, a function that changes the language, and the number of the listeners.
 */
export function fakeTranslator(first: string): {
  translator: I18nTranslator;
  setLanguage(lang: string): void;
  listenerCount(): number;
} {
  const listeners = new Set<(lang: string) => void>();
  let current = first;
  return {
    translator: {
      get lang() {
        return current;
      },
      translate: (key) => `${key} in ${current}`,
      subscribe(listener) {
        listeners.add(listener);
        return () => {
          listeners.delete(listener);
        };
      },
    },
    setLanguage(lang) {
      current = lang;
      listeners.forEach((listener) => listener(lang));
    },
    listenerCount: () => listeners.size,
  };
}
