import { ReactiveElement, type PropertyValues } from 'lit';
import { property } from 'lit/decorators.js';
import { safeDefine } from '@golemui/lit-utils';
import { GUIRovingFocusController } from '../controllers/roving-focus.controller.js';
import { syncAttribute } from '../utils/attributes.js';
import { warnInDevelopment } from '../utils/dev.js';
import { dispatch, fires, type RowPickDetail } from '../utils/events.js';

/** What acts on its own inside a cell: a click on it, or a key in it, picks no row. */
const CONTROLS = 'a[href], button, input, select, textarea, label, summary';

/** The attributes the element writes on itself while its table overflows. */
type RegionAttribute = 'tabindex' | 'role' | 'aria-labelledby' | 'aria-label';

/**
 * The scroll region of a data table: the app renders a native `<table>` inside, and the element
 * adds what markup alone can't do.
 *
 * ```html
 * <gui-table>
 *   <table>
 *     <caption>Open orders</caption>
 *     <thead><tr><th scope="col">Order</th><th scope="col">Total</th></tr></thead>
 *     <tbody><tr><td>A-1042</td><td class="gui-table__cell--end">1,280.50</td></tr></tbody>
 *   </table>
 * </gui-table>
 * ```
 *
 * A table wider than its container scrolls inside the element, never the page, with a shadow at
 * each edge that has more to show. While it overflows, the element is a keyboard-focusable
 * region, named after the table's `<caption>` (or its `aria-label`), so a keyboard user can
 * scroll it with the arrow keys. A table that fits adds no tab stop. Those attributes change with
 * the layout, after hydration, and the element leaves any the app wrote itself.
 *
 * Give it the data of the rows as `rows`, and the user can pick a row: with a click, or with the
 * keyboard. The table is then one tab stop: the arrows, Home and End move from row to row, and
 * Enter or Space picks the row with the focus. The element makes the table a `grid`, whose rows a
 * screen reader reads by their cells. A click on a control in a cell, or one that ends a selection
 * of text, picks nothing, and neither does a row past the end of `rows`.
 *
 * Give the table a `<caption>`, or an `aria-label`: the element warns in development when it has
 * neither. Align a cell with `gui-table__cell--start`, `--center` or `--end`, and mark the one
 * cell of a row that says the table is empty with `gui-table__empty`.
 *
 * @fires gui-select - The user picked a row: `{ row, index }`, the object of `rows` and its
 *   position in `rows`.
 * @cssprop --gui-table-bg - The background the table sits on, which the scroll shadows fade from.
 * @cssprop --gui-table-region-width - Set by the element while the table overflows: the width its
 *   caption keeps as the table scrolls.
 */
export class GuiTable extends ReactiveElement {
  /**
   * The data of the table's body rows, in their order. With it the user can pick a row, and the
   * element fires `gui-select`. Without it the table only shows its rows.
   */
  @property({ attribute: false }) rows: readonly RowPickDetail['row'][] | undefined = undefined;

  private resizes?: ResizeObserver;
  private mutations?: MutationObserver;
  private observedTable: HTMLTableElement | undefined;
  /** The attributes this element wrote, and so removes when the table fits again. */
  private owned = new Set<RegionAttribute>();
  /** The rows the user can pick, in order: the ones this element gave a `tabindex`. */
  private pickable: HTMLTableRowElement[] = [];
  /** The row that has the focus. It stays here when the app removes the row, until the next sync. */
  private focused: HTMLTableRowElement | undefined;
  /** The table this element made a grid. */
  private grid: HTMLTableElement | undefined;

  // Up and Down move from row to row, Home and End go to the first and the last one.
  private roving = new GUIRovingFocusController(this, {
    items: () => this.pickable,
    orientation: 'vertical',
  });

  override createRenderRoot() {
    return this;
  }

  override connectedCallback() {
    super.connectedCallback();
    this.addEventListener('click', this.onClick);
    this.addEventListener('keydown', this.onKeyDown);
    this.addEventListener('focusin', this.onFocusIn);
    this.addEventListener('focusout', this.onFocusOut);
    this.resizes = new ResizeObserver(() => this.sync());
    this.resizes.observe(this);
    // The app renders, or re-renders, the table and its caption after the element connects.
    this.mutations = new MutationObserver(() => this.sync());
    this.mutations.observe(this, {
      childList: true,
      subtree: true,
      characterData: true,
      // What names the region. The element's own writes come back here too, and change nothing.
      attributes: true,
      attributeFilter: ['id', 'aria-label', 'aria-labelledby'],
    });
    this.sync();
  }

