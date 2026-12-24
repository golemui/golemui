import type { AppDocument } from '../../format/app-document.js';
import type { JsonObject } from '../../format/json-value.js';
import type { RouteState } from '../runtime-core.js';
import type { Surface } from '../surface/surface.js';

/** The part that chooses the page for an address and asks about unsaved changes. */
export type Routes = {
  /**
   * Gives the page of the first address, before the app has a state. It asks nothing and opens no
   * other address.
   */
  first(document: AppDocument): RouteState;
  /** Follows the router from now on, and reads the address again. */
  start(): void;
  /** Ends each listener on the router. An open question gets the answer `stay`. */
  stop(): void;
  /**
   * The step `navigate`.
   *
   * @param pageId - The id with no prefix.
   * @returns `false` when the user stays on the page. It rejects with a `StepFailure` for a wrong
   * param.
   */
  navigate(
    pageId: string,
    options: { params?: JsonObject; query?: JsonObject; replace?: boolean },
  ): Promise<boolean>;
  /**
   * Opens the page of a link that the user clicked.
   *
   * @param address - The attribute `href`: the text of the document, or the text of `hrefOf`.
   * @returns `false` when no page of the app has the address.
   */
  openAddress(address: string): boolean;
  /**
   * Gives the text for the attribute `href` of a link.
   *
   * @param address - The computed address of the link.
   * @returns The address of the browser for a page of the app. Each other address stays as it is.
   */
  hrefOf(address: string): string;
  /** The answer of the user to the question about unsaved changes. */
  answerLeave(answer: 'leave' | 'stay'): void;
  /**
   * A run of a page made a request, and the request succeeded. It is a save when it makes the
   * source of the `draft` of the page out of date. The data has a key only for each
   * value that the request sent. A value with no key stays an unsaved change, and the page keeps
   * its text for a later visit. Give the same object to `Surface.markSaved`.
   *
   * @param data - The data of the page that the run read.
   */
  requestSucceeded(surface: Surface, requestId: string, data: JsonObject): void;
  /** Something changed in the app or in a form. The part looks if the page has unsaved changes. */
  formsChanged(): void;
};
