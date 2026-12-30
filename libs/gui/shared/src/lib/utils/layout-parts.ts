/**
 * @internal Used by the framework layouts, not part of the end-user public API.
 *
 * Lets the form open a part of a layout after a refused submit. The functions use the elements that
 * the user uses, so the layout keeps its state and sends its events as after a click.
 */
import { addLayoutParts } from '@golemui/core/internals';
import { dispatchToggle, holdsFocus } from '@golemui/gui-components/internals';
import { accordionButtonId, tabButtonId, tabPanelId } from './layout-ids.js';
import { repeaterIndexSuffix } from './repeater.js';
import { sidebarRegions, sidebarSideId } from './sidebar.js';

/**
 * Tells the form which tab is open, and lets the form open another one.
 *
 * @param host - The element of the layout widget, with its `gui-tabs` on the page.
 * @param layoutDomId - The DOM id of the layout.
 * @returns A function that the layout calls when it leaves the page.
 */
export function addTabsParts(host: Element, layoutDomId: string): () => void {
  return addLayoutParts(layoutDomId, {
    isOpen: (childUid) => {
      const panelId = tabPanelId(layoutDomId, uidInProps(childUid, layoutDomId));
      return findById(host, 'gui-tab-panel', panelId)?.hidden === false;
    },
    open: (childUid) => {
      const tabId = tabButtonId(layoutDomId, uidInProps(childUid, layoutDomId));
      const tab = findById(host, 'gui-tab', tabId);
      // The tab with the focus closes, and the browser removes the focus from a hidden element.
      if (holdsFocus(host)) {
        tab?.focus();
      }
      tab?.click();
    },
  });
}

/**
 * Tells the form which sections are open, and lets the form open another one.
 *
 * @param host - The element of the layout widget, with its `gui-accordion` on the page.
 * @param layoutDomId - The DOM id of the layout.
 * @returns A function that the layout calls when it leaves the page.
 */
export function addAccordionParts(host: Element, layoutDomId: string): () => void {
  const summaryOf = (childUid: string) =>
    findById(host, 'summary', accordionButtonId(layoutDomId, uidInProps(childUid, layoutDomId)));

  const itemOf = (childUid: string) => summaryOf(childUid)?.closest('gui-accordion-item');

  return addLayoutParts(layoutDomId, {
    isOpen: (childUid) => itemOf(childUid)?.open === true,
    open: (childUid) => {
      const item = itemOf(childUid);
      if (!item) {
        return;
      }
      const closesOthers = host.querySelector('gui-accordion')?.multiple !== true;
      // The section with the focus closes, and the browser removes the focus from a hidden element.
      if (closesOthers && holdsFocus(host)) {
        summaryOf(childUid)?.focus();
      }
      // Not a click, because an item that is new on the page can still undo it.
      item.open = true;
      dispatchToggle(item, true);
    },
  });
}

/**
 * Tells the form if the user sees the side child, and lets the form open the drawer of a narrow
 * sidebar. The drawer moves the focus to its first control, as after a click on its button.
 *
 * @param host - The element of the layout widget, with its `gui-sidebar` on the page.
 * @param layoutDomId - The DOM id of the layout.
 * @param currentLayout - Gives the widget of the layout. A new definition can change its children.
 * @returns A function that the layout calls when it leaves the page.
 */
export function addSidebarParts(
  host: Element,
  layoutDomId: string,
  currentLayout: () => { uid: string; children?: readonly { uid: string }[] },
): () => void {
  let endOpening: (() => void) | undefined;
  const drawer = () => findById(host, 'aside', sidebarSideId(layoutDomId));
  // A closed drawer has no box, and neither has a sidebar in a closed part around it.
  const isSideVisible = () => (drawer()?.getClientRects().length ?? 0) > 0;

  const removeParts = addLayoutParts(layoutDomId, {
    isOpen: (childUid) => {
      const { uid, children } = currentLayout();
      const isSide = sidebarRegions(uid, children, [{ uid: childUid }]).side !== undefined;
      return !isSide || endOpening !== undefined || isSideVisible();
    },
    open: () => {
      const sidebar = host.querySelector('gui-sidebar');
      if (!sidebar) {
        return;
      }
      endOpening?.();
      // The part around the sidebar can have opened just now. The sidebar needs a width to know if
      // the side is a drawer or a column. With no width then, the user does not see the sidebar.
      endOpening = afterLayout(() => {
        endOpening = undefined;
        if (sidebar.clientWidth > 0 && sidebar.collapsed && !isSideVisible()) {
          drawer()?.showPopover();
        }
      });
    },
  });

  return () => {
    endOpening?.();
    endOpening = undefined;
    removeParts();
  };
}

/**
 * Runs a function one time, after the browser reported the new sizes to each `ResizeObserver`. The
 * reports come after the callbacks of the next frame, so the function runs in the frame after it.
 *
 * @returns A function that ends the wait.
 */
function afterLayout(run: () => void): () => void {
  let frame = requestAnimationFrame(() => {
    frame = requestAnimationFrame(run);
  });
  return () => cancelAnimationFrame(frame);
}

/** The uid of a child as the props of its layout have it, without the indexes of the rows. */
function uidInProps(childUid: string, layoutDomId: string): string {
  const suffix = repeaterIndexSuffix(layoutDomId);
  return childUid.endsWith(suffix) ? childUid.slice(0, childUid.length - suffix.length) : childUid;
}

// A comparison and not a selector, because a uid can have characters that a selector must escape.
function findById(host: Element, tagName: string, id: string): HTMLElement | undefined {
  return Array.from(host.querySelectorAll<HTMLElement>(tagName)).find(
    (element) => element.id === id,
  );
}
