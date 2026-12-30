/**
 * Tells if the focus of the page is in an element. The answer is still yes after the user goes to
 * another window, although the browser sends `blur` and `focusout` then.
 *
 * @param element - The element. It can be in a shadow root.
 * @returns True when the element, or an element in it, has the focus.
 */
export function holdsFocus(element: Element): boolean {
  const root = element.getRootNode() as Document | ShadowRoot;
  return element.contains(root.activeElement);
}
