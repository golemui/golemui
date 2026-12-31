import type { AppDocument } from '../../format/app-document.js';
import type { JsonObject } from '../../format/json-value.js';
import type { AppState, RouteState } from '../runtime-core.js';
import type { Surface } from '../surface/surface.js';
import type { KeptPaths } from './kept-texts.js';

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
   * value that the request saved. A value with no key stays an unsaved change, and the page keeps
   * its text for a later visit. Give the same object to `Surface.markSaved`.
   *
   * @param data - The data of the page that the run read. It has no key after a request of another
   * record.
   */
  requestSucceeded(surface: Surface, requestId: string, data: JsonObject): void;
  /** Lists the typed text that the app keeps of the pages that the user left. */
  keptTexts(): readonly KeptPaths[];
  /**
   * Chooses the page for a changed document. Call it in the change of the state that has the new
   * document.
   *
   * The open page stays when the new document has it. A page that is gone gives the page of the
   * address, or the one of `start`. A page with another source for its `draft` opens again.
   *
   * @param state - The state with the document of before.
   * @param changed - The new document, and the live values of now.
   * @param lostPages - The ids of the pages whose kept text no later visit can show.
   * @returns The new route, page and question. Each one that stays is the same object.
   */
  followDocument(
    state: AppState,
    changed: Pick<AppState, 'document' | 'app'>,
    lostPages: ReadonlySet<string>,
  ): Pick<AppState, 'route' | 'page' | 'leaveQuestion'>;
  /**
   * Says if another document opens a page: the open one is gone or needs a new form, or the address
   * of now has another page and the app does not show it yet.
   */
  opensOtherPage(state: AppState, document: AppDocument): boolean;
  /** Something changed in the app or in a form. The part looks if the page has unsaved changes. */
  formsChanged(): void;
};
