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
 * Follows if the user can see a component. Call it while the component has a dialog to draw, because
 * the browser then watches the size of the component.
 *
 * @param root - The root element of the component. It must be in the document.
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
  observer.observe(boxOf(root) ?? root);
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
