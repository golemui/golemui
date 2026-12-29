import type { AppDocument, AppDraftLeave, AppPage } from '../../format/app-document.js';
import type { JsonObject, JsonValue } from '../../format/json-value.js';
import { isPromise } from '../is-promise.js';
import type { AppState, RouteState, RuntimeCore } from '../runtime-core.js';
import { withSortedKeys } from '../sources/source-key.js';
import { idOfReference } from '../state/app-scope.js';
import type { Surface } from '../surface/surface.js';
import { createKeptTexts } from './kept-texts.js';
import { createLeaveQuestion } from './leave-question.js';
import { createLinkAddresses } from './link-addresses.js';
import {
  addressOfPage,
  createPageAddresses,
  isSamePage,
  isSameRoute,
  needsNewForm,
  stepFailure,
  type Target,
} from './page-addresses.js';
import { createMemoryRouter } from './routers.js';
import type { Routes } from './routes.js';

const NOTHING = () => undefined;

/** Calls each function, also after one that throws. The common code reports the first cause. */
function callAll(functions: readonly (() => void)[]): void {
  const causes: unknown[] = [];
  for (const call of functions) {
    try {
      call();
    } catch (cause) {
      causes.push(cause);
    }
  }
  if (causes.length > 0) {
    throw causes[0];
  }
}

/** The part of the state that decides which record a page shows. */
type DocumentAndValues = Pick<AppState, 'document' | 'app'>;

/** A navigation of the app that the router did not end yet. */
type OpenNavigation = {
  readonly route: RouteState;
  /** The result of the step. */
  readonly result: Promise<boolean>;
  /** The user was asked and leaves the page. */
  readonly isAgreed: boolean;
  /** Ends the wait for the router. The result is `false` then. */
  cancel(): void;
};

/**
 * Creates the part that follows the address and asks about unsaved changes.
 *
 * @param core - What the part gets from the runtime.
 * @returns The part.
 */
