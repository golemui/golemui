import { html, type TemplateResult } from 'lit';
import {
  realClick,
  realHover,
  realMouseDown,
  realMouseUp,
  realPress,
  takesRealInput,
} from '../support/real-input';

const element = () => cy.get('gui-table');

/** A table of orders. `wide` makes its cells long enough to overflow a 240px container. */
const orders = ({
  caption = html`<caption>
    Open orders
  </caption>`,
  wide = false,
  rows = 2,
}: { caption?: TemplateResult | null; wide?: boolean; rows?: number } = {}) => {
  const filler = wide ? ' with a long note that does not wrap' : '';
  return html`<table>
    ${caption}
    <thead>
      <tr>
        <th scope="col">Order</th>
        <th scope="col" class="gui-table__cell--end">Total</th>
      </tr>
    </thead>
    <tbody>
      ${Array.from(
        { length: rows },
        (_, row) =>
          html`<tr>
            <td style="white-space: nowrap">A-104${row}${filler}</td>
            <td class="gui-table__cell--end">1,280.50</td>
          </tr>`,
      )}
    </tbody>
  </table>`;
};

/** A container of a given width, around the table. */
const inBox = (width: number, content: TemplateResult, dir = 'ltr') =>
  html`<div id="box" dir=${dir} style="inline-size: ${width}px">
    <gui-table>${content}</gui-table>
  </div>`;

/** Asserts, retrying, the element's attributes: a value, or null for one it must not have. */
const expectAttributes = (expected: Record<string, string | null>) =>
  element().should(([el]) => {
    for (const [attribute, value] of Object.entries(expected)) {
      expect(el.getAttribute(attribute), attribute).to.equal(value);
    }
  });

const expectNotRegion = () =>
  expectAttributes({ tabindex: null, role: null, 'aria-label': null, 'aria-labelledby': null });

