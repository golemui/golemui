import { afterNextRender, DestroyRef, ElementRef, inject } from '@angular/core';

/**
 * Lets the form open the parts of a layout after a refused submit, while the layout is on the page.
 * A server render never runs it.
 *
 * Must be called in an injection context, for example a constructor.
 *
 * @param add - Adds the parts of the layout to the form, and gives the function that removes them.
 */
export function injectLayoutParts(add: (host: Element) => () => void): void {
  const host = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
  const destroyRef = inject(DestroyRef);
  afterNextRender(() => destroyRef.onDestroy(add(host)));
}
