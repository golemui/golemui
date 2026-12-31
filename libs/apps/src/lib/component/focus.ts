import type { AppRuntimeView, AppSurfaceView } from '../runtime/app-runtime-view.js';
import { dialogTitleId } from './dom-ids.js';
import { findDialog, focusedElementOf, focusPlaceOf, surfaceElementOf } from './root-elements.js';
import type { RootPart } from './root-part.js';

/** The code of a widget can come late. After this time the user expects no change of the focus. */
const MOST_WAIT = 5_000;
/** A page with no heading after this time gets the focus itself. */
const HEADING_WAIT = 1_000;
const HEADINGS = 'h1, h2, h3, h4, h5, h6';
/** When the user did not open another page, the page stays at its scroll position. */
const IN_PLACE: FocusOptions = { preventScroll: true };

/** The focus of a component. */
export type FocusPart = RootPart & {
  /**
   * Gives the focus to the heading of the page, because the element that had it is gone. It does
   * nothing while another element waits for the focus.
   */
  focusPage(): void;
  /**
   * Gives the focus back to the element that had it before a dialog opened. An element that cannot
   * have it now, for example because its page has an error, gets it when it can. When it leaves the
   * page in this time, the heading of the page gets the focus.
   */
  giveBack(element: HTMLElement): void;
};

/** An element that loses the focus because its page or dialog is drawn again or has an error. */
type KeptFocus = {
  readonly store: AppSurfaceView['store'];
  readonly element: HTMLElement;
  /** The same as `element`, or the element with the focus inside its shadow root. */
  readonly innermost: HTMLElement;
  /** The way to the element in the new page: the id of a parent, and the position below it. */
  readonly parentId: string | undefined;
  readonly path: readonly number[];
  readonly caret: Caret | undefined;
  readonly isOpener: boolean;
  /** The element of the page or dialog that the framework replaces. */
  replacedSurface: HTMLElement | undefined;
};

type Caret = {
  readonly start: number;
  readonly end: number;
  readonly direction: 'forward' | 'backward' | 'none';
};

/**
 * Keeps the focus at the right place when the page changes with no action of the user on the focus
 * itself. After a navigation, the heading of the new page gets the focus. An input keeps the focus
 * and its caret when its page is drawn again, and after an error of the page. The first control of
 * a new dialog gets the focus.
 *
 * The focus never comes into the component from another place of the web page, and it never moves
 * after the user moved it. The browser makes one exception: a modal dialog takes the focus when it
 * opens. Then the dialog itself has it and none of its inputs, so that the next keys of the user
 * write nothing into the app.
 *
 * @param root - The root element of the component.
 * @param view - The view of the runtime. The page that is open at this call moves no focus.
 * @returns The part.
 */
