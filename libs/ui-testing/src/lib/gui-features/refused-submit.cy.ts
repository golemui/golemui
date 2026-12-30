import { defineForm, type FormEvent } from '@golemui/core';
import {
  afterTwoFrames,
  eventsNamed,
  type FormHandle,
  type MountComponentFn,
  type MountOptions,
  testDomId,
  withTestFormName,
} from '../utils';

type Widget = Record<string, unknown>;

const input = (uid: string, isRequired = false, path = uid): Widget => ({
  uid,
  kind: 'input',
  type: 'textinput',
  path,
  label: uid,
  ...(isRequired ? { validator: { type: 'string', required: true } } : {}),
});

const partsOf = (children: Widget[]) =>
  children.map(({ uid }) => ({ uid: uid as string, label: `Part ${uid}` }));

const tabs = (uid: string, children: Widget[], props: Widget = {}): Widget => ({
  uid,
  kind: 'layout',
  type: 'tabs',
  props: { tabs: partsOf(children), ...props },
  children,
});

const accordion = (uid: string, children: Widget[], props: Widget = {}): Widget => ({
  uid,
  kind: 'layout',
  type: 'accordion',
  props: { sections: partsOf(children), ...props },
  children,
});

const grid = (uid: string, children: Widget[]): Widget => ({
  uid,
  kind: 'layout',
  type: 'grid',
  children,
});

const save: Widget = {
  uid: 'save',
  kind: 'action',
  type: 'button',
  label: 'Save',
  actionType: 'submit',
};

const field = (uid: string) => cy.get(`[data-cy="${uid}_textinput"]`);
const tabButton = (layout: string, tab: string) => cy.get(`[data-cy="tab_${layout}_${tab}"]`);
const expectTab = (layout: string, tab: string) =>
  tabButton(layout, tab).should('have.attr', 'aria-selected', 'true');
const summary = (layout: string, section: string) =>
  cy.get(`[id="${testDomId(layout)}_accordion_button_${section}"]`);
const expectSection = (layout: string, section: string, isOpen: boolean) =>
  summary(layout, section)
    .parent()
    .should(isOpen ? 'have.attr' : 'not.have.attr', 'open');
const clickSave = () => cy.get('[data-cy="save_button"]').click();
const expectFocus = (selector: string) =>
  cy.get(selector).should(($element) => {
    expect($element[0].ownerDocument.activeElement, 'the focus').to.equal($element[0]);
  });

/**
 * Registers the tests for a submit that the form refuses while the wrong input is in a closed part
 * of a layout.
 *
 * @param baseMountFn - Mounts a form with the options and the framework of the calling package.
 */
