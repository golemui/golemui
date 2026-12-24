import { html, type TemplateResult } from 'lit';
import { options } from '../support/elements';
import { realPress, takesRealInput } from '../support/real-input';

// WCAG 1.4.11: the boundary that shows where a control is needs 3:1 against the page. axe doesn't
// check it, so this measures the border of each control, in the light and the dark theme.

type Rgb = [number, number, number];

// Any CSS colour, oklab and color-mix() included, as sRGB laid over `under`.
const toRgb = (color: string, under: Rgb): Rgb => {
  const context = document.createElement('canvas').getContext('2d', {
    willReadFrequently: true,
  });
  if (!context) throw new Error('No 2D canvas to read colours with');
  context.fillStyle = `rgb(${under.join(' ')})`;
  context.fillRect(0, 0, 1, 1);
  context.fillStyle = color;
  context.fillRect(0, 0, 1, 1);
  const [r, g, b] = context.getImageData(0, 0, 1, 1).data;
  return [r, g, b];
};

const luminance = (rgb: Rgb) => {
  const [r, g, b] = rgb.map((value) => {
    const channel = value / 255;
    return channel <= 0.03928 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};

const contrast = (a: Rgb, b: Rgb) => {
  const [light, dark] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (light + 0.05) / (dark + 0.05);
};

/** Each control, and the part of it that draws its border. */
const controls: [string, TemplateResult, string, string?][] = [
  ['gui-textinput', html`<gui-textinput label="Name"></gui-textinput>`, 'input'],
  ['gui-select', html`<gui-select label="Color" .options=${options}></gui-select>`, 'select'],
  ['gui-checkbox', html`<gui-checkbox label="I agree"></gui-checkbox>`, 'input'],
  [
    'gui-checkbox-group',
    html`<gui-checkbox-group label="Colors" .options=${options}></gui-checkbox-group>`,
    'input',
  ],
  [
    'gui-radiogroup',
    html`<gui-radiogroup label="Color" .options=${options}></gui-radiogroup>`,
    'input',
  ],
  [
    'gui-radiogroup',
    html`<gui-radiogroup
      label="Color"
      appearance="segmented"
      .options=${options}
    ></gui-radiogroup>`,
    '.gui-widget--segmented',
  ],
  ['gui-number', html`<gui-number label="Age"></gui-number>`, '.gui-widget'],
  ['gui-range-date', html`<gui-range-date label="Trip"></gui-range-date>`, '.gui-range-date-input'],
  [
    'gui-range-time',
    html`<gui-range-time label="Shift"></gui-range-time>`,
    '.gui-range-time-input',
  ],
  [
    'gui-range-date-time',
    html`<gui-range-date-time label="Rental"></gui-range-date-time>`,
    '.gui-range-date-time-input',
  ],
  ['gui-otp', html`<gui-otp label="Code"></gui-otp>`, '.gui-otp__box'],
  ['gui-markdown', html`<gui-markdown label="Bio"></gui-markdown>`, '.gui-widget'],
  ['gui-toggle', html`<gui-toggle label="Notifications"></gui-toggle>`, '.gui-toggle--slider'],
  // The knob is all an unchecked toggle shows of its state.
  [
    'gui-toggle',
    html`<gui-toggle label="Notifications"></gui-toggle>`,
    '.gui-toggle--slider',
    '::before',
  ],
  [
    'gui-list',
    html`<gui-list label="Color" value-field="value" .items=${options}></gui-list>`,
    ':scope',
  ],
];

describe('control boundaries (WCAG 1.4.11)', () => {
  for (const theme of ['light', 'dark']) {
    describe(`${theme} theme`, () => {
      beforeEach(() => {
        cy.document().then(({ documentElement, body }) => {
          if (theme === 'dark') documentElement.setAttribute('data-theme', 'dark');
          body.style.backgroundColor = 'var(--gui-bg-default)';
        });
      });

      afterEach(() => {
        cy.document().then(({ documentElement, body }) => {
          documentElement.removeAttribute('data-theme');
          body.style.removeProperty('background-color');
        });
      });

      // The fill is all that tells the selected segment from the others.
      it('gui-radiogroup segmented: the selected segment reaches 3:1 against the others', () => {
        cy.mount(
          html`<gui-radiogroup
            label="Color"
            appearance="segmented"
            .options=${options}
            .value=${'red'}
          ></gui-radiogroup>`,
        );

        cy.get('gui-radiogroup .gui-widget--segmented').should(([group]) => {
          const page = toRgb(getComputedStyle(document.body).backgroundColor, [255, 255, 255]);
          const surface = toRgb(getComputedStyle(group).backgroundColor, page);
          const [selected, other] = Array.from(group.children);
          const fill = (label: Element) => toRgb(getComputedStyle(label).backgroundColor, surface);
          expect(contrast(fill(selected), fill(other)), 'selected against unselected').to.be.gte(3);
        });
      });

      // A badge's text is 12px, so it needs 4.5:1 against the badge's fill (WCAG 1.4.3), in
      // every variant.
      for (const variant of ['default', 'info', 'success', 'warning', 'error']) {
        it(`gui-badge ${variant}: the text reaches 4.5:1 against its fill`, () => {
          cy.mount(html`<gui-badge variant=${variant}>Paid</gui-badge>`);

          cy.get('gui-badge').should(([badge]) => {
            const page = toRgb(getComputedStyle(document.body).backgroundColor, [255, 255, 255]);
            const fill = toRgb(getComputedStyle(badge).backgroundColor, page);
            const text = toRgb(getComputedStyle(badge).color, fill);
            expect(contrast(text, fill), 'text against the badge').to.be.gte(4.5);
          });
        });
      }

      // The track shows where the bar is, and the fill how far the task has got. The bar draws
      // its fill in its text color.
      it('gui-progress: the track and the fill reach 3:1 against the page', () => {
        cy.mount(html`<gui-progress label="Uploading" value="40"></gui-progress>`);

        cy.get('gui-progress progress').should(([bar]) => {
          const page = toRgb(getComputedStyle(document.body).backgroundColor, [255, 255, 255]);
          const style = getComputedStyle(bar);
          expect(contrast(toRgb(style.backgroundColor, page), page), 'track').to.be.gte(3);
          expect(contrast(toRgb(style.color, page), page), 'fill').to.be.gte(3);
        });
      });

      // An empty star is an outline, and a picked one is filled: each is all that shows it.
      it('gui-rating: the empty outline and the filled star reach 3:1 against the page', () => {
        cy.mount(html`<gui-rating label="Service" .value=${2}></gui-rating>`);

        cy.get('gui-rating').should(([host]) => {
          const page = toRgb(getComputedStyle(document.body).backgroundColor, [255, 255, 255]);
          const [filled, empty] = [
            host.querySelector('.gui-rating__star--filled polygon')!,
            host.querySelector('.gui-rating__star:not(.gui-rating__star--filled) polygon')!,
          ].map((star) => getComputedStyle(star));
          expect(contrast(toRgb(filled.fill, page), page), 'filled star').to.be.gte(3);
          expect(contrast(toRgb(empty.stroke, page), page), 'empty outline').to.be.gte(3);
        });
      });

      // A series, or a slice, is told apart by its color alone, so each of the twelve the element
      // gives its renderer needs 3:1 against the page, and the axis labels, small text, 4.5:1.
      it('gui-chart: each series color reaches 3:1 against the page, and the text 4.5:1', () => {
        cy.mount(html`<gui-chart caption="Revenue"></gui-chart>`);

        cy.get('gui-chart .gui-chart').should(([figure]) => {
          const page = toRgb(getComputedStyle(document.body).backgroundColor, [255, 255, 255]);
          const style = getComputedStyle(figure);
          for (let index = 1; index <= 12; index++) {
            const color = style.getPropertyValue(`--_chart-color-${index}`).trim();
            expect(contrast(toRgb(color, page), page), `series ${index}`).to.be.gte(3);
          }
          const text = style.getPropertyValue('--_chart-text').trim();
          expect(contrast(toRgb(text, page), page), 'text').to.be.gte(4.5);
        });
      });

      // The glyph is all a spinner shows. It takes the color of the text it sits in: here, the
      // theme's text, as on a themed page.
      it('gui-spinner: the glyph reaches 3:1 against the page', () => {
        cy.mount(
          html`<p style="color: var(--gui-text-default)">
            <gui-spinner label="Loading results"></gui-spinner>
          </p>`,
        );

        cy.get('gui-spinner svg').should(([glyph]) => {
          const page = toRgb(getComputedStyle(document.body).backgroundColor, [255, 255, 255]);
          const color = toRgb(getComputedStyle(glyph).fill, page);
          expect(contrast(color, page), 'glyph against the page').to.be.gte(3);
        });
      });

      // The separators tell the items of the trail apart, and the focus ring shows where focus is:
      // both need 3:1 against the page. axe checks the text.
      it('gui-breadcrumb: the separator and the focus ring reach 3:1 against the page', () => {
        cy.mount(
          html`<gui-breadcrumb>
            <nav aria-label="Breadcrumb">
              <ol>
                <li><button type="button">Orders</button></li>
                <li><span aria-current="page">A-1042</span></li>
              </ol>
            </nav>
          </gui-breadcrumb>`,
        );

        cy.get('gui-breadcrumb li')
          .eq(1)
          .should(([item]) => {
            const page = toRgb(getComputedStyle(document.body).backgroundColor, [255, 255, 255]);
            const mark = toRgb(getComputedStyle(item, '::before').backgroundColor, page);
            expect(contrast(mark, page), 'separator against the page').to.be.gte(3);
          });
        cy.get('gui-breadcrumb button').focus();
        cy.get('gui-breadcrumb button').should(([button]) => {
          const page = toRgb(getComputedStyle(document.body).backgroundColor, [255, 255, 255]);
          expect(getComputedStyle(button).outlineStyle, 'focus ring').to.equal('solid');
          const ring = toRgb(getComputedStyle(button).outlineColor, page);
          expect(contrast(ring, page), 'focus ring against the page').to.be.gte(3);
        });
      });

      // The current page is shown by its tint and its color, and the focus ring shows where focus
      // is: the current item's text needs 4.5:1 against its tint, the ring 3:1 against the page,
      // and a group's caret, its only sign that it opens, 3:1.
      it('gui-menu: the current item, the caret and the focus ring reach their contrast', () => {
        cy.mount(
          html`<gui-menu>
            <nav aria-label="Main">
              <ul>
                <li><button type="button" aria-current="page">Home</button></li>
                <li>
                  <button type="button" aria-expanded="false" aria-controls="contrast-more">
                    More
                  </button>
                  <ul id="contrast-more" hidden>
                    <li><button type="button">Help</button></li>
                  </ul>
                </li>
              </ul>
            </nav>
          </gui-menu>`,
        );

        const page = () => toRgb(getComputedStyle(document.body).backgroundColor, [255, 255, 255]);
        cy.get('gui-menu [aria-current]').should(([current]) => {
          const tint = toRgb(getComputedStyle(current).backgroundColor, page());
          const text = toRgb(getComputedStyle(current).color, tint);
          expect(contrast(text, tint), 'current item text against its tint').to.be.gte(4.5);
        });
        cy.contains('gui-menu button', 'More').should(([group]) => {
          const caret = toRgb(getComputedStyle(group, '::after').backgroundColor, page());
          expect(contrast(caret, page()), 'caret against the page').to.be.gte(3);
        });
        cy.contains('gui-menu button', 'More').focus();
        cy.contains('gui-menu button', 'More').should(([group]) => {
          expect(getComputedStyle(group).outlineStyle, 'focus ring').to.equal('solid');
          const ring = toRgb(getComputedStyle(group).outlineColor, page());
          expect(contrast(ring, page()), 'focus ring against the page').to.be.gte(3);
        });
      });

      // The toggle of a collapsed sidebar is its three bars alone: they need 3:1 against the page,
      // and so does its focus ring.
      it('gui-sidebar: the toggle and its focus ring reach 3:1 against the page', () => {
        cy.mount(
          html`<gui-sidebar style="inline-size: 400px">
            <button
              type="button"
              class="gui-sidebar__toggle"
              popovertarget="contrast-nav"
              aria-label="Open menu"
            ></button>
            <aside class="gui-sidebar__side" id="contrast-nav" popover aria-label="Main"></aside>
            <div class="gui-sidebar__main"></div>
          </gui-sidebar>`,
        );

        const page = () => toRgb(getComputedStyle(document.body).backgroundColor, [255, 255, 255]);
        cy.get('.gui-sidebar__toggle').should(([toggle]) => {
          const bars = toRgb(getComputedStyle(toggle).color, page());
          expect(contrast(bars, page()), 'bars against the page').to.be.gte(3);
        });
        cy.get('.gui-sidebar__toggle').focus();
        cy.get('.gui-sidebar__toggle').should(([toggle]) => {
          expect(getComputedStyle(toggle).outlineStyle, 'focus ring').to.equal('solid');
          const ring = toRgb(getComputedStyle(toggle).outlineColor, page());
          expect(contrast(ring, page()), 'focus ring against the page').to.be.gte(3);
        });
      });

      // A card's border and fill only group its parts: WCAG 1.4.11 asks nothing of them. The text
      // on them needs 4.5:1, and the filled card's tint is darker than the page.
      for (const variant of ['outlined', 'elevated', 'filled']) {
        it(`.gui-card ${variant}: the title and the subtitle reach 4.5:1 against its fill`, () => {
          cy.mount(
            html`<div class="gui-card gui-card--${variant}">
              <div class="gui-card__header">
                <h3 class="gui-card__title">Pro</h3>
                <p class="gui-card__subtitle">For teams up to 20</p>
              </div>
            </div>`,
          );

          cy.get('.gui-card').should(([card]) => {
            const page = toRgb(getComputedStyle(document.body).backgroundColor, [255, 255, 255]);
            const fill = toRgb(getComputedStyle(card).backgroundColor, page);
            for (const part of ['title', 'subtitle']) {
              const el = card.querySelector(`.gui-card__${part}`) as Element;
              const text = toRgb(getComputedStyle(el).color, fill);
              expect(contrast(text, fill), `${part} against the card`).to.be.gte(4.5);
            }
          });
        });
      }

      // A link that looks like a button shows where it is by its fill or its border, and the focus
      // ring of each look shows where focus is: each needs 3:1 against the page. axe checks the
      // text.
      it('gui-link: the fill, the border and the focus ring reach 3:1 against the page', () => {
        cy.mount(
          html`<p><gui-link label="Docs" href="#docs"></gui-link></p>
            <p><gui-link label="Start" href="#start" variant="button"></gui-link></p>
            <p><gui-link label="Plans" href="#plans" variant="outlined"></gui-link></p>`,
        );

        const page = () => toRgb(getComputedStyle(document.body).backgroundColor, [255, 255, 255]);
        cy.get('gui-link a.gui-link--button').should(([link]) => {
          const fill = toRgb(getComputedStyle(link).backgroundColor, page());
          expect(contrast(fill, page()), 'fill against the page').to.be.gte(3);
        });
        cy.get('gui-link a.gui-link--outlined').should(([link]) => {
          const border = toRgb(getComputedStyle(link).borderTopColor, page());
          expect(contrast(border, page()), 'border against the page').to.be.gte(3);
        });
        for (const variant of ['inline', 'button', 'outlined']) {
          cy.get(`gui-link a.gui-link--${variant}`).focus();
          cy.get(`gui-link a.gui-link--${variant}`).should(([link]) => {
            expect(getComputedStyle(link).outlineStyle, `${variant} focus ring`).to.equal('solid');
            const ring = toRgb(getComputedStyle(link).outlineColor, page());
            expect(contrast(ring, page()), `${variant} focus ring against the page`).to.be.gte(3);
          });
        }
      });

      // The header row's text is the column's name: it needs 4.5:1 against the row's tint. The cell
      // borders only decorate: the header cells and the alignment show the table's structure, so
      // WCAG 1.4.11 asks nothing of them. The focus ring of a scrollable table shows where focus is.
      it('gui-table: the header text reaches 4.5:1, and the focus ring 3:1 against the page', () => {
        cy.mount(
          html`<div style="inline-size: 120px">
            <gui-table>
              <table>
                <caption>
                  Open orders
                </caption>
                <thead>
                  <tr>
                    <th scope="col">Order</th>
                  </tr>
                </thead>
                <tbody>
                  <tr>
                    <td style="white-space: nowrap">A-1042 with a long note</td>
                  </tr>
                </tbody>
              </table>
            </gui-table>
          </div>`,
        );

        cy.get('gui-table th').should(([header]) => {
          const page = toRgb(getComputedStyle(document.body).backgroundColor, [255, 255, 255]);
          const tint = toRgb(getComputedStyle(header).backgroundColor, page);
          const text = toRgb(getComputedStyle(header).color, tint);
          expect(contrast(text, tint), 'header text against its row').to.be.gte(4.5);
        });
        cy.get('gui-table').should('have.attr', 'tabindex', '0').focus();
        cy.get('gui-table').should(([table]) => {
          const page = toRgb(getComputedStyle(document.body).backgroundColor, [255, 255, 255]);
          const ring = toRgb(getComputedStyle(table).outlineColor, page);
          expect(contrast(ring, page), 'focus ring against the page').to.be.gte(3);
        });
      });

      // The ring of a row that the user can pick sits inside the row, against the page.
      it('gui-table: the focus ring of a row reaches 3:1 against the page', function () {
        if (!takesRealInput()) this.skip();
        cy.mount(
          html`<button id="before">Before</button>
            <gui-table .rows=${[{ id: 'A-1042' }]}>
              <table>
                <caption>
                  Open orders
                </caption>
                <tbody>
                  <tr>
                    <td>A-1042</td>
                  </tr>
                </tbody>
              </table>
            </gui-table>`,
        );

        cy.get('#before').focus();
        realPress('Tab');
        cy.get('gui-table tbody tr')
          .should('have.focus')
          .should(([row]) => {
            const page = toRgb(getComputedStyle(document.body).backgroundColor, [255, 255, 255]);
            const { outlineStyle, outlineColor } = getComputedStyle(row);
            expect(outlineStyle).to.equal('solid');
            expect(contrast(toRgb(outlineColor, page), page), 'ring against the page').to.be.gte(3);
          });
      });

      // A pill's text is 12px, so it needs 4.5:1 against the pill's fill (WCAG 1.4.3), and its
      // remove icon, its only control, takes the same color.
      it('gui-tags: the pill text reaches 4.5:1 against its fill, and the icon matches it', () => {
        cy.mount(html`<gui-tags label="Tags" value='["lit"]'></gui-tags>`);

        cy.get('gui-tags .gui-pills__pill-remove').should(([icon]) => {
          const pill = icon.closest('.gui-pills__pill') as HTMLElement;
          const page = toRgb(getComputedStyle(document.body).backgroundColor, [255, 255, 255]);
          const fill = toRgb(getComputedStyle(pill).backgroundColor, page);
          const text = toRgb(getComputedStyle(pill).color, fill);
          expect(contrast(text, fill), 'text against the pill').to.be.gte(4.5);
          expect(toRgb(getComputedStyle(icon).color, fill), 'icon in the text color').to.deep.equal(
            text,
          );
        });
      });

      // The rail shows where a slider is, and the fill where its value is: the thumb's ring has the
      // fill's colour.
      it('gui-slider: the rail and the fill reach 3:1 against the page', () => {
        cy.mount(html`<gui-slider label="Volume" .value=${50}></gui-slider>`);

        cy.get('gui-slider').should(([host]) => {
          const page = toRgb(getComputedStyle(document.body).backgroundColor, [255, 255, 255]);
          for (const part of ['.gui-slider__rail', '.gui-slider__fill']) {
            const color = getComputedStyle(host.querySelector(part)!).backgroundColor;
            expect(contrast(toRgb(color, page), page), `${part} against the page`).to.be.gte(3);
          }
        });
      });

      it('gui-range-calendar: the ends of the range reach 3:1 against the page', () => {
        cy.mount(
          html`<gui-range-calendar
            label="Trip"
            .value=${{ start: '2026-03-02', end: '2026-03-06' }}
          ></gui-range-calendar>`,
        );

        cy.get('gui-range-calendar').should(([host]) => {
          const page = toRgb(getComputedStyle(document.body).backgroundColor, [255, 255, 255]);
          for (const part of ['.range-start', '.range-end']) {
            const end = host.querySelector(part);
            expect(end, part).not.to.equal(null);
            if (!end) return;
            const color = getComputedStyle(end).backgroundColor;
            expect(contrast(toRgb(color, page), page), `${part} against the page`).to.be.gte(3);
          }
        });
      });

      for (const [tag, template, part, pseudo] of controls) {
        it(`${tag}${pseudo ? ` ${pseudo}` : ''} reaches 3:1 against the page`, () => {
          cy.mount(template);

          cy.get(tag).should(([host]) => {
            const element = part === ':scope' ? host : host.querySelector(part);
            expect(element, `${tag} ${part}`).not.to.equal(null);
            if (!element) return;
            const page = toRgb(getComputedStyle(document.body).backgroundColor, [255, 255, 255]);
            const style = getComputedStyle(element, pseudo);
            const color = pseudo === '::before' ? style.backgroundColor : style.borderTopColor;
            const ratio = contrast(toRgb(color, page), page);
            expect(ratio, `${tag} ${part}${pseudo ?? ''} border against the page`).to.be.gte(3);
          });
        });
      }
    });
  }
});
