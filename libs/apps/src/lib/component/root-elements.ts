import type { AppSurfaceView } from '../runtime/app-runtime-view.js';
import { dialogTitleId } from './dom-ids.js';

const MESSAGES_CLASS = 'gui-app-messages';

// Two apps in one web page can have the same ids, so these functions search only below the root.

/**
 * Finds the element of the page or dialog that a component draws, with the class
 * `gui-app-surface`.
 *
 * @param root - The root element of the component.
 * @param surface - The page or dialog.
 * @returns The element that is in the document now. After a change of the view it can still be the
 * one of before. It is `undefined` while the component draws nothing, for example before the code
 * of the widgets is there.
 */
export function surfaceElementOf(
  root: HTMLElement,
  surface: AppSurfaceView,
): HTMLElement | undefined {
  const parent = surface.kind === 'page' ? root : findDialog(root, dialogTitleId(surface));
  const element = parent?.querySelector<HTMLElement>(
    `.gui-app-surface[data-kind="${surface.kind}"]`,
  );
  return element ?? undefined;
}

/**
 * Finds a native dialog of the component by its title.
 *
 * @param root - The root element of the component.
 * @param titleId - The DOM id of the title, which the dialog has in `aria-labelledby`.
 * @returns The element, or `undefined`.
 */
export function findDialog(root: HTMLElement, titleId: string): HTMLDialogElement | undefined {
  return Array.from(root.querySelectorAll('dialog')).find(
    (dialog) => dialog.getAttribute('aria-labelledby') === titleId,
  );
}

/**
 * Finds the element of the component for the elements that its framework does not know, such as the
 * one that shows the messages. The component draws it after the page and the dialogs, and never
 * changes its content.
 *
 * @param root - The root element of the component.
 * @returns The element with the class `gui-app-messages`, or the root when there is none.
 */
export function messagesElementOf(root: HTMLElement): HTMLElement {
  const element = Array.from(root.children).find(({ classList }) =>
    classList.contains(MESSAGES_CLASS),
  );
  return (element as HTMLElement | undefined) ?? root;
}

/** Where the focus is, seen from one component. */
export type FocusPlace = 'inApp' | 'outsideApp' | 'nowhere';

/**
 * Says where the focus is.
 *
 * @param root - The root element of the component.
 * @returns `nowhere` when no element has the focus, for example after the element with the focus
 * left the document. An element around the component counts as `nowhere` too.
 */
export function focusPlaceOf(root: HTMLElement): FocusPlace {
  const { ownerDocument } = root;
  const { defaultView, activeElement } = ownerDocument;
  // In an iframe, the active element stays the same while the user types in the page around it. A
  // call of `focus()` would then take the focus away from that page.
  const isInFrame = defaultView !== null && defaultView.parent !== defaultView;
  if (isInFrame && !ownerDocument.hasFocus()) {
    return 'outsideApp';
  }
  if (focusedElementOf(root) !== undefined) {
    return 'inApp';
  }
  // A click on a text of the app gives the focus to the next parent that can have it, for example
  // to the main element of a page with a link that skips the menu.
  const element = (root.getRootNode() as Document | ShadowRoot).activeElement ?? activeElement;
  const isNowhere = element === null || element === ownerDocument.body || element.contains(root);
  return isNowhere ? 'nowhere' : 'outsideApp';
}

/**
 * Finds the element of a component that has the focus.
 *
 * @param root - The root element of the component. It can be inside a shadow root.
 * @returns The element below the root, or `undefined` when the focus is not in the component.
 */
export function focusedElementOf(root: HTMLElement): HTMLElement | undefined {
  const { activeElement } = root.getRootNode() as Document | ShadowRoot;
  return activeElement !== null && activeElement !== undefined && root.contains(activeElement)
    ? (activeElement as HTMLElement)
    : undefined;
}
