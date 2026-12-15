import { html, nothing, type TemplateResult } from 'lit';

// `.gui-card`: classes, not an element. A box with optional media, header, body and footer parts.

/** A 3:2 picture, served from a blob so the spec needs no file. */
const picture = () =>
  URL.createObjectURL(
    new Blob(
      [
        '<svg xmlns="http://www.w3.org/2000/svg" width="300" height="200"><rect width="300" height="200" fill="teal"/></svg>',
      ],
      { type: 'image/svg+xml' },
    ),
  );

interface Parts {
  variant?: 'outlined' | 'elevated' | 'filled';
  media?: boolean;
  title?: string;
  subtitle?: string;
  body?: TemplateResult | string;
  footer?: boolean;
  id?: string;
}

/** A card with the parts asked for, in the markup the Forms widget renders. */
const card = ({ variant = 'outlined', media, title, subtitle, body, footer, id = 'card' }: Parts) =>
  html`<div class="gui-card gui-card--${variant}" id=${id}>
    ${media
      ? html`<div class="gui-card__media">
          <figure class="gui-image gui-image--ratio-16-9">
            <img src=${picture()} alt="Teal" />
          </figure>
        </div>`
      : nothing}
    ${title
      ? html`<div class="gui-card__header">
          <h3 class="gui-card__title">${title}</h3>
          ${subtitle ? html`<p class="gui-card__subtitle">${subtitle}</p>` : nothing}
        </div>`
      : nothing}
    ${body ? html`<div class="gui-card__body">${body}</div>` : nothing}
    ${footer
      ? html`<div class="gui-card__footer"><button type="button">Choose</button></div>`
      : nothing}
  </div>`;

const full = (variant: Parts['variant'] = 'outlined') =>
  card({
    variant,
    media: true,
    title: 'Pro',
    subtitle: 'For teams up to 20',
    body: 'Unlimited forms and SSO.',
    footer: true,
  });

const rect = (selector: string) =>
  (document.querySelector(selector) as Element).getBoundingClientRect();

