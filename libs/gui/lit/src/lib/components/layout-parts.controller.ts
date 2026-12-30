import type { LitElement, ReactiveController } from 'lit';

/** Lets the form open the parts of a layout after a refused submit, while the layout is on the page. */
export class LayoutPartsController implements ReactiveController {
  private remove: (() => void) | undefined;

  /**
   * @param host - The layout.
   * @param add - Adds the parts of the layout to the form, and gives the function that removes them.
   */
  constructor(
    private readonly host: LitElement,
    private readonly add: () => () => void,
  ) {
    host.addController(this);
  }

  hostConnected() {
    // The element comes back after a move in the page, and no update follows.
    if (this.host.hasUpdated) {
      this.remove ??= this.add();
    }
  }

  // Not before the first render, because the parts are elements of the layout.
  hostUpdated() {
    if (this.host.isConnected) {
      this.remove ??= this.add();
    }
  }

  hostDisconnected() {
    this.remove?.();
    this.remove = undefined;
  }
}
