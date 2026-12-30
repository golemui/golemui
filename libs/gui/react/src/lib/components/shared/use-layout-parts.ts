import { useEffect, useRef, type RefObject } from 'react';

/**
 * Lets the form open the parts of a layout after a refused submit, while the layout is on the page.
 *
 * @param add - Adds the parts of the layout to the form, and gives the function that removes them.
 *   A new function adds them again.
 * @param layoutDomId - The DOM id of the layout.
 * @returns The ref for the element around the layout.
 */
export function useLayoutParts(
  add: (host: Element, layoutDomId: string) => () => void,
  layoutDomId: string,
): RefObject<HTMLDivElement | null> {
  const host = useRef<HTMLDivElement>(null);
  useEffect(() => {
    return host.current ? add(host.current, layoutDomId) : undefined;
  }, [add, layoutDomId]);
  return host;
}
