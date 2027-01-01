import { layoutsAroundWrongInputs } from '../instances/wrong-inputs.js';
import { type WidgetInstance } from '../instances/widget-instance.js';
import { type Uid } from '../shared.js';
import { type State } from '../store/model.js';
import { toDomId } from '../utils/dom-id.js';

/** What the form asks a layout that can hide its children, such as tabs. */
export type LayoutParts = {
  /**
   * @param childUid - The uid of a child, with the index of each row around it.
   * @returns False when the part of the child is closed, so that nobody sees the child.
   */
  isOpen(childUid: Uid): boolean;
  /**
   * Opens the part of a child, with the same effects as an action of the user.
   *
   * @param childUid - The uid of a child, with the index of each row around it.
   */
  open(childUid: Uid): void;
};

/** What the parts of a layout need to know about a form after a refused submit. */
export type RefusedForm = {
  /** @returns `undefined` after the form left the page, or started again with another store. */
  currentState(): State | undefined;
  /** @returns True while the code of a widget type still loads. */
  isTypeMissing(type: string): boolean;
};

type PartToOpen = {
  readonly layoutDomId: string;
  readonly childUid: Uid;
  /** The code of the layout still loads, so nobody sees its children. */
  readonly isLayoutMissing: boolean;
};

/** The parts around the input that a form shows after a refused submit, the outermost first. */
type PartsToOpen = {
  readonly form: RefusedForm;
  readonly parts: readonly PartToOpen[];
  /** The DOM ids of the layouts that opened their part, or had it open. */
  readonly openedLayouts: Set<string>;
};

// The DOM id has the name of the form, so the layouts of two forms on one page have different keys.
// Two forms can still have the same name, for example one in a dialog. The last layout counts.
const layoutsOnPage = new Map<string, readonly LayoutParts[]>();

// The key is the name of the form. A layout can come to the page after the submit: its code still
// loads, or it is in a part that was closed and not on the page. Then it opens its own part.
const partsToOpenOfForms = new Map<string, PartsToOpen>();

/**
 * Adds a layout that can hide its children. A widget calls it after its elements are on the page. A
 * server render never calls it.
 *
 * @param layoutDomId - The DOM id of the layout, see `toDomId`.
 * @param layout - The functions of the layout.
 * @returns A function that removes the layout. The widget calls it when it leaves the page.
 */
export function addLayoutParts(layoutDomId: string, layout: LayoutParts): () => void {
  layoutsOnPage.set(layoutDomId, [...(layoutsOnPage.get(layoutDomId) ?? []), layout]);
  // React in StrictMode adds a new layout, removes it, and adds it again before this runs.
  queueMicrotask(() => {
    if (layoutOnPage(layoutDomId) === layout) {
      openPartOfNewLayout(layoutDomId);
    }
  });
  return () => {
    const others = (layoutsOnPage.get(layoutDomId) ?? []).filter((other) => other !== layout);
    if (others.length > 0) {
      layoutsOnPage.set(layoutDomId, others);
    } else {
      layoutsOnPage.delete(layoutDomId);
    }
    // The layouts of an Angular form leave before the form.
    queueMicrotask(forgetFormsThatLeft);
  };
}

/**
 * Opens the parts around the first input that stops a submit, when the user sees none of these
 * inputs. It opens nothing while one of them is in an open part.
 *
 * @param state - The state of the form after the validation of a submit.
 * @param form - The form, for the layouts that come to the page later.
 */
export function showFirstWrongInput(state: State, form: RefusedForm): void {
  forgetFormsThatLeft();
  forgetPartsToOpen(state.formName);
  const partsAroundInputs = partsAroundWrongInputs(state, form);
  const isOneVisible = partsAroundInputs.some((parts) => !parts.some(isClosed));
  if (isOneVisible || partsAroundInputs.length === 0) {
    return;
  }
  const partsToOpen = { form, parts: partsAroundInputs[0], openedLayouts: new Set<string>() };
  partsToOpenOfForms.set(state.formName, partsToOpen);
  partsToOpen.parts.forEach((part) => openPart(part, partsToOpen));
}