describe('gui-table', () => {
  describe('a table that fits', () => {
    it('adds no tab stop, no role and no name', () => {
      cy.mount(inBox(600, orders()));

      cy.get('gui-table table').should(([table]) =>
        expect(table.getBoundingClientRect().width).to.equal(600),
      );
      expectNotRegion();
    });

    it('aligns cells by class, and centers the empty row', () => {
      cy.mount(
        inBox(
          600,
          html`<table>
            <caption>
              Open orders
            </caption>
            <tbody>
              <tr>
                <td class="gui-table__cell--end">1</td>
                <td class="gui-table__cell--center">2</td>
              </tr>
              <tr>
                <td class="gui-table__empty" colspan="2">No open orders</td>
              </tr>
            </tbody>
          </table>`,
        ),
      );

      cy.get('.gui-table__cell--end').should('have.css', 'text-align', 'end');
      cy.get('.gui-table__cell--center').should('have.css', 'text-align', 'center');
      cy.get('.gui-table__empty').should('have.css', 'text-align', 'center');
    });
  });

  describe('a table that overflows', () => {
    it('scrolls inside the element, never the page', () => {
      cy.mount(inBox(240, orders({ wide: true })));

      element().should(([el]) => {
        expect(el.scrollWidth).to.be.greaterThan(el.clientWidth);
        expect(el.getBoundingClientRect().width).to.equal(240);
      });
      cy.document().should((doc) =>
        expect(doc.documentElement.scrollWidth).to.equal(doc.documentElement.clientWidth),
      );
    });

    it('becomes a focusable region named after its caption', () => {
      cy.mount(inBox(240, orders({ wide: true })));

      expectAttributes({
        tabindex: '0',
        role: 'region',
        'aria-label': 'Open orders',
        'aria-labelledby': null,
      });
    });

    it('is labelled by a caption with an id, or by the table label', () => {
      cy.mount(
        html`${inBox(
          240,
          orders({
            wide: true,
            caption: html`<caption id="orders-caption">
              Open orders
            </caption>`,
          }),
        )}`,
      );
      expectAttributes({ 'aria-labelledby': 'orders-caption', 'aria-label': null });

      cy.mount(
        html`<div style="inline-size: 240px">
          <gui-table>
            <table aria-label="Invoices">
              <tr>
                <td style="white-space: nowrap">A very long invoice line that does not wrap</td>
              </tr>
            </table>
          </gui-table>
        </div>`,
      );
      expectAttributes({ 'aria-label': 'Invoices' });
    });

    it('stops being a region when the table fits again, and becomes one when it grows', () => {
      cy.mount(inBox(240, orders({ wide: true })));
      expectAttributes({ role: 'region' });

      cy.get('#box').invoke('attr', 'style', 'inline-size: 900px');
      expectNotRegion();

      cy.get('gui-table td').first().invoke('text', 'A-1040 '.repeat(60));
      expectAttributes({ role: 'region' });
    });

    it('keeps the role, the name and the tab stop the app wrote, and never removes them', () => {
      cy.mount(
        html`<div id="box" style="inline-size: 240px">
          <gui-table role="group" aria-label="Orders, scrollable" tabindex="-1">
            ${orders({ wide: true })}
          </gui-table>
        </div>`,
      );

      expectAttributes({
        role: 'group',
        'aria-label': 'Orders, scrollable',
        tabindex: '-1',
        'aria-labelledby': null,
      });

      cy.get('#box').invoke('attr', 'style', 'inline-size: 900px');
      expectAttributes({ role: 'group', 'aria-label': 'Orders, scrollable', tabindex: '-1' });
    });

    it('keeps its caption in view, and within the region, while the table scrolls', () => {
      cy.mount(
        inBox(
          240,
          orders({
            wide: true,
            caption: html`<caption>
              Open orders this week, by customer and by total, newest first
            </caption>`,
          }),
        ),
      );

      element().should('have.attr', 'role', 'region').invoke('scrollLeft', 120);
      element().should(([el]) => {
        const region = el.getBoundingClientRect();
        const caption = (el.querySelector('caption') as HTMLElement).getBoundingClientRect();
        expect(caption.left).to.be.closeTo(region.left, 1);
        expect(caption.right).to.be.at.most(region.right + 1);
      });
    });

    it('sets the region width only while it overflows', () => {
      cy.mount(inBox(240, orders({ wide: true })));
      element().should(([el]) =>
        expect(el.style.getPropertyValue('--gui-table-region-width')).to.equal('240px'),
      );

      cy.get('#box').invoke('attr', 'style', 'inline-size: 900px');
      element().should('not.have.attr', 'style');
    });

    it('follows a caption that changes', () => {
      cy.mount(inBox(240, orders({ wide: true })));
      expectAttributes({ 'aria-label': 'Open orders' });

      cy.get('gui-table caption').invoke('text', 'Closed orders');
      expectAttributes({ 'aria-label': 'Closed orders' });
    });

    it('scrolls with the arrow keys once focused', function () {
      if (!takesRealInput()) this.skip();
      cy.mount(inBox(240, orders({ wide: true })));

      element().focus();
      realPress('ArrowRight');
      element().should(([el]) => expect(el.scrollLeft).to.be.greaterThan(0));
    });

    it('overflows and scrolls toward the start right to left too', function () {
      cy.mount(inBox(240, orders({ wide: true }), 'rtl'));
      expectAttributes({ role: 'region' });
      if (!takesRealInput()) return;

      element().focus();
      realPress('ArrowLeft');
      // Right to left, the scroll position runs from 0 at the start into negative numbers.
      element().should(([el]) => expect(el.scrollLeft).to.be.lessThan(0));
    });
  });

  describe('a table whose rows the user can pick', () => {
    const data = [{ id: 'A-1040' }, { id: 'A-1041' }, { id: 'A-1042' }];

    /** Mounts a table with `data` as its rows, and stubs a `gui-select` listener as `@select`. */
    const mountPickable = ({
      width = 600,
      wide = false,
      rows = data,
      content = orders({ rows: 3, wide }),
    }: {
      width?: number;
      wide?: boolean;
      rows?: typeof data;
      content?: TemplateResult;
    } = {}) => {
      const onSelect = cy.stub().as('select');
      cy.mount(
        html`<div style="inline-size: ${width}px">
          <button id="before">Before</button>
          <gui-table .rows=${rows} @gui-select=${(event: CustomEvent) => onSelect(event.detail)}
            >${content}</gui-table
          >
          <button id="after">After</button>
        </div>`,
      );
    };
    const row = (index: number) => cy.get('gui-table tbody tr').eq(index);
    /** Asserts, retrying, the `tabindex` of each body row. */
    const expectTabindexes = (expected: (string | null)[]) =>
      cy
        .get('gui-table tbody tr')
        .should(($rows) =>
          expect($rows.toArray().map((tr) => tr.getAttribute('tabindex'))).to.deep.equal(expected),
        );
    /** Asserts, retrying, the positions of the rows picked so far. */
    const expectPicked = (expected: number[]) =>
      cy
        .get<sinon.SinonStub>('@select')
        .should((select) =>
          expect(select.getCalls().map((call) => call.args[0].index)).to.deep.equal(expected),
        );

    it('makes the table a grid with one tab stop, its first row', () => {
      mountPickable();

      cy.get('gui-table table').should('have.attr', 'role', 'grid');
      expectTabindexes(['0', '-1', '-1']);
      expectNotRegion();
    });

    it('fires the object and the position of the row that the user clicks', () => {
      mountPickable();

      row(1).find('td').first().click();

      cy.get('@select').should('have.been.calledOnceWith', { row: data[1], index: 1 });
      // The object of the host, not a copy.
      cy.get<sinon.SinonStub>('@select').should((select) =>
        expect(select.firstCall.args[0].row).to.equal(data[1]),
      );
    });

    it('moves the focus with the arrows, Home and End, and stops at the ends', function () {
      if (!takesRealInput()) this.skip();
      mountPickable();

      cy.get('#before').focus();
      realPress('Tab');
      row(0).should('have.focus');
      realPress('ArrowUp');
      row(0).should('have.focus');
      realPress('ArrowDown');
      row(1).should('have.focus');
      expectTabindexes(['-1', '0', '-1']);
      realPress('End');
      row(2).should('have.focus');
      realPress('ArrowDown');
      row(2).should('have.focus');
      realPress('Home');
      row(0).should('have.focus');
      expectPicked([]);
    });

    it('leaves with Tab, and comes back to the last row', function () {
      if (!takesRealInput()) this.skip();
      mountPickable();

      cy.get('#before').focus();
      realPress('Tab');
      realPress('ArrowDown');
      row(1).should('have.focus');
      realPress('Tab');
      cy.get('#after').should('have.focus');
      cy.get('#before').focus();
      realPress('Tab');
      row(1).should('have.focus');
    });

    it('picks the row with the focus with Enter and with Space, once each', function () {
      if (!takesRealInput()) this.skip();
      mountPickable();

      row(1).focus();
      realPress('Enter');
      expectPicked([1]);
      realPress('Space');
      expectPicked([1, 1]);
    });

    it('ignores the repeats of a key held down', () => {
      mountPickable();

      // `force` sends the key to the row, as the focus does, and not to the cell at its center.
      row(1).trigger('keydown', { key: 'Enter', repeat: true, force: true });
      expectPicked([]);
      row(1).trigger('keydown', { key: 'Enter', force: true });
      expectPicked([1]);
    });

    it('picks nothing when a drag selects text', function () {
      if (!takesRealInput()) this.skip();
      mountPickable();

      row(1)
        .find('td')
        .first()
        .then(([cell]) => {
          const range = cell.ownerDocument.createRange();
          range.selectNodeContents(cell);
          const { left, right, top, height } = range.getBoundingClientRect();
          realMouseDown(left + 2, top + height / 2);
          realHover(right - 2, top + height / 2);
          realMouseUp(right - 2, top + height / 2);
        });
      cy.window().should((win) => expect(win.getSelection()?.toString()).to.not.equal(''));
      expectPicked([]);

      // Clear the selection with a click outside the table, and a click picks again.
      cy.window().then((win) => win.getSelection()?.removeAllRanges());
      row(1).then(([tr]) => {
        const { left, top, height } = tr.getBoundingClientRect();
        realClick(left + 4, top + height / 2);
      });
      expectPicked([1]);
    });

    it('picks nothing from the header, nor from a row with no data', () => {
      mountPickable({ rows: data.slice(0, 2) });

      expectTabindexes(['0', '-1', null]);
      cy.get('gui-table th').first().click();
      row(2).click();
      expectPicked([]);
    });

    it('leaves a control in a cell to itself', () => {
      mountPickable({
        content: html`<table>
          <caption>
            Open orders
          </caption>
          <tbody>
            <tr>
              <td>A-1040</td>
              <td><button id="print">Print</button></td>
            </tr>
          </tbody>
        </table>`,
      });

      cy.get('#print').click();
      cy.get('#print').trigger('keydown', { key: 'Enter' });
      expectPicked([]);
    });

    it('has one tab stop when it overflows, and scrolls from a row', function () {
      mountPickable({ width: 240, wide: true });

      expectAttributes({ role: 'region', 'aria-label': 'Open orders', tabindex: null });
      expectTabindexes(['0', '-1', '-1']);
      if (!takesRealInput()) return;

      row(0).focus();
      realPress('ArrowRight');
      element().should(([el]) => expect(el.scrollLeft).to.be.greaterThan(0));
    });

    describe('when the rows change while one has the focus', () => {
      /**
       * Leaves the first `length` rows, as a renderer does: the data, and the rows it draws. Then
       * runs `then`, in the same task.
       */
      const keepRows = (length: number, then?: () => void) =>
        element().then(([el]) => {
          (el as HTMLElement & { rows?: typeof data }).rows = data.slice(0, length);
          Array.from(el.querySelectorAll('tbody tr'))
            .slice(length)
            .forEach((tr) => tr.remove());
          then?.();
        });

      it('goes to the last row when there are fewer', () => {
        mountPickable();

        row(2).focus();
        keepRows(2);
        row(1).should('have.focus');
        expectTabindexes(['-1', '0']);
        expectPicked([]);
      });

      it('stays at the same position when a row before it goes', () => {
        mountPickable();

        row(1).focus();
        element().then(([el]) => {
          (el as HTMLElement & { rows?: typeof data }).rows = [data[0], data[2]];
          el.querySelectorAll('tbody tr')[1].remove();
        });
        row(1).should('contain.text', 'A-1042').and('have.focus');
        expectTabindexes(['-1', '0']);
      });

      it('takes no focus from the rest of the page', () => {
        mountPickable();

        row(2).focus();
        cy.get('#after').focus();
        keepRows(2);
        expectTabindexes(['-1', '0']);
        cy.get('#after').should('have.focus');
      });

      it('leaves the focus where the app sends it', () => {
        mountPickable();

        row(2).focus();
        keepRows(2, () => document.querySelector<HTMLElement>('#before')?.focus());
        expectTabindexes(['-1', '0']);
        cy.get('#before').should('have.focus');
      });
    });

    it('goes back to a plain table when it loses its rows', () => {
      mountPickable({ width: 240, wide: true });
      expectTabindexes(['0', '-1', '-1']);

      element().then(([el]) => {
        (el as HTMLElement & { rows?: typeof data }).rows = undefined;
      });
      expectTabindexes([null, null, null]);
      cy.get('gui-table table').should('not.have.attr', 'role');
      expectAttributes({ role: 'region', tabindex: '0' });
      row(0).click();
      expectPicked([]);
    });
  });

  describe('naming', () => {
    it('warns in development about a table with no caption and no label', () => {
      cy.window().then((win) => cy.spy(win.console, 'warn').as('warn'));
      cy.mount(inBox(600, orders({ caption: null })));

      cy.get('@warn').should(
        'have.been.calledWithMatch',
        /<gui-table> has a table with no <caption> and no aria-label/,
      );
    });

    it('does not warn about a captioned table', () => {
      cy.window().then((win) => cy.spy(win.console, 'warn').as('warn'));
      cy.mount(inBox(600, orders()));

      element().should('exist');
      cy.get('@warn').should('not.have.been.calledWithMatch', /<gui-table>/);
    });
  });
});