describe('.gui-card', () => {
  beforeEach(() => cy.viewport(800, 800));

  describe('parts', () => {
    it('stacks media, header, body and footer in that order', () => {
      cy.mount(html`<div style="inline-size: 300px">${full()}</div>`);

      cy.get('#card').should(([el]) => {
        expect(Array.from(el.children, (child) => child.className)).to.deep.equal([
          'gui-card__media',
          'gui-card__header',
          'gui-card__body',
          'gui-card__footer',
        ]);
        const tops = Array.from(el.children, (child) => child.getBoundingClientRect().top);
        expect(tops).to.deep.equal([...tops].sort((a, b) => a - b));
      });
    });

    it('pads the header, the body and the footer, and the card itself not at all', () => {
      cy.mount(html`<div style="inline-size: 300px">${full()}</div>`);

      cy.get('#card').should('have.css', 'padding', '0px');
      for (const part of ['header', 'body', 'footer']) {
        cy.get(`.gui-card__${part}`).should(([el]) => {
          const style = getComputedStyle(el);
          expect([style.paddingInlineStart, style.paddingInlineEnd], part).to.deep.equal([
            '16px',
            '16px',
          ]);
        });
      }
      cy.get('.gui-card__media').should('have.css', 'padding', '0px');
    });

    it('leaves the same space on every edge of a card with only a body', () => {
      cy.mount(html`<div style="inline-size: 300px">${card({ body: 'Only a body.' })}</div>`);

      cy.get('#card > *').should('have.length', 1);
      cy.get('.gui-card__body').should(([body]) => {
        const style = getComputedStyle(body);
        expect([
          style.paddingBlockStart,
          style.paddingInlineEnd,
          style.paddingBlockEnd,
          style.paddingInlineStart,
        ]).to.deep.equal(['16px', '16px', '16px', '16px']);
      });
    });

    it('opens with the header, padded above, when there is no media', () => {
      cy.mount(
        html`<div style="inline-size: 300px">
          ${card({ title: 'Pro', body: 'Text.', footer: true })}
        </div>`,
      );

      cy.get('.gui-card__header').should('have.css', 'padding-block-start', '16px');
      cy.get('.gui-card__footer').should('have.css', 'padding-block-end', '16px');
      cy.get('.gui-card__body').should(([body]) => {
        expect(getComputedStyle(body).paddingBlockStart).to.equal('0px');
        expect(getComputedStyle(body).paddingBlockEnd).to.equal('0px');
      });
    });

    it('leaves as much space below the media as on the other edges', () => {
      cy.mount(html`<div style="inline-size: 300px">${full()}</div>`);

      cy.get('.gui-card__title').should(([title]) => {
        const space = title.getBoundingClientRect().top - rect('.gui-card__media').bottom;
        expect(space).to.be.closeTo(16, 0.5);
      });
    });

    it('shows a title without a subtitle, and a footer without a body', () => {
      cy.mount(html`<div style="inline-size: 300px">${card({ title: 'Pro', footer: true })}</div>`);

      cy.get('.gui-card__subtitle').should('not.exist');
      cy.get('.gui-card__body').should('not.exist');
      cy.get('.gui-card__footer button').should('be.visible');
    });

    it('rounds all the corners of a card with only media', () => {
      cy.mount(html`<div style="inline-size: 300px">${card({ media: true })}</div>`);

      cy.get('.gui-card__media').should(([media]) => {
        const style = getComputedStyle(media);
        expect([style.borderStartStartRadius, style.borderEndEndRadius]).to.deep.equal([
          '8px',
          '8px',
        ]);
        expect(media.getBoundingClientRect().height).to.be.closeTo(rect('#card').height, 0.5);
      });
    });
  });

  describe('variants', () => {
    beforeEach(() => {
      cy.mount(
        html`<div style="display: grid; gap: 16px; inline-size: 300px">
          ${(['outlined', 'elevated', 'filled'] as const).map((variant) =>
            card({ variant, id: variant, title: variant, body: 'Text.' }),
          )}
        </div>`,
      );
    });

    it('outlined: a 1px border in the default border color, on the surface', () => {
      cy.get('#outlined').should(([el]) => {
        const style = getComputedStyle(el);
        expect(style.borderTopWidth).to.equal('1px');
        expect(style.borderTopStyle).to.equal('solid');
        expect(style.boxShadow).to.equal('none');
        const probe = document.createElement('div');
        probe.style.color = 'var(--gui-border-default)';
        document.body.append(probe);
        expect(style.borderTopColor).to.equal(getComputedStyle(probe).color);
        probe.remove();
      });
    });

    it('elevated: a shadow and no visible border', () => {
      cy.get('#elevated').should(([el]) => {
        const style = getComputedStyle(el);
        expect(style.boxShadow).not.to.equal('none');
        expect(style.borderTopColor).to.equal('rgba(0, 0, 0, 0)');
      });
    });

    it('filled: a fill unlike the surface, and no border or shadow', () => {
      cy.get('#filled').should(([el]) => {
        const style = getComputedStyle(el);
        expect(style.borderTopColor).to.equal('rgba(0, 0, 0, 0)');
        expect(style.boxShadow).to.equal('none');
        expect(style.backgroundColor).not.to.equal(
          getComputedStyle(document.getElementById('outlined') as Element).backgroundColor,
        );
      });
    });

    it('takes its tokens', () => {
      cy.mount(
        html`<div
          style="--gui-card-padding: 4px; --gui-card-radius: 2px; --gui-card-border-color: rgb(255, 0, 0); --gui-card-bg: rgb(0, 0, 255); --gui-card-gap: 0px; inline-size: 300px"
        >
          ${card({ title: 'Tokens', body: 'Text.' })}
        </div>`,
      );

      cy.get('#card').should(([el]) => {
        const style = getComputedStyle(el);
        expect(style.borderTopColor).to.equal('rgb(255, 0, 0)');
        expect(style.backgroundColor).to.equal('rgb(0, 0, 255)');
        expect(style.borderTopLeftRadius).to.equal('2px');
        expect(style.rowGap).to.equal('0px');
      });
      cy.get('.gui-card__header').should('have.css', 'padding-inline-start', '4px');
    });
  });

  it('gives an h2 and an h5 title the same look', () => {
    cy.mount(
      html`<div class="gui-card">
          <div class="gui-card__header"><h2 class="gui-card__title">A</h2></div>
        </div>
        <div class="gui-card">
          <div class="gui-card__header"><h5 class="gui-card__title">B</h5></div>
        </div>`,
    );

    cy.get('h2.gui-card__title').should(([h2]) => {
      const h5 = document.querySelector('h5.gui-card__title') as Element;
      for (const style of ['fontSize', 'fontWeight', 'lineHeight', 'marginTop'] as const) {
        expect(getComputedStyle(h2)[style], style).to.equal(getComputedStyle(h5)[style]);
      }
    });
  });

  it('lines up the footers of cards with bodies of different height in a grid row', () => {
    cy.mount(
      html`<div class="gui-grid gui-grid--row" style="inline-size: 700px">
        ${['Short.', 'A much longer body. '.repeat(12)].map(
          (body, index) =>
            html`<div class="gui-grid__cell">
              ${card({
                id: `card-${index}`,
                title: 'Plan',
                body: html`<p>${body}</p>`,
                footer: true,
              })}
            </div>`,
        )}
      </div>`,
    );

    cy.get('#card-1 .gui-card__body p').should(([text]) => {
      // The text of one body is taller; the bodies themselves grow to the same height.
      expect(text.getBoundingClientRect().height).to.be.greaterThan(
        rect('#card-0 .gui-card__body p').height + 40,
      );
      expect(rect('#card-0 .gui-card__footer').top).to.be.closeTo(
        rect('#card-1 .gui-card__footer').top,
        0.5,
      );
      expect(rect('#card-0').height).to.be.closeTo(rect('#card-1').height, 0.5);
    });
  });

  for (const dir of ['ltr', 'rtl']) {
    it(`runs the media edge to edge, over the border (${dir})`, () => {
      cy.mount(html`<div dir=${dir} style="inline-size: 300px">${full()}</div>`);

      cy.get('.gui-card__media img').should(([img]) => {
        const image = img.getBoundingClientRect();
        const box = rect('#card');
        expect(image.width).to.be.closeTo(box.width, 0.5);
        expect(image.left).to.be.closeTo(box.left, 0.5);
        expect(image.top).to.be.closeTo(box.top, 0.5);
        expect(getComputedStyle(img).borderRadius).to.equal('0px');
      });
      cy.get('.gui-card__media').should(([media]) => {
        const style = getComputedStyle(media);
        expect(style.overflow).to.equal('hidden');
        expect([style.borderTopLeftRadius, style.borderTopRightRadius]).to.deep.equal([
          '8px',
          '8px',
        ]);
        expect([style.borderBottomLeftRadius, style.borderBottomRightRadius]).to.deep.equal([
          '0px',
          '0px',
        ]);
      });
    });
  }

  it('starts its text at the inline start in RTL', () => {
    cy.mount(html`<div dir="rtl" style="inline-size: 300px">${full()}</div>`);

    cy.get('.gui-card__title').should(([title]) => {
      const range = document.createRange();
      range.selectNodeContents(title);
      const text = range.getBoundingClientRect();
      // 1px border and 16px padding from the right edge.
      expect(rect('#card').right - text.right).to.be.closeTo(17, 1);
    });
  });

  it('fits a 320px wide screen, wrapping a long title', () => {
    cy.viewport(320, 640);
    cy.mount(
      html`<div style="padding: 8px">
        ${card({
          media: true,
          title: 'Averyveryverylongwordwithnobreaksthatwouldoverflowthecard',
          subtitle: 'Anotherveryverylongwordwithnobreaksinthesubtitle',
          body: 'Text.',
          footer: true,
        })}
      </div>`,
    );

    cy.get('#card').should(([el]) => {
      expect(el.getBoundingClientRect().right).to.be.at.most(312);
      expect(document.documentElement.scrollWidth).to.be.at.most(320);
      expect(rect('.gui-card__title').right).to.be.at.most(el.getBoundingClientRect().right);
    });
  });
});