export function createRoutes(core: RuntimeCore): Routes {
  const router = core.options.router ?? createMemoryRouter();
  const addresses = createPageAddresses();
  const links = createLinkAddresses(core, router, addresses);
  const question = createLeaveQuestion(core);
  const kept = createKeptTexts(core.report);
  /** The functions that end the listeners on the router. */
  let ends: (() => void)[] = [];
  /** Ends the check of the closed tab. The search for unsaved changes adds and ends the check. */
  let endUnloadCheck: (() => void) | undefined;
  /** The page and the data of its source at the last search for unsaved changes. */
  let searched: { readonly key: string; readonly data: unknown } | undefined;
  /** The address that gave the last issue, because `start()` reads the first address again. */
  let reportedAddress: string | undefined;
  /** The last address that the router gave. */
  let knownAddress = '';
  /**
   * The address of a visit that opens another page since a batch: its page has another path, or
   * another page or `start` takes the address. The visit stays there, with its route.
   */
  let oldAddress:
    | { readonly address: string; readonly key: string; readonly route: RouteState }
    | undefined;
  let hasStarted = false;
  let isPushing = false;
  let openNavigation: OpenNavigation | undefined;
  /** How often the router told the app about its address. */
  let routerCalls = 0;

  /** Gives no address for a router that throws. The host gets an issue, and the page stays. */
  function locationNow(): string | undefined {
    let address: unknown;
    core.callHost(() => {
      address = router.location();
    });
    if (typeof address !== 'string') {
      return undefined;
    }
    knownAddress = address;
    return address;
  }

  /** The router tells its address only between `start()` and `stop()`. */
  const addressNow = () => (core.isStarted() ? locationNow() : undefined) ?? knownAddress;

  /** The open page. A change of the document can have removed it. */
  function pageNow(): AppPage | undefined {
    const { document, page } = core.getState();
    return document.pages[page.id];
  }

  /** What the open page does with unsaved changes. A page with no draft forgets them. */
  function leaveNow(): AppDraftLeave {
    const draft = pageNow()?.draft;
    return draft === undefined ? 'discard' : (draft.leave ?? 'confirm');
  }

  function hasUnsavedChanges(): boolean {
    return core.surface(core.getState().page.key)?.hasUnsavedChanges() === true;
  }

  /**
   * Gives the args of the source that fills the draft of a page. They name the record that the
   * page shows. They can also come from the query of the address or from `$app`.
   */
  function recordOf(route: RouteState, { document, app }: DocumentAndValues): string | undefined {
    const { pages, sources = {} } = document;
    const draft = pages[route.page]?.draft;
    const args = draft === undefined ? undefined : sources[idOfReference(draft.from)]?.args;
    try {
      const computed = core.evaluate(args ?? {}, { $route: route, $app: app }) as JsonValue;
      return JSON.stringify(withSortedKeys(computed));
    } catch {
      // The source reports args that nobody can compute.
      return undefined;
    }
  }

  /**
   * Compares two routes. Another query keeps the form, except when the draft gets another record
   * with it: a form with the typed text of one record never shows another one.
   */
  function isSameForm(first: RouteState, second: RouteState, state = core.getState()): boolean {
    return (
      isSameRoute(first, second) ||
      (isSamePage(first, second) && recordOf(first, state) === recordOf(second, state))
    );
  }

  /** Names the page and its record for the kept texts. */
  function placeOf(route: RouteState, state: DocumentAndValues): string {
    return JSON.stringify([route.page, route.params, recordOf(route, state)]);
  }

  function find(address: string, document = core.getState().document): RouteState {
    const { route, fault } = addresses.find(document, address);
    if (fault !== 'notDecodable') {
      reportedAddress = undefined;
    } else if (address !== reportedAddress) {
      reportedAddress = address;
      core.report({
        code: 'INVALID_ADDRESS',
        severity: 'warning',
        message:
          `The address of the router has a "%" that cannot be decoded, so the app shows the page ` +
          `"${route.page}".`,
      });
    }
    return route;
  }

  /** Shows a route. The user agreed already, or nobody can ask, because the address is new. */
  function show(route: RouteState): void {
    if (!isSameForm(route, core.getState().route)) {
      core.parts.dialogs.close();
    }
    core.update((state) => {
      if (isSameRoute(route, state.route)) {
        return state;
      }
      if (isSameForm(route, state.route, state)) {
        return { ...state, route };
      }
      const surface = core.surface(state.page.key);
      if (surface !== undefined && leaveNow() === 'keep') {
        kept.keep(placeOf(state.route, state), surface);
      }
      question.drop();
      const page = { key: core.newSurfaceKey(route.page), id: route.page };
      const typedText = kept.take(placeOf(route, state), page.key);
      return {
        ...state,
        page: typedText === undefined ? page : { ...page, typedText },
        route,
        leaveQuestion: null,
      };
    });
  }

  /** Gives the route of the open visit when the address was the one of its page before a batch. */
  const routeOfOldAddress = (address: string): RouteState | undefined =>
    oldAddress?.address === address && oldAddress.key === core.getState().page.key
      ? oldAddress.route
      : undefined;

  /**
   * Says if the router shows the address of the open page. It can also be at another one already.
   */
  const isAddressOfVisit = (address: string, { document, page }: AppState) =>
    routeOfOldAddress(address) !== undefined ||
    addresses.find(document, address).route.page === page.id;

  /**
   * Shows the page of the address.
   *
   * @param isOfApp - `false` for a change that the app did not ask for, such as "back".
   */
  function follow(isOfApp: boolean): void {
    const address = locationNow();
    if (address === undefined) {
      return;
    }
    const route = routeOfOldAddress(address) ?? find(address);
    if (!isSameRoute(route, core.getState().route)) {
      if (isOfApp) {
        // A router can need time, and then a dialog that closes here is not closed by a person.
        core.noteChange();
      } else {
        core.parts.handlers.noteUserAction();
      }
    }
    show(route);
  }

  /** The router forgot the navigation that asked, so the answer of the user would do nothing. */
  function endQuestionOfRouter(): void {
    if (question.isForRouter()) {
      question.end(false);
    }
  }

  function followRouter(): void {
    const isOfApp = isPushing || openNavigation !== undefined;
    routerCalls += 1;
    openNavigation = undefined;
    follow(isOfApp);
    endQuestionOfRouter();
  }

  /**
   * Gives the address to the router and shows its page.
   *
   * @returns `false` when the router did not open an address. Then the page stays.
   */
  function push(
    { address, route }: Target,
    replace: boolean,
    isAgreed: boolean,
  ): boolean | Promise<boolean> {
    const before = locationNow();
    const callsBefore = routerCalls;
    const earlier = openNavigation;
    let isPushed = false;
    let end: unknown;
    isPushing = true;
    core.callHost(() => {
      end = router.push(address, { replace });
      isPushed = true;
      return end as void;
    });
    isPushing = false;
    if (!isPushed) {
      return false;
    }
    // Only the last navigation goes on, also for a router that ends the earlier one later.
    earlier?.cancel();
    if (isPromise(end)) {
      let cancel: () => void = NOTHING;
      const cancelled = new Promise<void>((resolve) => {
        cancel = resolve;
      });
      const result = isNavigationAtEnd(end, cancelled).then((isAtEnd) => {
        if (!isAtEnd) {
          return false;
        }
        if (locationNow() === address && routeOfOldAddress(address) !== undefined) {
          // The page has the address of the open visit since a batch.
          show(route);
          return true;
        }
        follow(true);
        return locationNow() !== before;
      });
      const navigation = { route, result, isAgreed, cancel };
      openNavigation = navigation;
      endQuestionOfRouter();
      void navigation.result.then(() => {
        if (openNavigation === navigation) {
          openNavigation = undefined;
        }
      });
      return navigation.result;
    }
    if (locationNow() === before && (routerCalls === callsBefore || address === before)) {
      // This router changes its address later, and it does not say when. Or the page has the
      // address of an open visit since a batch, and the user goes away from this visit.
      show(route);
      return true;
    }
    // The router can have opened another address.
    follow(true);
    return locationNow() !== before;
  }

  /** Waits for a router that needs time, for example to load the code of a page of the host. */
  async function isNavigationAtEnd(
    end: PromiseLike<unknown>,
    cancelled: Promise<void>,
  ): Promise<boolean> {
    // `callHost` reports the cause of a fault.
    const isAtEnd = await Promise.race([
      end.then(
        () => true,
        () => true,
      ),
      cancelled,
    ]);
    // After a call of the listener, `stop()` does not know this navigation any more.
    return isAtEnd === true && core.isStarted();
  }

  /** Says if the router has the address of a route. */
  function isAt(route: RouteState): boolean {
    const found = addresses.find(core.getState().document, locationNow() ?? '');
    return found.fault === undefined && isSameRoute(found.route, route);
  }

  /** Opens an address after the user agreed to lose the unsaved changes. */
  async function open(target: Target, replace = false): Promise<boolean> {
    const { route } = target;
    if (openNavigation !== undefined && isSameRoute(openNavigation.route, route)) {
      return openNavigation.result;
    }
    const { page, route: current } = core.getState();
    // The router can have another address, for example after a navigation that failed.
    if (openNavigation === undefined && isSameRoute(route, current) && isAt(route)) {
      return true;
    }
    const isAsked = !isSameForm(route, current) && leaveNow() === 'confirm' && hasUnsavedChanges();
    if (isAsked) {
      const mayLeave = await question.ask();
      const { document, page: pageThen } = core.getState();
      // A batch can remove the target while the user decides, or give it another address.
      const targetThen = addresses.find(document, target.address);
      if (
        !mayLeave ||
        !core.isStarted() ||
        pageThen.key !== page.key ||
        targetThen.fault !== undefined ||
        !isSameRoute(targetThen.route, route)
      ) {
        return false;
      }
    }
    return push(target, replace, isAsked);
  }

  /** The router asks before it changes the address, for example for the button "back". */
  function checkLeave(next: string): boolean | Promise<boolean> {
    // The router of a framework can still call the check of an app that ended.
    if (isPushing || !core.isStarted() || routeOfOldAddress(next) !== undefined) {
      return true;
    }
    const { document, route } = core.getState();
    const { route: nextRoute, fault } = addresses.find(document, next);
    // With no question before, the user can have typed since the router started.
    const isAgreed =
      openNavigation?.isAgreed === true && isSameRoute(nextRoute, openNavigation.route);
    // An address with no page can be a page of the host. The app is not on the screen there.
    const isSame = fault === undefined && isSameForm(nextRoute, route);
    if (isAgreed || isSame || leaveNow() !== 'confirm' || !hasUnsavedChanges()) {
      return true;
    }
    const answer = question.ask(true);
    // A listener of the question can call `dispose()`. An app that ended moves the browser nowhere.
    return core.disposed.aborted || answer;
  }

  /** `true` while a closed tab loses text. The text of a page with `keep` is only in the memory. */
  function hasTextToLose(): boolean {
    return !kept.isEmpty() || (leaveNow() !== 'discard' && hasUnsavedChanges());
  }

  /** The search reads the complete form, so it does not run at each key press. */
  function searchUnsavedChanges(): void {
    if (router.onBeforeUnload === undefined || !core.isStarted()) {
      return;
    }
    const canLoseText = hasTextToLose();
    if (!canLoseText) {
      const end = endUnloadCheck;
      endUnloadCheck = undefined;
      core.callHost(() => end?.());
    } else if (endUnloadCheck === undefined) {
      // Also when the router throws. A second try would throw again.
      endUnloadCheck = NOTHING;
      core.callHost(() => {
        endUnloadCheck = router.onBeforeUnload?.(hasTextToLose) ?? NOTHING;
      });
    }
  }

  /** A write is a save when it changed the record that the source of the draft loads. */
  function isSaveOf(surface: Surface, requestId: string): boolean {
    const { pages, sources = {} } = core.getState().document;
    const draft = surface.kind === 'page' ? pages[surface.id]?.draft : undefined;
    const source = draft === undefined ? undefined : sources[idOfReference(draft.from)];
    const request = core.options.requests.get(requestId);
    return (
      source !== undefined && request?.invalidates.includes(idOfReference(source.request)) === true
    );
  }

  /** The data of the source of the draft. A reload changes it, and a save can be the cause. */
  function draftData(): unknown {
    const draft = pageNow()?.draft;
    const { sources } = core.getState();
    return draft === undefined ? undefined : sources[idOfReference(draft.from)]?.data;
  }

  /** Finds the address of a step. The address has to lead to the page that the step names. */
  function targetOf(pageId: string, params?: JsonObject, query?: JsonObject): Target {
    const { document } = core.getState();
    if (!Object.hasOwn(document.pages, pageId)) {
      throw stepFailure(`The app has no page "${pageId}".`);
    }
    const address = addressOfPage(pageId, document.pages[pageId], params, query);
    const { route } = addresses.find(document, address);
    if (route.page !== pageId) {
      throw stepFailure(
        `The params of the page "${pageId}" make the address of the page "${route.page}".`,
      );
    }
    return { address, route };
  }

  return {
    first(document) {
      knownAddress = router.location();
      return find(knownAddress, document);
    },
    start() {
      hasStarted = true;
      // The router can call back at once, and the address can be another one since the creation.
      core.callHost(() => {
        ends.push(router.subscribe(followRouter));
      });
      core.callHost(() => {
        if (router.onBeforeLeave !== undefined) {
          ends.push(router.onBeforeLeave(checkLeave));
        }
      });
      follow(true);
    },
    stop() {
      question.end(false);
      openNavigation?.cancel();
      openNavigation = undefined;
      const open = [...ends, endUnloadCheck ?? NOTHING];
      ends = [];
      endUnloadCheck = undefined;
      searched = undefined;
      callAll(open);
    },
    async navigate(pageId, { params, query, replace }) {
      if (!core.isStarted()) {
        return false;
      }
      return open(targetOf(pageId, params, query), replace);
    },
    openAddress(address) {
      const target = core.isStarted() ? links.targetOf(address) : undefined;
      if (target === undefined) {
        return false;
      }
      // No run of a handler counts this work for `idle()`.
      const endWork = core.busy(() => core.getState().leaveQuestion !== null);
      void open(target).finally(endWork);
      return true;
    },
    hrefOf: links.hrefOf,
    answerLeave: (answer) => question.end(answer === 'leave'),
    requestSucceeded(surface, requestId, data) {
      if (isSaveOf(surface, requestId)) {
        surface.markSaved(data);
        kept.saved(surface);
        // The user can be on the page again before the save ends.
        const laterVisit = kept.laterVisitOf(surface);
        if (laterVisit !== undefined && draftData() !== undefined) {
          core.surface(laterVisit)?.markSaved(data);
        }
        searchUnsavedChanges();
      }
    },
    keptTexts: kept.all,
    followDocument(state, { document, app }, lostPages) {
      const { page, route, leaveQuestion } = state;
      const isGone = !Object.hasOwn(document.pages, page.id);
      const isSamePath =
        !isGone && document.pages[page.id].path === state.document.pages[page.id].path;
      const address = addressNow();
      const isAtItsAddress = isAddressOfVisit(address, state);
      const found = addresses.find(document, address).route;
      const isStillThere = found.page === page.id;
      // The params can have other names now.
      const hasOtherParams = isStillThere && !isSamePath && !isSameRoute(found, route);
      const nextRoute = isGone ? find(address, document) : hasOtherParams ? found : route;
      const isSameVisit = !needsNewForm(state.document, document, page.id);
      const key = isSameVisit ? page.key : core.newSurfaceKey(nextRoute.page);
      // At the end, so that an error before it leaves the text and the question.
      kept.forget(lostPages);
      // Before the first start nobody typed, so the app opens as with this document from the start.
      if (!isGone && isAtItsAddress && hasStarted) {
        // A later batch can give the page its address again, with other names of the params.
        oldAddress = isStillThere ? undefined : { address, key, route: nextRoute };
      }
      if (isSameVisit) {
        return { route: nextRoute, page, leaveQuestion };
      }
      question.drop();
      const typedText = kept.take(placeOf(nextRoute, { document, app }), key);
      const nextPage = { key, id: nextRoute.page };
      return {
        route: nextRoute,
        page: typedText === undefined ? nextPage : { ...nextPage, typedText },
        leaveQuestion: null,
      };
    },
    opensOtherPage(state, document) {
      if (needsNewForm(state.document, document, state.page.id)) {
        return true;
      }
      const address = addressNow();
      const pageIn = (each: AppDocument) => addresses.find(each, address).route.page;
      // Before the first start, no visit stays at an address that opens another page.
      const staysHere = hasStarted && isAddressOfVisit(address, state);
      return !staysHere && pageIn(state.document) !== pageIn(document);
    },
    formsChanged() {
      links.reportFault();
      const { page, dialog } = core.getState();
      const data = draftData();
      const isNew = searched?.key !== page.key || searched.data !== data;
      // The text of a dialog has no question, so the page behind it stays as it was.
      if (isNew || (endUnloadCheck === undefined && dialog === null)) {
        searched = { key: page.key, data };
        searchUnsavedChanges();
      }
    },
  };
}
