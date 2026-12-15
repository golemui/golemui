import { defineForm, enableDevMode, type FormWidget } from '@golemui/core';
import {
  dictionaryTranslator,
  eventsNamed,
  expectNoDuplicateIds,
  type MountComponentFn,
  testDomId,
  withTestFormName,
} from '../utils';

export const runCardComponentTests = (baseMountFn: MountComponentFn) => {
  const mountFn = withTestFormName(baseMountFn);
  describe('Card Component', () => {
    const UID = 'plan';

    // A 3:2 picture with no request: the form renders the image widget's `src` as it is.
    const PICTURE =
      'data:image/svg+xml,%3Csvg%20xmlns%3D%22http%3A%2F%2Fwww.w3.org%2F2000%2Fsvg%22%20width%3D%22300%22%20height%3D%22200%22%3E%3Crect%20width%3D%22300%22%20height%3D%22200%22%20fill%3D%22teal%22%2F%3E%3C%2Fsvg%3E';

    const media = {
      uid: 'planMedia',
      kind: 'display',
      type: 'image',
      props: { src: PICTURE, alt: 'Team working together', ratio: '16/9' },
    };
    const body = {
      uid: 'planBody',
      kind: 'display',
      type: 'typography',
      props: { text: 'Unlimited forms and SSO.' },
    };
    const footer = {
      uid: 'planChoose',
      kind: 'action',
      type: 'button',
      label: 'Choose Pro',
      on: { click: 'planChosen' },
    };

    const cardWidget = (props: Record<string, unknown> = {}, overrides = {}) =>
      ({
        uid: UID,
        kind: 'layout',
        type: 'card',
        props: {
          title: 'Pro',
          subtitle: 'For teams up to 20',
          media: 'planMedia',
          body: 'planBody',
          footer: 'planChoose',
          ...props,
        },
        children: [media, body, footer],
        ...overrides,
      }) as FormWidget<any>;

    const mountCard = (props: Record<string, unknown> = {}, overrides = {}) => {
      const formEvent = cy.stub().as('formEvent');
      mountFn({ formDef: defineForm({ form: [cardWidget(props, overrides)] }), formEvent });
    };

    const part = (name: 'media' | 'title' | 'subtitle' | 'body' | 'footer', uid = UID) =>
      cy.get(`[data-cy="${uid}_${name}"]`);
    const card = () => cy.get(`#${CSS.escape(testDomId(UID))}`);
    const trimmedText = (name: 'title' | 'subtitle', uid = UID) =>
      part(name, uid).invoke('text').invoke('trim');

    it('renders each child in the region that names it, and the header between media and body', () => {
      mountCard();

      card()
        .should('have.class', 'gui-card')
        .and('have.class', 'gui-card--outlined')
        .should(([root]) => {
          expect(Array.from(root.children, (child) => child.className)).to.deep.equal([
            'gui-card__media',
            'gui-card__header',
            'gui-card__body',
            'gui-card__footer',
          ]);
        });
      part('media').should('have.class', 'gui-card__media').find('img').should('be.visible');
      part('body').should('contain.text', 'Unlimited forms and SSO.');
      part('footer').find('button').should('contain.text', 'Choose Pro');
      part('title').should('match', 'h3.gui-card__title');
      trimmedText('title').should('equal', 'Pro');
      trimmedText('subtitle').should('equal', 'For teams up to 20');
      expectNoDuplicateIds();
    });

    it('places the children by the regions, not by their order in the definition', () => {
      mountCard({}, { children: [footer, body, media] });

      part('media').find('img').should('exist');
      part('footer').find('button').should('exist');
      card().children().first().should('have.class', 'gui-card__media');
      card().children().last().should('have.class', 'gui-card__footer');
    });

    it('renders the title with the tag of headingLevel, and the classes of variant', () => {
      mountCard({ headingLevel: 'h5', variant: 'filled' });

      part('title').should('match', 'h5.gui-card__title');
      card().should('have.class', 'gui-card--filled').and('not.have.class', 'gui-card--outlined');
    });

    it('renders no header without a title, and no region its prop leaves unset', () => {
      mountCard(
        { title: undefined, subtitle: undefined, media: undefined, footer: undefined },
        { children: [body] },
      );

      card().children().should('have.length', 1);
      card().find('.gui-card__header, .gui-card__media, .gui-card__footer').should('not.exist');
      part('body').should('contain.text', 'Unlimited forms and SSO.');
    });

    it('leaves no empty footer when a state hides the footer child', () => {
      mountFn({
        formDef: defineForm({
          states: { soldOut: "$form.stock === '0'" },
          form: [
            { uid: 'stock', kind: 'input', type: 'textinput', path: 'stock' },
            cardWidget(
              {},
              { children: [media, body, { ...footer, exclude: { from: ['soldOut'] } }] },
            ),
          ],
        }),
      });

      part('footer').should('exist');
      cy.get('[data-cy="stock_textinput"]').type('0');
      part('footer').should('not.exist');
      card().find('.gui-card__footer').should('not.exist');
      part('body').should('exist');
    });

    it('translates the title and the subtitle', () => {
      const translator = dictionaryTranslator('en-US', {
        'en-US': { 'plan.title': 'Pro', 'plan.subtitle': 'For teams' },
        'es-ES': { 'plan.title': 'Profesional', 'plan.subtitle': 'Para equipos' },
      });
      mountFn({
        localization: translator,
        formDef: defineForm({
          form: [cardWidget({ title: { key: 'plan.title' }, subtitle: { key: 'plan.subtitle' } })],
        }),
      });

      trimmedText('title').should('equal', 'Pro');
      cy.then(() => translator.setLang('es-ES'));
      trimmedText('title').should('equal', 'Profesional');
      trimmedText('subtitle').should('equal', 'Para equipos');
    });

    it('sends the click of a button in the footer to the form events', () => {
      mountCard();

      part('footer').find('button').click();
      cy.get('@formEvent').should((stub) => {
        expect(eventsNamed(stub as unknown as sinon.SinonStub, 'planChosen')).to.have.length(1);
      });
    });

    it('keeps the regions of each card in a repeater row, with props from the row', () => {
      mountFn({
        data: {
          products: [
            { name: 'Boots', price: '€129', blurb: 'Waterproof.' },
            { name: 'Tent', price: '€249', blurb: 'Two people.' },
          ],
        },
        formDef: defineForm({
          form: [
            {
              uid: 'products',
              kind: 'input',
              type: 'repeater',
              path: 'products',
              props: {
                template: {
                  uid: 'productRow',
                  kind: 'layout',
                  type: 'grid',
                  children: [
                    {
                      uid: 'product',
                      kind: 'layout',
                      type: 'card',
                      props: {
                        title: '{{ $item.name }}',
                        subtitle: '{{ $item.price }}',
                        media: 'productImage',
                        body: 'productText',
                      },
                      children: [
                        {
                          uid: 'productImage',
                          kind: 'display',
                          type: 'image',
                          props: { src: PICTURE, alt: '{{ $item.name }}' },
                        },
                        {
                          uid: 'productText',
                          kind: 'display',
                          type: 'typography',
                          props: { text: '{{ $item.blurb }}' },
                        },
                      ],
                    },
                  ],
                },
              },
            },
          ],
        }),
      });

      // A card in a row has the index of its row in its uid, and so do the parts that it renders.
      trimmedText('title', 'product[0]').should('equal', 'Boots');
      trimmedText('subtitle', 'product[1]').should('equal', '€249');
      part('media', 'product[0]').find('img').should('have.attr', 'alt', 'Boots');
      part('body', 'product[0]').should('contain.text', 'Waterproof.');
      part('media', 'product[1]').find('img').should('have.attr', 'alt', 'Tent');
      part('body', 'product[1]').should('contain.text', 'Two people.');
      expectNoDuplicateIds();
    });

    it('does not render a child that no region names, and warns in dev mode', () => {
      cy.window().then((win) => cy.spy(win.console, 'warn').as('warn'));
      cy.then(() => enableDevMode());
      mountCard(
        { footer: 'planAside' },
        {
          uid: 'strayCard',
          children: [
            media,
            body,
            footer,
            { uid: 'planAside', kind: 'display', type: 'typography', props: { text: 'Aside' } },
          ],
        },
      );

      part('footer', 'strayCard').should('contain.text', 'Aside');
      cy.get('[data-cy="strayCard_body"]').should('exist');
      cy.contains('button', 'Choose Pro').should('not.exist');
      cy.get('@warn').should(
        'have.been.calledWith',
        '[GolemUI] The card "strayCard" has a child "planChoose" that no region names, so it does not render. Name it in `media`, `body` or `footer`.',
      );
    });
  });
};
