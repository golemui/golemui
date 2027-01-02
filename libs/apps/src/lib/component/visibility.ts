/**
 * Says if the user cannot see a component, for example because the host closed the tab with it. A
 * modal dialog makes the rest of the web page inert, also when nobody sees the dialog. So a component
 * draws no dialog while it is hidden.
 *
 * @param root - The root element of the component. With `display: contents` it has no box of its own,
 * and then the next parent with a box counts.
 * @returns `true` when the component is hidden. An older browser does not know `checkVisibility`, and
 * there each component counts as visible.
 */
export const isHidden = (root: Element): boolean => boxOf(root)?.checkVisibility?.() === false;

/**
 * Follows if the user can see a component. Call it only while the component needs it, for example while
 * it has a dialog to draw, because the browser then watches the size of the component. The size also
 * changes when the elements of the component leave the document or come back.
 *
 * @param root - The root element of the component.
 * @param listener - Gets the result of {@link isHidden} after each change of the size. So it can get
 * the same value again.
 * @returns The function that ends it.
 */
export function followVisibility(
  root: Element,
  listener: (isRootHidden: boolean) => void,
): () => void {
  if (typeof ResizeObserver === 'undefined') {
    return () => undefined;
  }
  // An element that the user cannot see has no size.
  const observer = new ResizeObserver(() => listener(isHidden(root)));
  elementsUpToSize(root).forEach((element) => observer.observe(element));
  return () => observer.disconnect();
}

/** Gives the element, or its next parent when the element itself has no box. */
function boxOf(element: Element): Element | null {
  let box: Element | null = element;
  while (box && getComputedStyle(box).display === 'contents') {
    box = box.parentElement;
  }
  return box;
}

/**
 * Gives the element and its parents, up to the first one whose size the browser reports. It reports no
 * size for an inline element, such as a component of Angular with no CSS. Out of the document no
 * element has a size, so it gives all the parents then. The block `.gui-app` is one of them, and it
 * gets a size when they come back.
 */
function elementsUpToSize(element: Element): Element[] {
  const elements = [element];
  let outermost = element;
  while (outermost.parentElement && hasNoSize(outermost)) {
    outermost = outermost.parentElement;
    elements.push(outermost);
  }
  return elements;
}

const hasNoSize = (element: Element): boolean =>
  !element.isConnected || ['contents', 'inline'].includes(getComputedStyle(element).display);