export const runRefusedSubmitTests = (baseMountFn: MountComponentFn) => {
  const mountFn = withTestFormName(baseMountFn);

  describe('A refused submit', () => {
    const mountForm = (form: Widget[], options: Partial<MountOptions> = {}) =>
      mountFn({
        formDef: defineForm({ form: [...form, save] as never }),
        formSubmit: cy.stub().as('formSubmit'),
        ...options,
      });

    const expectNoSubmit = () => cy.get('@formSubmit').should('not.have.been.called');

    it('should open the tab of the first wrong input, and send the form after the correction', () => {
      mountForm([tabs('parts', [input('one'), input('two', true), input('three', true)])]);
      expectTab('parts', 'one');

      clickSave();

      expectTab('parts', 'two');
      field('two').should('be.visible');
      cy.get('[data-cy="tabpanel_parts_two"] [role="alert"]').should('be.visible');
      field('one').should('not.be.visible');
      expectNoSubmit();

      field('two').type('Rome');
      clickSave();
      expectTab('parts', 'three');
      field('three').type('Italy');
      clickSave();
      cy.get('@formSubmit').should('have.been.calledOnce');
      expectTab('parts', 'three');
    });

    it('should open a tab that is not on the page while it is closed', () => {
      mountForm([tabs('parts', [input('one'), input('two', true)], { renderMode: 'activeOnly' })]);
      field('two').should('not.exist');

      clickSave();

      expectTab('parts', 'two');
      field('two').should('be.visible').and('have.attr', 'aria-invalid', 'true');
    });

    it('should open nothing while the user sees a wrong input outside the tabs', () => {
      mountForm([input('name', true), tabs('parts', [input('one'), input('two', true)])]);

      clickSave();

      field('name').should('have.attr', 'aria-invalid', 'true');
      cy.then(afterTwoFrames);
      expectTab('parts', 'one');

      field('name').type('Ada');
      clickSave();
      expectTab('parts', 'two');
    });

    it('should open nothing while the user sees a wrong input in the open tab', () => {
      mountForm([
        tabs('parts', [input('one', true), input('two', true), input('three', true)], {
          defaultOpen: 'three',
        }),
      ]);

      clickSave();

      field('three').should('have.attr', 'aria-invalid', 'true');
      cy.then(afterTwoFrames);
      expectTab('parts', 'three');
    });

    it('should open the section of the first wrong input and keep the open sections', () => {
      mountForm([
        accordion('parts', [input('one'), input('two', true), input('three', true)], {
          defaultOpen: { one: true },
        }),
      ]);
      expectSection('parts', 'two', false);

      clickSave();

      expectSection('parts', 'two', true);
      field('two').should('be.visible').and('have.attr', 'aria-invalid', 'true');
      expectSection('parts', 'one', true);
      expectSection('parts', 'three', false);
      expectNoSubmit();
    });

    it('should close the open section of an accordion with one open section', () => {
      mountForm([
        accordion('parts', [input('one'), input('two', true)], {
          defaultOpen: { one: true },
          singleOpen: true,
        }),
      ]);

      clickSave();

      expectSection('parts', 'two', true);
      expectSection('parts', 'one', false);
    });

    for (const renderMode of ['all', 'activeOnly']) {
      describe(`with the render mode ${renderMode}`, () => {
        it('should open each closed part around an input in tabs, tabs and an accordion', () => {
          mountForm([
            tabs(
              'outer',
              [
                input('one'),
                grid('two', [
                  tabs(
                    'inner',
                    [
                      input('three'),
                      accordion('four', [input('five'), input('six', true)], { renderMode }),
                    ],
                    { renderMode },
                  ),
                ]),
              ],
              { renderMode },
            ),
          ]);

          clickSave();

          expectTab('outer', 'two');
          expectTab('inner', 'four');
          expectSection('four', 'six', true);
          expectSection('four', 'five', false);
          field('six').should('be.visible').and('have.attr', 'aria-invalid', 'true');
        });

        it('should open another part than the `defaultOpen` of an inner layout', () => {
          mountForm([
            tabs(
              'outer',
              [
                input('one'),
                tabs(
                  'two',
                  [
                    input('three'),
                    accordion('four', [input('five'), input('six', true)], {
                      renderMode,
                      defaultOpen: { five: true },
                    }),
                  ],
                  { renderMode, defaultOpen: 'three' },
                ),
              ],
              { renderMode },
            ),
          ]);

          clickSave();

          expectTab('outer', 'two');
          expectTab('two', 'four');
          expectSection('four', 'five', true);
          expectSection('four', 'six', true);
          cy.then(afterTwoFrames);
          expectTab('two', 'four');
          field('six').should('be.visible');
        });

        it('should open the drawer of a narrow sidebar in a closed tab', () => {
          cy.viewport(500, 600);
          const shell: Widget = {
            uid: 'shell',
            kind: 'layout',
            type: 'sidebar',
            children: [input('filter', true), input('name')],
          };
          mountForm([tabs('outer', [input('one'), shell], { renderMode })]);

          clickSave();

          expectTab('outer', 'shell');
          cy.get('[data-cy="shell_side"]:popover-open').should('exist');
          field('filter').should('be.visible');
        });

        it('should open the section of one row of a repeater in a closed tab', () => {
          const row = grid('row', [
            accordion(
              'detail',
              [input('city', true, 'orders.items.city'), input('note', false, 'orders.items.note')],
              { renderMode },
            ),
          ]);
          mountForm(
            [
              tabs(
                'parts',
                [
                  input('one'),
                  {
                    uid: 'orders',
                    kind: 'input',
                    type: 'repeater',
                    path: 'orders',
                    props: { template: row },
                  },
                ],
                { renderMode },
              ),
            ],
            { data: { orders: [{ city: 'Rome' }, {}, {}] } },
          );

          clickSave();

          expectTab('parts', 'orders');
          expectSection('detail[1]', 'city', true);
          expectSection('detail[1]', 'note', false);
          expectSection('detail[0]', 'city', false);
          expectSection('detail[2]', 'city', false);
          field('city[1]').should('be.visible');
        });
      });
    }

    it('should open the parts in a part that was not on the page, also with another render mode', () => {
      const detail = accordion('detail', [input('three'), input('four', true)]);
      mountForm([
        tabs('outer', [input('one'), tabs('inner', [input('two'), detail])], {
          renderMode: 'activeOnly',
        }),
      ]);

      clickSave();

      expectTab('outer', 'inner');
      expectTab('inner', 'detail');
      expectSection('detail', 'four', true);
      field('four').should('be.visible');
    });

    it('should not open the tab of an input that a condition hides', () => {
      mountForm([
        tabs('parts', [
          input('one'),
          { ...input('two', true), include: { when: '!!$form.one' } },
          { ...input('three', true), exclude: { when: '!!$form.one' } },
        ]),
      ]);

      clickSave();
      expectTab('parts', 'three');

      tabButton('parts', 'one').click();
      field('one').type('x');
      clickSave();
      expectTab('parts', 'two');
    });

    it('should send the change event of the layout one time', () => {
      const formEvent = cy.stub().as('formEvent');
      mountForm(
        [
          { ...tabs('parts', [input('one'), input('two', true)]), on: { change: 'tabChanged' } },
          {
            ...accordion('more', [input('three', true)]),
            on: { change: 'sectionChanged' },
          },
        ],
        { formEvent },
      );

      clickSave();
      expectTab('parts', 'two');
      cy.then(afterTwoFrames).then(() => {
        const details = eventsNamed(formEvent, 'tabChanged').map((event) => event.detail);
        expect(details, 'change of the tabs').to.deep.equal(['two']);
        expect(eventsNamed(formEvent, 'sectionChanged')).to.have.length(0);
      });

      field('two').type('Rome');
      clickSave();
      expectSection('more', 'three', true);
      cy.then(afterTwoFrames).then(() => {
        const details = eventsNamed(formEvent, 'sectionChanged').map((event) => event.detail);
        expect(details, 'change of the accordion').to.deep.equal([{ three: true }]);
      });
    });

    it('should open nothing for a message that the app adds later, until the next submit', () => {
      let answer!: FormEvent['callback'];
      mountForm([tabs('parts', [input('one'), input('two')])], {
        formSubmit: cy.stub().callsFake((event) => {
          answer = event.callback;
        }),
      });
      clickSave();
      cy.then(() =>
        answer({ type: 'INJECT_VALIDATION_ISSUES', payload: { path: 'two', issues: ['Taken'] } }),
      );
      cy.get('[data-cy="tabpanel_parts_two"] [role="alert"]').should('contain.text', 'Taken');
      expectTab('parts', 'one');

      clickSave();
      expectTab('parts', 'two');
    });

    it('should open the tab of a date that is not complete', () => {
      const date: Widget = {
        uid: 'date',
        kind: 'input',
        type: 'dateInput',
        path: 'date',
        label: 'date',
      };
      mountForm([tabs('parts', [date, input('two')])]);
      cy.get('gui-date [role="spinbutton"]').first().type('1');
      tabButton('parts', 'two').click();
      expectTab('parts', 'two');

      clickSave();

      expectTab('parts', 'date');
      cy.get('[data-cy="tabpanel_parts_date"] [role="alert"]').should('be.visible');
      expectNoSubmit();
    });

    it('should open the tab after a submit by the code of the page', () => {
      mountForm([tabs('parts', [input('one'), input('two', true)])]);
      field('one').should('be.visible');

      cy.get('form').then(($form) => ($form[0] as HTMLFormElement).requestSubmit());

      expectTab('parts', 'two');
    });

    it('should open nothing in another form of the page', () => {
      mountForm([tabs('parts', [input('one'), input('two', true)])], {
        extraForms: [{ formName: 'other-form' }],
      });
      cy.get('[data-cy="tab_parts_two"]').should('have.length', 2);

      cy.get(`form [id="${testDomId('save')}"]`).click();

      cy.get(`[id="${testDomId('parts_tab_two')}"]`).should('have.attr', 'aria-selected', 'true');
      cy.get('[id="other-form-parts_tab_two"]').should('have.attr', 'aria-selected', 'false');
    });

    describe('the focus', () => {
      it('should stay on the button outside the tabs', () => {
        mountForm([tabs('parts', [input('one'), input('two', true)])]);

        cy.get('[data-cy="save_button"]').focus();
        clickSave();

        expectTab('parts', 'two');
        cy.then(afterTwoFrames);
        expectFocus('[data-cy="save_button"]');
      });

      it('should go to the opened tab when it was in the tab that closes', () => {
        mountForm([tabs('parts', [input('one'), input('two', true)])]);

        field('one').type('x{enter}');

        expectTab('parts', 'two');
        cy.then(afterTwoFrames);
        expectFocus('[data-cy="tab_parts_two"]');
      });

      it('should go to the opened section when it was in the section that closes', () => {
        mountForm([
          accordion('parts', [input('one'), input('two', true)], {
            defaultOpen: { one: true },
            singleOpen: true,
          }),
        ]);

        field('one').type('x{enter}');

        expectSection('parts', 'two', true);
        cy.then(afterTwoFrames);
        expectFocus(`[id="${testDomId('parts')}_accordion_button_two"]`);
      });

      it('should stay in the input when its section stays open', () => {
        mountForm([
          accordion('parts', [input('one'), input('two', true)], { defaultOpen: { one: true } }),
        ]);

        field('one').type('x{enter}');

        expectSection('parts', 'two', true);
        cy.then(afterTwoFrames);
        expectFocus('[data-cy="one_textinput"]');
      });
    });

    describe('with a sidebar', () => {
      const sidebarForm = (side: Widget, main: Widget): Widget[] => [
        { uid: 'shell', kind: 'layout', type: 'sidebar', children: [side, main] },
      ];

      it('should open the drawer of a narrow sidebar', () => {
        cy.viewport(500, 600);
        mountForm(sidebarForm(input('filter', true), input('name')));
        cy.get('gui-sidebar[collapsed]').should('exist');
        field('filter').should('not.be.visible');

        clickSave();

        cy.get('[data-cy="shell_side"]:popover-open').should('exist');
        field('filter').should('be.visible').and('have.attr', 'aria-invalid', 'true');
        cy.then(afterTwoFrames);
        expectFocus('[data-cy="filter_textinput"]');
      });

      it('should open the drawer for the side of a new definition', () => {
        cy.viewport(500, 600);
        let handle!: FormHandle;
        mountForm(sidebarForm(input('filter'), input('name')), {
          onFormReady: (formHandle) => {
            handle = formHandle;
          },
        });
        cy.get('gui-sidebar[collapsed]').should('exist');

        cy.then(() => {
          const form = [...sidebarForm(input('filters', true), input('name')), save];
          handle.replaceDefinition?.({ form });
        });
        field('filters').should('exist');
        clickSave();

        cy.get('[data-cy="shell_side"]:popover-open').should('exist');
        field('filters').should('be.visible');
      });

      it('should not open the drawer later, when the form was not visible at the submit', () => {
        cy.viewport(500, 600);
        let handle!: FormHandle;
        mountForm(sidebarForm(input('filter', true), input('name')), {
          onFormReady: (formHandle) => {
            handle = formHandle;
          },
        });
        cy.get('gui-sidebar[collapsed]').should('exist');
        cy.get('[data-cy-root]').then(([root]) => (root.style.display = 'none'));
        cy.get('form').then(($form) => ($form[0] as HTMLFormElement).requestSubmit());
        cy.then(afterTwoFrames).then(afterTwoFrames);

        cy.then(() => handle.setData({ filter: 'x' }));
        cy.get('[data-cy-root]').then(([root]) => root.style.removeProperty('display'));
        field('name').should('be.visible');
        cy.then(afterTwoFrames).then(afterTwoFrames);
        cy.get('[data-cy="shell_side"]:popover-open').should('not.exist');
      });

      it('should open nothing when the user sees the side column or a wrong main input', () => {
        cy.viewport(1200, 600);
        mountForm(sidebarForm(input('filter', true), input('name', true)));
        cy.get('gui-sidebar').should('not.have.attr', 'collapsed');
        clickSave();
        field('filter').should('have.attr', 'aria-invalid', 'true');
        cy.get('[data-cy="shell_side"]:popover-open').should('not.exist');

        cy.viewport(500, 600);
        cy.get('gui-sidebar[collapsed]').should('exist');
        clickSave();
        cy.then(afterTwoFrames);
        cy.get('[data-cy="shell_side"]:popover-open').should('not.exist');
      });
    });
  });
};