  override disconnectedCallback() {
    super.disconnectedCallback();
    this.removeEventListener('click', this.onClick);
    this.removeEventListener('keydown', this.onKeyDown);
    this.removeEventListener('focusin', this.onFocusIn);
    this.removeEventListener('focusout', this.onFocusOut);
    this.focused = undefined;
    this.resizes?.disconnect();
    this.mutations?.disconnect();
    this.observedTable = undefined;
  }

  protected override updated(changed: PropertyValues<this>) {
    super.updated(changed);
    if (changed.has('rows')) this.sync();
  }

  /** The table this element scrolls: its first `<table>` child. */
  private get table(): HTMLTableElement | undefined {
    return Array.from(this.children).find(
      (child): child is HTMLTableElement => child instanceof HTMLTableElement,
    );
  }

  /** Whether the table is wider than the element, so the element scrolls it. */
  private get overflows(): boolean {
    return this.scrollWidth > this.clientWidth + 1;
  }

  private sync() {
    const table = this.table;
    // The table's own size changes with its rows and columns, not only with the element's.
    if (table !== this.observedTable) {
      if (this.observedTable) this.resizes?.unobserve(this.observedTable);
      if (table) this.resizes?.observe(table);
      this.observedTable = table;
    }
    this.syncPickableRows(table);
    if (!table) return;
    this.warnIfUnnamed(table);
    if (this.overflows) this.becomeRegion(table);
    else this.stopBeingRegion();
  }

  /**
   * Gives each body row with data a `tabindex`, and one of them the tab stop: the row that had it,
   * or the row now at its position, or the last one when there are fewer. It starts at the first.
   * A row with no data, such as the one that says the table is empty, gets none.
   */
  private syncPickableRows(table: HTMLTableElement | undefined) {
    const bodyRows = Array.from(table?.tBodies ?? []).flatMap((body) => Array.from(body.rows));
    const before = this.pickable;
    const position = before.findIndex((row) => row.tabIndex === 0);
    this.pickable = bodyRows.slice(0, this.rows?.length ?? 0);
    for (const row of before) {
      if (!this.pickable.includes(row)) row.removeAttribute('tabindex');
    }
    const stop = this.pickable.includes(before[position])
      ? before[position]
      : (this.pickable[Math.min(position, this.pickable.length - 1)] ?? this.pickable[0]);
    this.setTabStop(stop);
    // The row with the focus is gone, and the focus with it: it goes on from the same position,
    // unless the app sent it somewhere else.
    if (this.focused && !this.pickable.includes(this.focused)) {
      const active = this.ownerDocument.activeElement;
      const lost = !active || active === this.ownerDocument.body || this.hasFocus(this.focused);
      this.focused = undefined;
      if (lost) stop?.focus();
    }

    // In a grid the browser names a row by its cells, and a screen reader leaves the arrows to it.
    if (table && this.pickable.length && !table.hasAttribute('role')) {
      table.setAttribute('role', 'grid');
      this.grid = table;
    } else if (!this.pickable.length) {
      this.grid?.removeAttribute('role');
      this.grid = undefined;
    }
  }

  private setTabStop(stop: HTMLTableRowElement | undefined) {
    for (const row of this.pickable) syncAttribute(row, 'tabindex', row === stop ? '0' : '-1');
  }

  /** Reports the row the user picked, with its data. */
  private pick(row: HTMLTableRowElement) {
    const index = this.pickable.indexOf(row);
    const data = this.rows?.[index];
    if (data) dispatch<RowPickDetail>(this, 'gui-select', { row: data, index });
  }

  private onClick = (event: MouseEvent) => {
    const target = event.target as Element;
    const row = this.pickable.find((candidate) => candidate.contains(target));
    if (!row) return;
    const control = target.closest(CONTROLS);
    if (control && row.contains(control)) return;
    // The click that ends a drag over the text of a cell: the user is copying, not picking.
    if (this.ownerDocument.getSelection()?.toString()) return;
    this.pick(row);
  };