export function followFocus(root: HTMLElement, view: AppRuntimeView): FocusPart {
  const { ownerDocument } = root;
  let surfacesBefore = view.surfaces();
  let kept: KeptFocus | undefined;
  let endWait: (() => void) | undefined;
  /** Only during the wait for a heading. */
  let hasUserMovedFocus: (() => boolean) | undefined;
  /** A dialog that opens. The user can work outside the app at this moment. */
  let newDialog: { readonly surface: AppSurfaceView; isUserOutside: boolean } | undefined;
  let endDialogWait: (() => void) | undefined;
  /** The element of a page with no heading that got the focus. Its name is the title of the page. */
  let namedPage: HTMLElement | undefined;
  let isMovingFocus = false;

  function stopWait(): void {
    endWait?.();
    endWait = undefined;
    hasUserMovedFocus = undefined;
  }

  function stopDialogWait(): void {
    endDialogWait?.();
    endDialogWait = undefined;
    newDialog = undefined;
  }

  /** Forgets the element, because the user moved the focus or the element has it again. */
  function forget(): void {
    kept = undefined;
    stopWait();
  }

  /**
   * Calls the function at each change of the page.
   *
   * @param isBusy - Asked when the time is over. `true` starts the time again.
   * @returns The function that ends it.
   */
  function followChanges(
    onChange: () => void,
    onTimeOver: () => void,
    isBusy: () => boolean = () => false,
  ): () => void {
    const observer = new MutationObserver(onChange);
    observer.observe(root, {
      childList: true,
      subtree: true,
      characterData: true,
      attributes: true,
      attributeFilter: ['hidden', 'inert', 'disabled', 'open'],
    });
    let timer: ReturnType<typeof setTimeout> | undefined;
    const startTimer = () => {
      timer = setTimeout(() => (isBusy() ? startTimer() : onTimeOver()), MOST_WAIT);
    };
    startTimer();
    return () => {
      observer.disconnect();
      clearTimeout(timer);
    };
  }

  /**
   * Looks now and after the changes of the page. The widgets of one page draw one after the other,
   * so each look comes in the next task, when all of them are there.
   */
  function lookAfterDraws(
    look: () => void,
    onTimeOver: () => void,
    isBusy: () => boolean,
  ): () => void {
    let timer: ReturnType<typeof setTimeout> | undefined;
    const lookLater = () => {
      timer ??= setTimeout(() => {
        timer = undefined;
        look();
      });
    };
    lookLater();
    const endChanges = followChanges(lookLater, onTimeOver, isBusy);
    return () => {
      endChanges();
      clearTimeout(timer);
    };
  }

  /** @returns `false` when the element cannot have the focus now, for example in a hidden page. */
  function giveFocus(
    element: HTMLElement,
    options?: FocusOptions,
    innermost: HTMLElement = element,
  ): boolean {
    isMovingFocus = true;
    try {
      innermost.focus(options);
    } finally {
      isMovingFocus = false;
    }
    return focusedElementOf(root) === element;
  }

  /** Gives the focus to an element that is no control. The key Tab goes on from there. */
  function giveFocusToText(element: HTMLElement, options?: FocusOptions): boolean {
    if (!element.hasAttribute('tabindex')) {
      element.setAttribute('tabindex', '-1');
    }
    return giveFocus(element, options);
  }

  /** The framework draws a heading or a page again without the `tabindex` that it got here. */
  function giveFocusAgain(
    element: HTMLElement,
    surfaceElement: HTMLElement,
    lost: KeptFocus,
  ): boolean {
    if (element === surfaceElement) {
      return giveFocusToPage(element, IN_PLACE);
    }
    if (element.matches(HEADINGS)) {
      return giveFocusToText(element, IN_PLACE);
    }
    return giveFocus(element, undefined, element === lost.element ? lost.innermost : element);
  }

  /** @param waitsForText - A heading with no text ends the search, because its text comes later. */
  function giveFocusToHeading(
    page: HTMLElement,
    options?: FocusOptions,
    waitsForText = false,
  ): boolean {
    for (const heading of Array.from(page.querySelectorAll<HTMLElement>(HEADINGS))) {
      if (waitsForText && heading.textContent?.trim() === '') {
        return false;
      }
      if (giveFocusToText(heading, options)) {
        return true;
      }
    }
    return false;
  }

  function giveFocusToPage(page: HTMLElement, options?: FocusOptions): boolean {
    namedPage = page;
    namePage();
    return giveFocusToText(page, options);
  }

  /** The title can change later, because it can read the data of a source. */
  function namePage(): void {
    const title = pageOf(view.surfaces())?.title;
    if (namedPage !== undefined && title !== undefined) {
      // A name on an element with no role has no effect.
      namedPage.setAttribute('role', 'group');
      namedPage.setAttribute('aria-label', title);
    }
  }

  /**
   * Gives the focus to the first heading of the new page. The wait goes on after that, because the
   * data of the page can replace the heading.
   */
  function waitForHeading(): void {
    forget();
    if (focusPlaceOf(root) === 'outsideApp') {
      return;
    }
    const page = pageOf(view.surfaces());
    const elementBefore = page && surfaceElementOf(root, page);
    /** The user did not move the focus while this element has it. */
    let expected = focusedElementOf(root);
    let isFirst = true;
    let headingTimer: ReturnType<typeof setTimeout> | undefined;
    let isLate = false;

    const look = (): void => {
      const focused = focusedElementOf(root);
      if (isInDialog(focused)) {
        // The page gets the focus after the dialog.
        return;
      }
      if (hasMovedFrom(expected) || (!isFirst && focused === undefined && expected?.isConnected)) {
        forget();
        return;
      }
      const element = page && surfaceElementOf(root, page);
      const hasFocus = !isFirst && focused !== undefined;
      if (element === undefined || element === elementBefore || hasFocus) {
        return;
      }
      headingTimer ??= setTimeout(() => {
        isLate = true;
        look();
      }, HEADING_WAIT);
      const options = isFirst ? undefined : IN_PLACE;
      if (
        giveFocusToHeading(element, options, !isLate) ||
        (isLate && giveFocusToPage(element, options))
      ) {
        expected = focusedElementOf(root);
        isFirst = false;
      }
    };
    const endLooks = lookAfterDraws(look, forget, () => isInDialog(focusedElementOf(root)));
    endWait = () => {
      endLooks();
      clearTimeout(headingTimer);
    };
    hasUserMovedFocus = () => !isInDialog(focusedElementOf(root)) && hasMovedFrom(expected);
  }

  /** After the element with the focus left the document, no element has the focus. */
  function hasMovedFrom(element: HTMLElement | undefined): boolean {
    const place = focusPlaceOf(root);
    return place === 'outsideApp' || (place === 'inApp' && focusedElementOf(root) !== element);
  }

  /** Remembers an element before the framework takes the focus away from it. */
  function keep(surface: AppSurfaceView, isDrawnAgain: boolean, opener?: HTMLElement): void {
    const surfaceElement = surfaceElementOf(root, surface);
    const element = opener ?? focusedElementOf(root);
    if (element !== undefined && surfaceElement?.contains(element) === true) {
      const innermost = innermostFocusOf(element);
      kept = {
        store: surface.store,
        element,
        innermost,
        ...wayTo(element, surfaceElement),
        caret: caretOf(innermost),
        isOpener: opener !== undefined,
        replacedSurface: undefined,
      };
    }
    if (isDrawnAgain && kept?.store === surface.store) {
      kept.replacedSurface = surfaceElement;
    }
  }

  function waitForKept(lost: KeptFocus): void {
    stopWait();
    // A dialog that is drawn again opens again, and then the browser moves the focus into it.
    let isBrowserMoving = lost.replacedSurface !== undefined;
    let choiceOfBrowser: HTMLElement | undefined;

    const look = (): void => {
      const surface = view.surfaces().find(({ store }) => store === lost.store);
      const surfaceElement = surface && surfaceElementOf(root, surface);
      if (surfaceElement === undefined || surfaceElement === lost.replacedSurface) {
        return;
      }
      if (isBrowserMoving) {
        const isDialog = surface?.kind === 'dialog';
        if (isDialog && findDialog(root, dialogTitleId(surface))?.open !== true) {
          // A framework can open it after the draw.
          return;
        }
        isBrowserMoving = false;
        choiceOfBrowser = isDialog ? focusedElementOf(root) : undefined;
      }
      const element = findAgain(lost, surfaceElement);
      const hasFocus = element !== undefined && focusedElementOf(root) === element;
      if (hasFocus || hasMovedFrom(choiceOfBrowser)) {
        forget();
      } else if (lost.isOpener && !lost.element.isConnected && lost.replacedSurface === undefined) {
        forget();
        focusPage();
      } else if (element !== undefined && giveFocusAgain(element, surfaceElement, lost)) {
        setCaret(element === lost.element ? lost.innermost : element, lost.caret);
        forget();
      }
    };
    endWait = followChanges(look, forget);
  }

  /**
   * Gives the focus to the first control of a dialog, as the browser does it for a dialog with its
   * content in place. This one opens before its widgets are drawn, so the dialog itself has the
   * focus.
   */
  function waitForControl(surface: AppSurfaceView): void {
    stopDialogWait();
    newDialog = { surface, isUserOutside: focusPlaceOf(root) === 'outsideApp' };
    const nativeDialog = () => findDialog(root, dialogTitleId(surface));

    const look = (): void => {
      const dialog = nativeDialog();
      if (dialog?.open !== true) {
        return;
      }
      if (newDialog?.isUserOutside === true) {
        focusOnlyDialog(dialog);
        return;
      }
      const focused = focusedElementOf(root);
      const isInControl = focused !== undefined && focused !== dialog;
      const content = surfaceElementOf(root, surface);
      if (
        isInControl ||
        focusPlaceOf(root) === 'outsideApp' ||
        (content !== undefined && giveFocusToControl(content))
      ) {
        stopDialogWait();
      }
    };
    // The code of the first dialog can need more time.
    endDialogWait = lookAfterDraws(look, stopDialogWait, () => nativeDialog()?.open !== true);
  }

  function giveFocusToControl(content: HTMLElement): boolean {
    return Array.from(content.querySelectorAll<HTMLElement>('*')).some(
      (element) => element.tabIndex >= 0 && giveFocus(element),
    );
  }

  /** The user worked outside the app, so the keys that they type now must not change the app. */
  function focusOnlyDialog(dialog: HTMLDialogElement): void {
    stopDialogWait();
    if (focusPlaceOf(root) === 'inApp') {
      giveFocusToText(dialog, IN_PLACE);
    }
  }

  /** @param elementBefore - The element that had the focus before, or `null` with none. */
  function followFocusOfNewDialog(
    opening: NonNullable<typeof newDialog>,
    elementBefore: Node | null,
  ): void {
    const dialog = findDialog(root, dialogTitleId(opening.surface));
    if (dialog?.contains(focusedElementOf(root) ?? null) !== true) {
      opening.isUserOutside = false;
    } else if (opening.isUserOutside || (elementBefore && !root.contains(elementBefore))) {
      focusOnlyDialog(dialog);
    }
  }

  function followSurfaces(): void {
    const surfaces = view.surfaces();
    const before = surfacesBefore;
    surfacesBefore = surfaces;
    if (surfaces === before) {
      return;
    }
    const page = pageOf(surfaces);
    if (page?.focusHeading === true && page.store !== pageOf(before)?.store) {
      waitForHeading();
    } else {
      followChangedSurfaces(surfaces, before);
    }
    const dialog = surfaces.find(({ kind }) => kind === 'dialog');
    if (dialog === undefined) {
      stopDialogWait();
    } else if (!before.some(({ key }) => key === dialog.key) && kept?.store !== dialog.store) {
      waitForControl(dialog);
    }
  }

  function followChangedSurfaces(
    surfaces: readonly AppSurfaceView[],
    before: readonly AppSurfaceView[],
  ): void {
    for (const surface of surfaces) {
      const old = before.find(({ store }) => store === surface.store);
      const isDrawnAgain = old !== undefined && old.key !== surface.key;
      const hasNewError = old !== undefined && hasError(surface) && !hasError(old);
      if (isDrawnAgain || hasNewError) {
        keep(surface, isDrawnAgain);
      }
    }
    if (kept === undefined) {
      const page = pageOf(surfaces);
      if (hasUserMovedFocus !== undefined && page !== undefined && isNewKey(before, page)) {
        // The new draw gets the same time as the first one.
        waitForHeading();
      }
      return;
    }
    const { store } = kept;
    const surface = surfaces.find((shown) => shown.store === store);
    if (surface === undefined) {
      forget();
    } else {
      followKept(surface, isNewKey(before, surface));
    }
  }

  function followKept(surface: AppSurfaceView, isNewWait: boolean): void {
    if (hasError(surface)) {
      // The error can last as long as it wants.
      stopWait();
    } else if (kept !== undefined && (endWait === undefined || isNewWait)) {
      waitForKept(kept);
    }
  }

  function focusPage(): void {
    const surfaces = view.surfaces();
    if (kept !== undefined && !surfaces.some(({ store }) => store === kept?.store)) {
      // The kept element was in the dialog that closed now.
      forget();
    }
    const page = pageOf(surfaces);
    const element = page && surfaceElementOf(root, page);
    if (element !== undefined && endWait === undefined && kept === undefined) {
      if (!giveFocusToHeading(element, IN_PLACE)) {
        giveFocusToPage(element, IN_PLACE);
      }
    }
  }

  // The user can work beside the app during a wait or an error of the page, for example in a chat,
  // and leave the chat before the wait or the error ends.
  const onFocusIn = (event: Event): void => {
    if (isMovingFocus) {
      return;
    }
    if (!event.composedPath().includes(root)) {
      forget();
      if (newDialog !== undefined) {
        newDialog.isUserOutside = true;
      }
      return;
    }
    if (hasUserMovedFocus?.() === true) {
      forget();
    }
    if (newDialog !== undefined) {
      followFocusOfNewDialog(newDialog, (event as FocusEvent).relatedTarget as Node | null);
    }
  };
  // A move of the focus inside one shadow root does not reach the document.
  const focusTargets = new Set<Node>([ownerDocument, root.getRootNode()]);
  focusTargets.forEach((target) => target.addEventListener('focusin', onFocusIn));
  const openDialog = surfacesBefore.find(({ kind }) => kind === 'dialog');
  if (openDialog !== undefined) {
    waitForControl(openDialog);
  }

  return {
    update() {
      followSurfaces();
      namePage();
    },
    focusPage,
    giveBack(element) {
      if (giveFocus(element)) {
        return;
      }
      const surface = view
        .surfaces()
        .find((shown) => surfaceElementOf(root, shown)?.contains(element) === true);
      if (surface !== undefined) {
        keep(surface, false, element);
        followKept(surface, true);
      }
    },
    end() {
      forget();
      stopDialogWait();
      focusTargets.forEach((target) => target.removeEventListener('focusin', onFocusIn));
    },
  };
}

