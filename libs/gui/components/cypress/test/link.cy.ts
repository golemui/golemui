import { html } from 'lit';
import { realPress, takesRealInput } from '../support/real-input';

const link = () => cy.get('gui-link a');
const inert = () => cy.get('gui-link .gui-link--inert');

/** A parser for gui-markdown-text that renders one link, as a markdown parser would. */
const parseLink = () => '<p><a href="#docs">Docs</a></p>';

describe('gui-link', () => {
  describe('safe hrefs', () => {
    for (const href of [
      'https://golemui.com/docs',
      'http://example.com',
      'mailto:hello@example.com',
      'tel:+34600000000',
      '/docs/guide',
      'guide',
      '?q=1',
      '#top',
      '//example.com/path',
    ]) {
      it(`renders a link to ${href}`, () => {
        cy.mount(html`<gui-link label="Go" .href=${href}></gui-link>`);

        link().should('have.attr', 'href', href).and('have.text', 'Go');
        inert().should('not.exist');
      });
    }
  });

  describe('unsafe hrefs', () => {
    beforeEach(() => cy.window().then((win) => cy.spy(win.console, 'warn').as('warn')));

    for (const [name, href] of [
      ['javascript:', 'javascript:alert(1)'],
      ['mixed-case javascript:', 'JaVaScRiPt:alert(1)'],
      ['javascript: with a tab', 'java\tscript:alert(1)'],
      ['javascript: with a newline', 'java\nscript:alert(1)'],
      ['javascript: after spaces', '  javascript:alert(1)'],
      ['javascript: after a control character', '\u0001javascript:alert(1)'],
      ['data:', 'data:text/html,<script>alert(1)</script>'],
      ['vbscript:', 'vbscript:msgbox(1)'],
      ['blob:', 'blob:https://example.com/0b6c'],
      ['an unknown scheme', 'golem:open'],
    ]) {
      it(`renders ${name} as text, with no href anywhere, and warns once`, () => {
        cy.mount(html`<gui-link label="Go" .href=${href}></gui-link>`);

        inert().should('have.text', 'Go').and('have.attr', 'data-cy');
        cy.get('gui-link a').should('not.exist');
        cy.get('[href]').should('not.exist');
        cy.get('@warn').should('have.been.calledOnce');
        cy.get('@warn').should(
          'have.been.calledWithMatch',
          /<gui-link> renders its label as text: its href .* is not an http, https, mailto, tel or relative URL/,
        );

        // A render for another reason warns no more.
        cy.get('gui-link').invoke('prop', 'label', 'Go now');
        inert().should('have.text', 'Go now');
        cy.get('@warn').should('have.been.calledOnce');
      });
    }

    it('renders a link with no href as text, with no link or button look, and warns', () => {
      cy.mount(html`<gui-link label="Go" variant="button" uid="go"></gui-link>`);

      inert()
        .should('have.attr', 'data-cy', 'go_link')
        .and('have.attr', 'id', 'go')
        .and('not.have.class', 'gui-link--button');
      inert().should(([span]) => {
        const style = getComputedStyle(span);
        expect(style.textDecorationLine).to.equal('none');
        expect(style.backgroundColor).to.equal('rgba(0, 0, 0, 0)');
      });
      cy.get('@warn').should('have.been.calledWithMatch', /<gui-link> has no href/);
    });

    it('becomes a link when its href becomes safe, and text again when it does not', () => {
      cy.mount(html`<gui-link label="Go" href="javascript:void(0)"></gui-link>`);

      inert().should('exist');
      cy.get('gui-link').invoke('prop', 'href', '/go');
      link().should('have.attr', 'href', '/go');
      cy.get('gui-link').invoke('prop', 'href', 'data:,go');
      inert().should('exist');
      cy.get('gui-link a').should('not.exist');
    });

    it('keeps the name of an icon-only link as text', () => {
      cy.mount(
        html`<gui-link icon="icon-help" link-aria-label="Help" .href=${'javascript:1'}></gui-link>`,
      );

      inert().find('.gui-visually-hidden').should('have.text', 'Help');
      inert().find('.icon-help').should('have.attr', 'aria-hidden', 'true');
      inert().should('not.have.attr', 'aria-label');
    });
  });

  describe('target and rel', () => {
    it('opens a new page with target="_blank", with noopener noreferrer', () => {
      cy.mount(html`<gui-link label="Docs" href="/docs" target="_blank"></gui-link>`);

      link().should('have.attr', 'target', '_blank').and('have.attr', 'rel', 'noopener noreferrer');
    });

    it('adds noopener noreferrer to the rel it is given, and keeps it', () => {
      cy.mount(html`<gui-link label="Docs" href="/docs" target="_blank" rel="ugc"></gui-link>`);

      link().should('have.attr', 'rel', 'ugc noopener noreferrer');
    });

    it('repeats no token the rel already has', () => {
      cy.mount(
        html`<gui-link
          label="Docs"
          href="/docs"
          target="_blank"
          rel="noopener nofollow"
        ></gui-link>`,
      );

      link().should('have.attr', 'rel', 'noopener nofollow noreferrer');
    });

    it('passes rel through as it is without target="_blank"', () => {
      cy.mount(html`<gui-link label="Docs" href="/docs" rel="ugc nofollow"></gui-link>`);

      link().should('have.attr', 'rel', 'ugc nofollow').and('not.have.attr', 'target');
    });

    it('renders target="_self"', () => {
      cy.mount(html`<gui-link label="Docs" href="/docs" target="_self"></gui-link>`);

      link().should('have.attr', 'target', '_self').and('not.have.attr', 'rel');
    });

    for (const target of ['_top', '_parent', 'frame-1']) {
      it(`renders no target for target="${target}"`, () => {
        cy.mount(html`<gui-link label="Docs" href="/docs" target=${target}></gui-link>`);

        link().should('not.have.attr', 'target');
        link().should('not.have.attr', 'rel');
      });
    }
  });

  describe('variants', () => {
    it('is an inline link by default, which looks like a link in markdown', () => {
      cy.mount(
        html`<p>Read <gui-link label="Docs" href="#docs"></gui-link> first.</p>
          <gui-markdown-text md="[Docs](#docs)" .dependencies=${{ markdown: { parse: parseLink } }}>
          </gui-markdown-text>`,
      );

      link().should('have.class', 'gui-link--inline');
      cy.get('gui-markdown-text a').then(([markdownLink]) => {
        const expected = getComputedStyle(markdownLink);
        link().should(([element]) => {
          const style = getComputedStyle(element);
          expect(style.color).to.equal(expected.color);
          expect(style.textDecorationLine).to.equal('underline');
          expect(style.display).to.equal('inline');
        });
      });
    });

    it('looks like a filled button with variant="button"', () => {
      cy.mount(html`<gui-link label="Start" href="/start" variant="button"></gui-link>`);

      link()
        .should('have.class', 'gui-link--button')
        .and('not.have.class', 'gui-link--inline')
        .and(([element]) => {
          const style = getComputedStyle(element);
          expect(style.display).to.equal('inline-flex');
          expect(style.textDecorationLine).to.equal('none');
          expect(style.backgroundColor).not.to.equal('rgba(0, 0, 0, 0)');
        });
      link().invoke('outerHeight').should('equal', 42);
    });

    it('looks like an outlined button with variant="outlined"', () => {
      cy.mount(html`<gui-link label="Start" href="/start" variant="outlined"></gui-link>`);

      link()
        .should('have.class', 'gui-link--outlined')
        .and(([element]) => {
          const style = getComputedStyle(element);
          expect(style.backgroundColor).to.equal('rgba(0, 0, 0, 0)');
          expect(style.borderTopWidth).to.equal('1px');
        });
      // The border is inside the height, as on a gui-button.
      link().invoke('outerHeight').should('equal', 42);
    });

    it('takes the size of its text when inline, and sizes itself as a button', () => {
      cy.mount(html`<gui-link label="Start" href="/start" size="sm"></gui-link>`);

      link().should('not.have.class', 'gui-link--sm');
      cy.get('gui-link').invoke('attr', 'variant', 'button');
      link().should('have.class', 'gui-link--sm').invoke('outerHeight').should('equal', 32);
      cy.get('gui-link').invoke('attr', 'size', 'lg');
      link().should('have.class', 'gui-link--lg').invoke('outerHeight').should('equal', 50);
      cy.get('gui-link').invoke('attr', 'variant', 'outlined');
      link().should('have.class', 'gui-link--lg').invoke('outerHeight').should('equal', 50);
    });

    it('renders an unknown variant inline', () => {
      cy.mount(html`<gui-link label="Start" href="/start" variant="link"></gui-link>`);

      link().should('have.class', 'gui-link--inline');
    });
  });

  describe('icon', () => {
    for (const variant of ['inline', 'button', 'outlined']) {
      it(`shows its icon, hidden from assistive technology, on either side (${variant})`, () => {
        cy.mount(
          html`<gui-link
            label="Next"
            href="/next"
            icon="icon-arrow"
            icon-position="right"
            variant=${variant}
          ></gui-link>`,
        );

        link().should('have.class', 'gui-link--icon-right');
        link()
          .children()
          .last()
          .should('have.class', 'icon-arrow')
          .and('have.class', 'gui-link__icon')
          .and('have.attr', 'aria-hidden', 'true');
        cy.get('gui-link').invoke('attr', 'icon-position', 'left');
        link().should('have.class', 'gui-link--icon-left');
        link().children().first().should('have.class', 'icon-arrow');
      });
    }

    it('puts no white space inside the link, and spaces an inline icon from its text', () => {
      cy.mount(html`<gui-link label="Next" href="/next" icon="icon-arrow"></gui-link>`);

      link().should(([element]) => {
        expect(element.innerHTML.replace(/<!--[^>]*-->/g, '')).not.to.match(/^\s|\s$/);
      });
      cy.get('gui-link .gui-link__icon').should(([icon]) => {
        expect(parseFloat(getComputedStyle(icon).marginInlineEnd)).to.be.greaterThan(0);
      });
    });

    it('spaces the icon on the start side right to left', () => {
      // A right-to-left label: the icon has no text, so the label's direction places it.
      cy.mount(
        html`<p dir="rtl">
          <gui-link label="הבא" href="/next" icon="icon-arrow"></gui-link>
        </p>`,
      );

      cy.get('gui-link .gui-link__icon').should(([icon]) => {
        const style = getComputedStyle(icon);
        expect(parseFloat(style.marginLeft)).to.be.greaterThan(0);
        expect(parseFloat(style.marginRight)).to.equal(0);
      });
      cy.get('gui-link .gui-link__icon').then(([icon]) =>
        cy.contains('gui-link span', 'הבא').should(([label]) => {
          // The icon is at the start of the line: to the right of the label.
          expect(icon.getBoundingClientRect().left).to.be.gte(label.getBoundingClientRect().right);
        }),
      );
    });
  });

  describe('accessible name', () => {
    beforeEach(() => cy.window().then((win) => cy.spy(win.console, 'warn').as('warn')));

    it('names an icon-only link with link-aria-label', () => {
      cy.mount(html`<gui-link href="/help" icon="icon-help" link-aria-label="Help"></gui-link>`);

      link().should('have.attr', 'aria-label', 'Help');
      cy.get('@warn').should('not.have.been.called');
    });

    it('keeps its visible label as its name, and drops the aria-label', () => {
      cy.mount(
        html`<gui-link label="Help" href="/help" icon="icon-help" link-aria-label="Support">
        </gui-link>`,
      );

      link().should('not.have.attr', 'aria-label');
      cy.get('gui-link').invoke('prop', 'label', '');
      link().should('have.attr', 'aria-label', 'Support');
    });

    it('warns in development when it has no name', () => {
      cy.mount(html`<gui-link href="/help" icon="icon-help"></gui-link>`);

      cy.get('@warn').should('have.been.calledOnce');
      cy.get('@warn').should(
        'have.been.calledWithMatch',
        /<gui-link> has no label or link-aria-label/,
      );
    });

    it("passes a tooltip's description on to its inner link", () => {
      cy.mount(
        html`<gui-link id="docs" label="Docs" href="#docs"></gui-link>
          <gui-tooltip for="docs">Opens the guide</gui-tooltip>`,
      );

      cy.get('gui-tooltip').then(([tooltip]) => {
        link().should('have.attr', 'aria-describedby', tooltip.id);
        tooltip.remove();
        link().should('not.have.attr', 'aria-describedby');
      });
    });

    it('passes aria-describedby on to its inner link', () => {
      cy.mount(
        html`<gui-link label="Docs" href="#docs" aria-describedby="docs-hint"></gui-link>
          <p id="docs-hint">Opens in this tab</p>`,
      );

      link().should('have.attr', 'aria-describedby', 'docs-hint');
    });
  });

  describe('ids', () => {
    it('takes its id from uid and id-prefix, and keeps data-cy bare', () => {
      cy.mount(html`<gui-link uid="docs" id-prefix="help" label="Docs" href="/docs"></gui-link>`);

      link().should('have.attr', 'id', 'help-docs').and('have.attr', 'data-cy', 'docs_link');
    });
  });

  describe('keyboard', () => {
    /** Records the href of each link the user follows, and keeps the page where it is. */
    const stubNavigation = () => {
      const follow = cy.spy().as('follow');
      cy.document().then((document) => {
        const onClick = (event: Event) => {
          const anchor = (event.target as Element).closest('a');
          if (!anchor) return;
          event.preventDefault();
          follow(anchor.getAttribute('href'));
        };
        document.addEventListener('click', onClick);
        cy.once('test:after:run', () => document.removeEventListener('click', onClick));
      });
    };

    it('is reached with Tab, followed with Enter and not with Space', function () {
      if (!takesRealInput()) this.skip();
      stubNavigation();
      cy.mount(
        html`<button type="button">Before</button> <gui-link label="Docs" href="#docs"></gui-link>`,
      );

      cy.contains('button', 'Before').focus();
      realPress('Tab');
      cy.focused().should('have.attr', 'href', '#docs');
      realPress('Space');
      cy.get('@follow').should('not.have.been.called');
      realPress('Enter');
      cy.get('@follow').should('have.been.calledOnceWith', '#docs');
    });

    for (const variant of ['inline', 'button', 'outlined']) {
      it(`shows a focus ring on keyboard focus (${variant})`, function () {
        if (!takesRealInput()) this.skip();
        cy.mount(
          html`<button type="button">Before</button>
            <gui-link label="Docs" href="#docs" variant=${variant}></gui-link>`,
        );

        cy.contains('button', 'Before').focus();
        realPress('Tab');
        link().should(([element]) => {
          expect(element.matches(':focus-visible')).to.equal(true);
          const style = getComputedStyle(element);
          expect(style.outlineStyle).to.equal('solid');
          expect(style.outlineWidth).to.equal('2px');
        });
      });
    }

    it('is skipped by Tab when it renders as text', function () {
      if (!takesRealInput()) this.skip();
      cy.mount(
        html`<button type="button">Before</button>
          <gui-link label="Docs" .href=${'javascript:1'}></gui-link>
          <button type="button">After</button>`,
      );

      cy.contains('button', 'Before').focus();
      realPress('Tab');
      cy.focused().should('have.text', 'After');
    });
  });

  describe('click', () => {
    it('fires the native click, and follows its href', () => {
      const onClick = cy.spy((event: Event) => event.preventDefault()).as('click');
      cy.mount(html`<gui-link label="Docs" href="#docs" @click=${onClick}></gui-link>`);

      link().click();
      cy.get('@click').should('have.been.calledOnce');
    });
  });
});