  /** Enter and Space pick the row that has the focus, and the arrows, Home and End move it. */
  private onKeyDown = (event: KeyboardEvent) => {
    const row = event.target as HTMLTableRowElement;
    if (!this.pickable.includes(row)) return;
    if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault();
      // A held key picks once.
      if (!event.repeat) this.pick(row);
      return;
    }
    this.roving.handleKeyDown(event, row);
  };

  /** The row that got the focus, with a key or with a click, is where Tab comes back to. */
  private onFocusIn = (event: FocusEvent) => {
    const row = event.target as HTMLTableRowElement;
    this.focused = this.pickable.includes(row) ? row : undefined;
    if (this.focused) this.setTabStop(this.focused);
  };

  /** Forgets the row that the user left. */
  private onFocusOut = (event: FocusEvent) => {
    const row = event.target as HTMLTableRowElement;
    // Some browsers fire this for a row that the app is removing, before it leaves the page. The
    // focus also comes back to a row that is still the active element, when the window gets it.
    queueMicrotask(() => {
      if (this.focused === row && row.isConnected && !this.hasFocus(row)) this.focused = undefined;
    });
  };

  private hasFocus(row: HTMLTableRowElement) {
    return (this.getRootNode() as Document | ShadowRoot).activeElement === row;
  }

  private warnIfUnnamed(table: HTMLTableElement) {
    if (
      table.caption ||
      table.hasAttribute('aria-label') ||
      table.hasAttribute('aria-labelledby')
    ) {
      return;
    }
    warnInDevelopment(
      this,
      'has a table with no <caption> and no aria-label, so the table and its scroll region have no name.',
    );
  }

  /** Makes the element a named, focusable region, writing only what the app didn't. */
  private becomeRegion(table: HTMLTableElement) {
    // Through the CSSOM, which a strict CSP allows: the caption stays this wide as it scrolls.
    this.style.setProperty('--gui-table-region-width', `${this.clientWidth}px`);
    // A row with the focus scrolls the region with the same arrows, so the region needs no stop.
    if (this.pickable.length) this.drop('tabindex');
    else this.own('tabindex', '0');
    this.own('role', 'region');
    if (this.ownsOrLacks('aria-labelledby') && this.ownsOrLacks('aria-label')) {
      const name = this.nameOf(table);
      if (name.id) {
        this.drop('aria-label');
        this.own('aria-labelledby', name.id);
      } else {
        this.drop('aria-labelledby');
        if (name.text) this.own('aria-label', name.text);
        else this.drop('aria-label');
      }
    }
  }

  private stopBeingRegion() {
    for (const attribute of this.owned) this.removeAttribute(attribute);
    this.owned.clear();
    this.style.removeProperty('--gui-table-region-width');
    if (!this.getAttribute('style')) this.removeAttribute('style');
  }

  /**
   * The region's name: the id of the caption or of the table's labelling element when it has
   * one, or the text to use otherwise.
   */
  private nameOf(table: HTMLTableElement): { id?: string; text?: string } {
    const labelledBy = table.getAttribute('aria-labelledby');
    if (labelledBy) return { id: labelledBy };
    const label = table.getAttribute('aria-label');
    if (label) return { text: label };
    if (table.caption?.id) return { id: table.caption.id };
    return { text: table.caption?.textContent?.trim() || undefined };
  }

  /** Whether the app left this attribute to the element: it wrote it, or nobody did. */
  private ownsOrLacks(attribute: RegionAttribute): boolean {
    return this.owned.has(attribute) || !this.hasAttribute(attribute);
  }

  /** Sets an attribute the app didn't write, and remembers it is the element's. */
  private own(attribute: RegionAttribute, value: string) {
    if (!this.ownsOrLacks(attribute)) return;
    if (this.getAttribute(attribute) !== value) this.setAttribute(attribute, value);
    this.owned.add(attribute);
  }

  /** Removes an attribute this element wrote. */
  private drop(attribute: RegionAttribute) {
    if (!this.owned.has(attribute)) return;
    this.removeAttribute(attribute);
    this.owned.delete(attribute);
  }
}

/** The events `gui-table` fires, with their types. */
export const GuiTableEvents = {
  'gui-select': fires<CustomEvent<RowPickDetail>>(),
};

declare global {
  interface HTMLElementTagNameMap {
    'gui-table': GuiTable;
  }
}

safeDefine('gui-table', GuiTable);