const pageOf = (surfaces: readonly AppSurfaceView[]): AppSurfaceView | undefined =>
  surfaces.find(({ kind }) => kind === 'page');

const hasError = ({ health }: AppSurfaceView): boolean => health.status === 'errored';

const isNewKey = (before: readonly AppSurfaceView[], { store, key }: AppSurfaceView): boolean =>
  before.some((old) => old.store === store && old.key !== key);

const isInDialog = (element: HTMLElement | undefined): boolean =>
  element !== undefined && element.closest('dialog') !== null;

/** An own widget can have its inputs in an open shadow root. */
function innermostFocusOf(element: HTMLElement): HTMLElement {
  const inner = element.shadowRoot?.activeElement;
  return inner === null || inner === undefined ? element : innermostFocusOf(inner as HTMLElement);
}

/** Not each element has an id, for example one part of a date input. */
function wayTo(
  element: HTMLElement,
  surfaceElement: HTMLElement,
): Pick<KeptFocus, 'parentId' | 'path'> {
  const path: number[] = [];
  let parent = element;
  while (parent.id === '' && parent !== surfaceElement && parent.parentElement !== null) {
    path.unshift(Array.from(parent.parentElement.children).indexOf(parent));
    parent = parent.parentElement;
  }
  return { parentId: parent === surfaceElement ? undefined : parent.id, path };
}

function findAgain(
  { element, parentId, path }: KeptFocus,
  surfaceElement: HTMLElement,
): HTMLElement | undefined {
  if (surfaceElement.contains(element)) {
    return element;
  }
  const start: Element | null =
    parentId === undefined
      ? surfaceElement
      : surfaceElement.querySelector(`[id=${JSON.stringify(parentId)}]`);
  const found = path.reduce<Element | null | undefined>(
    (parent, position) => parent?.children[position],
    start,
  );
  return found?.localName === element.localName ? (found as HTMLElement) : undefined;
}

/** An input for a number or an email address has no caret that a script can read. */
function caretOf(element: HTMLElement): Caret | undefined {
  const { selectionStart, selectionEnd, selectionDirection } = element as Partial<HTMLInputElement>;
  const start = selectionStart ?? undefined;
  const end = selectionEnd ?? undefined;
  return start === undefined || end === undefined
    ? undefined
    : { start, end, direction: selectionDirection ?? 'none' };
}

function setCaret(element: HTMLElement, caret: Caret | undefined): void {
  if (caret !== undefined && caretOf(element) !== undefined) {
    (element as HTMLInputElement).setSelectionRange(caret.start, caret.end, caret.direction);
  }
}
