import type { JsonObject } from '../../format/json-value.js';
import type { RuntimeCore } from '../runtime-core.js';
import type { Surface } from '../surface/surface.js';

/** The most pages whose typed text the app keeps after the user left them. */
export const MOST_KEPT_PAGES = 100;

/** The typed text of the pages that the user left. */
export type KeptTexts = {
  /**
   * Keeps the typed text of a page that closes now. A page with no typed text is not kept.
   *
   * @param place - The page and what it shows, such as the customer 42.
   * @param surface - The page.
   */
  keep(place: string, surface: Surface): void;
  /**
   * Gives the text to the page that opens now, and forgets it.
   *
   * @param surfaceKey - The key of the new visit.
   */
  take(place: string, surfaceKey: string): JsonObject | undefined;
  /**
   * A save of a closed page succeeded. The text of the inputs that it did not send stays, and so
   * does the text that the user typed after the save.
   */
  saved(surface: Surface): void;
  /** Gives the key of the last visit that opened, when it started with the text of this one. */
  laterVisitOf(surface: Surface): string | undefined;
  isEmpty(): boolean;
  /** Lists each kept text with its page and with the paths of its values. */
  all(): readonly KeptPaths[];
  /** Forgets the text of these pages, because no later visit can show it. */
  forget(pageIds: ReadonlySet<string>): void;
};

/** Which values of a page have a kept text. */
export type KeptPaths = {
  readonly pageId: string;
  /** The key of the visit in which the user typed the text. */
  readonly surfaceKey: string;
  readonly paths: readonly string[];
};

type KeptText = {
  readonly text: JsonObject;
  /** The key of the visit, because the user can visit the page again before a save ends. */
  readonly surfaceKey: string;
  readonly pageId: string;
};

/**
 * Creates the memory for the typed text of the pages with `leave: 'keep'`.
 *
 * @param report - Gets a warning for each page whose text is dropped.
 * @returns The memory. It keeps the last 100 pages.
 */
export function createKeptTexts(report: RuntimeCore['report']): KeptTexts {
  const texts = new Map<string, KeptText>();
  /** The visit whose text the last page got, and the visit of this page. */
  let taken: { readonly from: string | undefined; readonly by: string } | undefined;

  return {
    keep(place, surface) {
      const text = surface.typedText();
      if (Object.keys(text).length === 0) {
        return;
      }
      // The visit took the older text of the page, so this entry is the last one of the map.
      texts.set(place, { text, surfaceKey: surface.key, pageId: surface.id });
      const [[oldest, { pageId }]] = texts;
      if (texts.size > MOST_KEPT_PAGES) {
        texts.delete(oldest);
        report({
          code: 'KEPT_DATA_DROPPED',
          severity: 'warning',
          message:
            `The typed text of the page "${pageId}" is gone. The app keeps the text of the last ` +
            `${MOST_KEPT_PAGES} pages that the user left.`,
          page: `pages.${pageId}`,
        });
      }
    },
    take(place, surfaceKey) {
      const entry = texts.get(place);
      taken = { from: entry?.surfaceKey, by: surfaceKey };
      texts.delete(place);
      return entry?.text;
    },
    saved(surface) {
      for (const [place, entry] of texts) {
        if (entry.surfaceKey !== surface.key) {
          continue;
        }
        const text = surface.typedText();
        if (Object.keys(text).length === 0) {
          texts.delete(place);
        } else {
          texts.set(place, { ...entry, text });
        }
      }
    },
    laterVisitOf: ({ key }) => (taken?.from === key ? taken.by : undefined),
    isEmpty: () => texts.size === 0,
    all: () =>
      [...texts.values()].map(({ pageId, surfaceKey, text }) => ({
        pageId,
        surfaceKey,
        paths: Object.keys(text),
      })),
    forget(pageIds) {
      for (const [place, { pageId }] of texts) {
        if (pageIds.has(pageId)) {
          texts.delete(place);
        }
      }
    },
  };
}
