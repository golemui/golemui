import { defineForm, identityTranslator, type FormWidget } from '@golemui/core';
import {
  dictionaryTranslator,
  eventsNamed,
  type MountComponentFn,
  testDomId,
  withTestFormName,
} from '../utils';

// Behavior tests for the link widget: a gui-link that renders <a href> for a URL it follows, its
// label as text for any other URL or while disabled, and a click event with the href it follows.
export const runLinkComponentTests = (baseMountFn: MountComponentFn) => {
  const mountFn = withTestFormName(baseMountFn);

  describe('Link Component', () => {
    const UID = 'docs';

    const linkWidget = (overrides: Record<string, unknown> = {}, props = {}) =>
      ({
        uid: UID,
        kind: 'action',
        type: 'link',
        label: 'Read the docs',
        on: { click: 'openDocs' },
        props: { href: '#docs', ...props },
        ...overrides,
      }) as FormWidget<string>;

    const mountLink = (overrides: Record<string, unknown> = {}, props = {}) => {
      const formEvent = cy.stub().as('formEvent');
      mountFn({
        localization: identityTranslator('en-US'),
        formDef: defineForm({ form: [linkWidget(overrides, props)] }),
        formEvent,
      });
    };

    /** The link, or the text it renders instead. */
    const link = () => cy.get(`[data-cy="${UID}_link"]`);
    /**
     * Clicks the link without leaving the page: a followed link would unload the test (Angular's
     * runner stops at it). The click event still reaches the widget.
     */
    const clickLink = () => {
      cy.document().then((doc) =>
        doc.addEventListener('click', (event) => event.preventDefault(), { once: true }),
      );
      link().click();
    };
    const clicks = () =>
      cy
        .get('@formEvent')
        .then((stub) =>
          eventsNamed(stub as unknown as sinon.SinonStub, 'openDocs').map((event) => event.detail),
        );

    it('renders a link to its href, with its label and an id scoped to the form', () => {
      mountLink();

      link()
        .should('match', 'a')
        .and('have.attr', 'href', '#docs')
        .and('have.attr', 'id', testDomId(UID))
        .and('have.text', 'Read the docs')
        .and('have.class', 'gui-link--inline');
      link().should('not.have.attr', 'target');
    });

    it('takes its look and its icon', () => {
      mountLink({}, { variant: 'outlined', icon: 'arrow_forward', iconPosition: 'right' });

      link().should('have.class', 'gui-link--outlined').and('have.class', 'gui-link--icon-right');
      link().find('.gui-link__icon').should('have.attr', 'aria-hidden', 'true');
    });

    it('opens a new page with target _blank, with noopener noreferrer', () => {
      mountLink({}, { href: 'https://golemui.com', target: '_blank' });

      link()
        .should('have.attr', 'href', 'https://golemui.com')
        .and('have.attr', 'target', '_blank')
        .and('have.attr', 'rel', 'noopener noreferrer');
    });

    it('interpolates its href from the form data', () => {
      mountFn({
        data: { order: '1042' },
        formDef: defineForm({
          form: [
            { uid: 'order', kind: 'input', type: 'textinput', path: 'order', label: 'Order' },
            linkWidget(
              { label: 'Track order {{ $form.order }}' },
              { href: '/orders/{{ $form.order }}' },
            ),
          ],
        }),
      });

      link().should('have.attr', 'href', '/orders/1042').and('have.text', 'Track order 1042');
      cy.get('[data-cy="order_textinput"]').clear().type('2077');
      link().should('have.attr', 'href', '/orders/2077').and('have.text', 'Track order 2077');
    });

    it('encodes an interpolated query with a host function', () => {
      mountFn({
        data: { query: 'a&b c' },
        functions: { encode: encodeURIComponent },
        formDef: defineForm({
          form: [linkWidget({}, { href: '/search?q={{ $fn.encode($form.query) }}' })],
        }),
      });

      link().should('have.attr', 'href', '/search?q=a%26b%20c');
    });

    it('renders an href it does not follow as text, and an interpolated one too', () => {
      mountFn({
        data: { scheme: 'javascript' },
        formDef: defineForm({
          form: [linkWidget({}, { href: '{{ $form.scheme }}:alert(1)', variant: 'button' })],
        }),
      });

      link()
        .should('match', 'span')
        .and('have.class', 'gui-link--inert')
        .and('have.text', 'Read the docs');
      cy.get('[href*="alert"]').should('not.exist');
    });

    it('renders its label as text while disabled, and sends no click', () => {
      mountLink({ disabled: true });

      link().should('match', 'span').and('have.class', 'gui-link--inert');
      cy.get('[href="#docs"]').should('not.exist');
      clickLink();
      clicks().should('deep.equal', []);
    });

    it('sends the click event with the href it follows', () => {
      mountLink();

      clickLink();
      clicks().should((details) => {
        expect(details).to.have.length(1);
        expect(details[0]).to.deep.equal({ href: '#docs' });
      });
    });

    it('sends the click event with no href when it renders as text', () => {
      mountLink({}, { href: 'data:text/html,hi' });

      clickLink();
      clicks().should((details) => {
        expect(details).to.have.length(1);
        expect((details[0] as { href?: string } | undefined)?.href).to.equal(undefined);
      });
    });

    it('names an icon-only link with ariaLabel, and is described by its tooltip', () => {
      mountLink(
        { label: undefined },
        { icon: 'mail', ariaLabel: 'Email us', tooltip: 'Opens your email app' },
      );

      link().should('have.attr', 'aria-label', 'Email us');
      cy.get('gui-tooltip')
        .should('have.text', 'Opens your email app')
        .then(([tooltip]) => link().should('have.attr', 'aria-describedby', tooltip.id));
    });

    it('translates its label and its ariaLabel, and again after a language change', () => {
      const translator = dictionaryTranslator('en', {
        en: { 'docs.label': 'Read the docs', 'docs.aria': 'Help' },
        es: { 'docs.label': 'Lee la documentación', 'docs.aria': 'Ayuda' },
      });
      mountFn({
        localization: translator,
        formDef: defineForm({
          form: [
            linkWidget({ label: { key: 'docs.label' } }),
            linkWidget(
              { uid: 'help', label: undefined },
              { icon: 'help', ariaLabel: { key: 'docs.aria' } },
            ),
          ],
        }),
      });

      link().should('have.text', 'Read the docs');
      cy.get('[data-cy="help_link"]').should('have.attr', 'aria-label', 'Help');
      cy.then(() => translator.setLang('es'));
      link().should('have.text', 'Lee la documentación');
      cy.get('[data-cy="help_link"]').should('have.attr', 'aria-label', 'Ayuda');
    });
  });
};