/**
 * Visits each widget that the user can find on the page now: no condition hides the widget or a
 * layout around it, and each layout around it has the part of the widget open. The scroll position
 * does not count. It leaves out a widget with an error and no computed values, because the page has a
 * fallback in its place.
 *
 * @param state - The state of a form that is on the page.
 * @param visit - The function gets each instance one time, in the order of the document.
 * @param canHideChildren - Says if a widget type is a layout with parts, such as tabs. While such a
 *   layout is not on the page yet, all its parts count as closed. Without the function, they count
 *   as open.
 *
 * @example
 * ```ts
 * const uids: string[] = [];
 * forEachInstanceOnScreen(state, ({ uid }) => uids.push(uid));
 * // With the first tab open, the list has no widget of the second tab.
 * ```
 */
export function forEachInstanceOnScreen(
  { formName, instances }: State,
  visit: (instance: WidgetInstance) => void,
  canHideChildren: (type: string) => boolean = () => false,
): void {
  const visitWidget = (instance: WidgetInstance | undefined): void => {
    if (instance === undefined || instance.flags?.hidden === true) {
      return;
    }
    if (instance.error?.hasGoodUpdate === false) {
      return;
    }
    visit(instance);
    const layout = layoutOnPage(toDomId(formName, instance.uid));
    instance.children
      .filter(({ uid }) => layout?.isOpen(uid) ?? !canHideChildren(instance.source.type))
      .forEach(visitWidget);
    instance.rows.forEach(visitWidget);
  };
  visitWidget(instances.root);
}

/**
 * After this, a layout that comes to the page opens no part.
 *
 * @param formName - The name of a form with a new submit.
 */
export function forgetPartsToOpen(formName: string): void {
  partsToOpenOfForms.delete(formName);
}

function partsAroundWrongInputs(state: State, { isTypeMissing }: RefusedForm): PartToOpen[][] {
  return layoutsAroundWrongInputs(state).map((layouts) =>
    layouts.map(({ layoutUid, layoutType, childUid }) => ({
      layoutDomId: toDomId(state.formName, layoutUid),
      childUid,
      isLayoutMissing: isTypeMissing(layoutType),
    })),
  );
}

function layoutOnPage(layoutDomId: string): LayoutParts | undefined {
  return layoutsOnPage.get(layoutDomId)?.slice(-1)[0];
}

// A layout that nobody added, such as a grid, shows all its children.
function isClosed({ layoutDomId, childUid, isLayoutMissing }: PartToOpen): boolean {
  return isLayoutMissing || layoutOnPage(layoutDomId)?.isOpen(childUid) === false;
}

function openPart({ layoutDomId, childUid }: PartToOpen, { openedLayouts }: PartsToOpen): void {
  const layout = layoutOnPage(layoutDomId);
  if (layout === undefined) {
    return;
  }
  openedLayouts.add(layoutDomId);
  if (!layout.isOpen(childUid)) {
    layout.open(childUid);
  }
}

function openPartOfNewLayout(layoutDomId: string): void {
  for (const [formName, partsToOpen] of partsToOpenOfForms) {
    const { form, parts, openedLayouts } = partsToOpen;
    const position = parts.findIndex((part) => part.layoutDomId === layoutDomId);
    if (position === -1 || openedLayouts.has(layoutDomId)) {
      continue;
    }
    // The user can have opened another part since the submit.
    const isPlaceOpen = parts
      .slice(0, position)
      .filter((part) => openedLayouts.has(part.layoutDomId))
      .every((part) => layoutOnPage(part.layoutDomId)?.isOpen(part.childUid) === true);
    if (isPlaceOpen && hasWrongInput(parts[position], form)) {
      openPart(parts[position], partsToOpen);
    } else {
      partsToOpenOfForms.delete(formName);
    }
  }
}

/** The data can be correct since the submit, and a new form can have the name of the old one. */
function hasWrongInput({ layoutDomId, childUid }: PartToOpen, form: RefusedForm): boolean {
  const state = form.currentState();
  return (
    state !== undefined &&
    partsAroundWrongInputs(state, form)
      .flat()
      .some((part) => part.layoutDomId === layoutDomId && part.childUid === childUid)
  );
}

function forgetFormsThatLeft(): void {
  for (const [formName, { form }] of partsToOpenOfForms) {
    if (form.currentState() === undefined) {
      partsToOpenOfForms.delete(formName);
    }
  }
}
