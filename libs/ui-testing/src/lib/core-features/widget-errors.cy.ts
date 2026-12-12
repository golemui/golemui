import { defineForm, type WidgetErrors } from '@golemui/core';
import {
  afterTwoFrames,
  type FormHandle,
  type MountComponentFn,
  testDomId,
  withTestFormName,
} from '../utils';

type WidgetJson = Record<string, unknown>;

const formOf = (children: WidgetJson[]) => defineForm({ form: children as never });

const alertOf = (uid: string, text: string, extra: WidgetJson = {}): WidgetJson => ({
  uid,
  kind: 'display',
  type: 'alert',
  props: { text },
  ...extra,
});

const submitButton: WidgetJson = {
  uid: 'submitBtn',
  kind: 'action',
  type: 'button',
  label: 'Submit',
  actionType: 'submit',
};

/** Fails while `price` is not a number. */
const TOTAL_TEXT = 'Total: {{ $form.price.toFixed(2) }}';

/**
 * The reports that a `widgetErrors` spy got, in order. Each entry is `<code> none` when the widget
 * has no computed values, or `<code> kept` when it keeps the values of its last computation. The
 * messages are left out, so a test can compare the whole list.
 */
const reportsOf = (spy: sinon.SinonSpy) =>
  spy
    .getCalls()
    .map((call) =>
      Object.fromEntries(
        Object.entries(call.args[0] as WidgetErrors).map(([uid, error]) => [
          uid,
          `${error.code} ${error.hasGoodUpdate ? 'kept' : 'none'}`,
        ]),
      ),
    );

/** The console lines of widget errors among the calls of a `console.error` spy. */
const widgetErrorLinesOf = (spy: sinon.SinonSpy): string[] =>
  spy
    .getCalls()
    .map((call) => call.args[0] as unknown)
    .filter(
      (first): first is string =>
        typeof first === 'string' && first.startsWith('[GolemUI] The widget '),
    );

const TOTAL_LINE = /^\[GolemUI\] The widget "total" failed: \[40\] /;

/**
 * The errors of single widgets: the fallback in the place of a widget without computed values,
 * the `widgetErrors` event, the console line and the blocked submit.
 *
 * @param baseMountFn - The mount function of a framework. Its form handle must have
 * `replaceDefinition`, and it must support `widgetErrors`.
 */
export const runWidgetErrorsTests = (baseMountFn: MountComponentFn) => {
  const mountFn = withTestFormName(baseMountFn);

  describe('widget errors', () => {
    let widgetErrors: sinon.SinonSpy;
    let consoleError: sinon.SinonSpy;

    beforeEach(() => {
      widgetErrors = cy.spy().as('widgetErrors');
      cy.window().then((win) => {
        consoleError = cy.spy(win.console, 'error').as('consoleError');
      });
    });

    [false, true].forEach((preloadWidgets) => {
      describe(
        preloadWidgets ? 'with preloaded widgets' : 'with widgets that load on demand',
        () => {
          it('shows the default fallback in the place of a widget that was never computed, and the other widgets work', () => {
            let handle!: FormHandle;
            mountFn({
              preloadWidgets,
              widgetErrors,
              formDef: formOf([alertOf('total', TOTAL_TEXT), alertOf('greeting', 'Hello')]),
              onFormReady: (h) => (handle = h),
            });
            cy.get(`[id="${testDomId('greeting')}"]`).should('contain.text', 'Hello');
            cy.contains('.gui-widget-error', 'alert[total]')
              .should('have.attr', 'role', 'alert')
              .and('contain.text', '[40] Failed to evaluate');
            cy.get('.gui-widget-error').should('have.length', 1);
            cy.get(`[id="${testDomId('total')}"]`).should('not.exist');
            cy.get('.gui-widget-error').then(($fallback) => {
              cy.get(`[id="${testDomId('greeting')}"]`).then(($greeting) => {
                const position = $fallback[0].compareDocumentPosition($greeting[0]);
                expect(
                  position & Node.DOCUMENT_POSITION_FOLLOWING,
                  'fallback before greeting',
                ).to.not.equal(0);
              });
            });
            cy.get('.gui-form-health-error').should('not.exist');
            cy.get('@formHealth').should('have.been.calledWith', { status: 'ok' });
            cy.get('@formHealth').should('not.have.been.calledWithMatch', { status: 'errored' });

            // A render of the host with the same config sends no report and writes no line again.
            cy.then(() => handle.rerender());
            cy.then(() => afterTwoFrames());
            cy.get('@widgetErrors').should(() => {
              expect(reportsOf(widgetErrors)).to.deep.equal([{ total: '40 none' }]);
            });
            cy.get('@consoleError').should(() => {
              const lines = widgetErrorLinesOf(consoleError);
              expect(lines).to.have.length(1);
              expect(lines[0]).to.match(TOTAL_LINE);
            });
          });

          it('renders the widget when the error is gone, and keeps its last values with a new console line when it fails again', () => {
            let handle!: FormHandle;
            mountFn({
              preloadWidgets,
              widgetErrors,
              formDef: formOf([alertOf('total', TOTAL_TEXT)]),
              onFormReady: (h) => (handle = h),
            });
            cy.contains('.gui-widget-error', 'alert[total]');
            cy.then(() => handle.setData({ price: 2 }));
            cy.get(`[id="${testDomId('total')}"]`).should('contain.text', 'Total: 2.00');
            cy.get('.gui-widget-error').should('not.exist');
            cy.get('@widgetErrors').should(() => {
              expect(reportsOf(widgetErrors)).to.deep.equal([{ total: '40 none' }, {}]);
            });

            // The widget was computed one time, so it keeps those values and shows no fallback.
            cy.then(() => handle.setData({ price: 'abc' }));
            cy.get('@widgetErrors').should(() => {
              expect(reportsOf(widgetErrors)).to.deep.equal([
                { total: '40 none' },
                {},
                { total: '40 kept' },
              ]);
            });
            cy.get(`[id="${testDomId('total')}"]`).should('contain.text', 'Total: 2.00');
            cy.get('.gui-widget-error').should('not.exist');
            cy.get('@consoleError').should(() => {
              const lines = widgetErrorLinesOf(consoleError);
              expect(lines).to.have.length(2);
              expect(lines[1]).to.match(TOTAL_LINE);
            });

            cy.then(() => handle.setData({ price: 3 }));
            cy.get(`[id="${testDomId('total')}"]`).should('contain.text', 'Total: 3.00');
            cy.get('@widgetErrors').should(() => {
              expect(reportsOf(widgetErrors)).to.deep.equal([
                { total: '40 none' },
                {},
                { total: '40 kept' },
                {},
              ]);
            });
            cy.then(() => afterTwoFrames());
            cy.get('@consoleError').should(() => {
              expect(widgetErrorLinesOf(consoleError)).to.have.length(2);
            });
          });
        },
      );
    });

    it('shows no fallback and reports no error for a hidden widget, and shows the fallback while the widget is shown', () => {
      let handle!: FormHandle;
      mountFn({
        widgetErrors,
        formDef: formOf([
          alertOf('total', TOTAL_TEXT, { include: { when: '$form.show === true' } }),
          alertOf('greeting', 'Hello'),
        ]),
        onFormReady: (h) => (handle = h),
      });
      cy.get(`[id="${testDomId('greeting')}"]`).should('contain.text', 'Hello');
      cy.then(() => afterTwoFrames());
      cy.get('.gui-widget-error').should('not.exist');
      cy.get('@widgetErrors').should(() => {
        expect(reportsOf(widgetErrors)).to.deep.equal([{}]);
      });

      cy.then(() => handle.setData({ show: true }));
      cy.contains('.gui-widget-error', 'alert[total]');
      cy.get('@widgetErrors').should(() => {
        expect(reportsOf(widgetErrors)).to.deep.equal([{}, { total: '40 none' }]);
      });

      cy.then(() => handle.setData({ show: false }));
      cy.get('.gui-widget-error').should('not.exist');
      cy.get('@widgetErrors').should(() => {
        expect(reportsOf(widgetErrors)).to.deep.equal([{}, { total: '40 none' }, {}]);
      });
      cy.get('@consoleError').should(() => {
        expect(widgetErrorLinesOf(consoleError)).to.have.length(1);
      });
    });

    it('shows one fallback for a layout that was never computed and none of its children, and blocks the submit', () => {
      let handle!: FormHandle;
      mountFn({
        widgetErrors,
        formSubmit: cy.stub().as('submit'),
        formDef: formOf([
          {
            uid: 'workspace',
            kind: 'layout',
            type: 'sidebar',
            props: { sideLabel: 'Menu of {{ $form.title.toUpperCase() }}' },
            children: [
              { uid: 'nav', kind: 'layout', type: 'grid', children: [alertOf('pages', 'Pages')] },
              {
                uid: 'content',
                kind: 'layout',
                type: 'grid',
                children: [
                  { uid: 'notes', kind: 'input', type: 'textinput', path: 'notes', label: 'Notes' },
                ],
              },
            ],
          },
          submitButton,
        ]),
        onFormReady: (h) => (handle = h),
      });
      cy.contains('.gui-widget-error', 'sidebar[workspace]');
      cy.get('.gui-widget-error').should('have.length', 1);
      cy.get('[data-cy="workspace_side"]').should('not.exist');
      cy.get(`[id="${testDomId('pages')}"]`).should('not.exist');
      cy.get('[data-cy="notes_textinput"]').should('not.exist');
      cy.get('@widgetErrors').should(() => {
        expect(reportsOf(widgetErrors)).to.deep.equal([{ workspace: '40 none' }]);
      });
      cy.get('[data-cy="submitBtn_button"]').click();
      cy.then(() => afterTwoFrames());
      cy.get('@submit').should('not.have.been.called');

      cy.then(() => handle.setData({ title: 'ada' }));
      cy.get('[data-cy="notes_textinput"]').should('exist');
      cy.get('.gui-widget-error').should('not.exist');
      cy.get('[data-cy="workspace_side"]').should('have.attr', 'aria-label', 'Menu of ADA');
      cy.get('[data-cy="submitBtn_button"]').click();
      cy.get('@submit').should('have.been.calledOnce');
    });

    it('shows one fallback for a repeater that was never computed and none of its rows, and blocks the submit', () => {
      let handle!: FormHandle;
      mountFn({
        widgetErrors,
        formSubmit: cy.stub().as('submit'),
        data: { people: [{ name: 'ada' }] },
        formDef: formOf([
          {
            uid: 'peopleRepeater',
            kind: 'input',
            type: 'repeater',
            path: 'people',
            props: {
              addLabel: 'Add {{ $form.title.toUpperCase() }}',
              removeLabel: 'Remove person',
              template: {
                kind: 'layout',
                type: 'grid',
                children: [
                  {
                    uid: 'name',
                    kind: 'input',
                    type: 'textinput',
                    path: 'people.items.name',
                    label: 'Name',
                  },
                ],
              },
            },
          },
          submitButton,
        ]),
        onFormReady: (h) => (handle = h),
      });
      cy.contains('.gui-widget-error', 'repeater[peopleRepeater]');
      cy.get('.gui-widget-error').should('have.length', 1);
      cy.get('[data-cy="name[0]_textinput"]').should('not.exist');
      cy.get('@widgetErrors').should(() => {
        expect(reportsOf(widgetErrors)).to.deep.equal([{ peopleRepeater: '40 none' }]);
      });
      cy.get('[data-cy="submitBtn_button"]').click();
      cy.then(() => afterTwoFrames());
      cy.get('@submit').should('not.have.been.called');

      cy.then(() => handle.setData({ title: 'person', people: [{ name: 'ada' }] }));
      cy.get('[data-cy="name[0]_textinput"]').should('have.value', 'ada');
      cy.get('.gui-widget-error').should('not.exist');
      cy.get('[data-cy="submitBtn_button"]').click();
      cy.get('@submit').should((submit) => {
        const stub = submit as unknown as sinon.SinonStub;
        expect(stub.callCount).to.equal(1);
        expect(stub.firstCall.args[0].data.people).to.deep.equal([{ name: 'ada' }]);
      });
    });

    it('blocks the submit while an input shows the fallback, and submits when the input is computed', () => {
      let handle!: FormHandle;
      mountFn({
        widgetErrors,
        formSubmit: cy.stub().as('submit'),
        formDef: formOf([
          {
            uid: 'name',
            kind: 'input',
            type: 'textinput',
            path: 'name',
            label: 'Name of {{ $form.title.toUpperCase() }}',
          },
          submitButton,
        ]),
        onFormReady: (h) => (handle = h),
      });
      cy.contains('.gui-widget-error', 'textinput[name]');
      cy.get('[data-cy="name_textinput"]').should('not.exist');
      cy.get('[data-cy="submitBtn_button"]').click();
      cy.then(() => afterTwoFrames());
      cy.get('@submit').should('not.have.been.called');

      cy.then(() => handle.setData({ title: 'ada' }));
      cy.get('.gui-widget-error').should('not.exist');
      cy.get('[data-cy="name_textinput"]').type('Grace');
      cy.get('[data-cy="submitBtn_button"]').click();
      cy.get('@submit')
        .should('have.been.calledOnce')
        .and('have.been.calledWithMatch', { data: { name: 'Grace' } });
    });

    it('shows the fallback in the one row of a repeater whose display fails, and the display when the row gets a value', () => {
      mountFn({
        widgetErrors,
        data: { people: [{ name: 'ada' }, {}] },
        formDef: formOf([
          {
            uid: 'peopleRepeater',
            kind: 'input',
            type: 'repeater',
            path: 'people',
            props: {
              addLabel: 'Add person',
              removeLabel: 'Remove person',
              template: {
                kind: 'layout',
                type: 'grid',
                children: [
                  {
                    uid: 'name',
                    kind: 'input',
                    type: 'textinput',
                    path: 'people.items.name',
                    label: 'Name',
                  },
                  alertOf('greet', 'Hello {{ $item.name.toUpperCase() }}'),
                ],
              },
            },
          },
        ]),
      });
      cy.get(`[id="${testDomId('greet[0]')}"]`).should('contain.text', 'Hello ADA');
      cy.contains('.gui-widget-error', 'alert[greet[1]]');
      cy.get('.gui-widget-error').should('have.length', 1);
      cy.get(`[id="${testDomId('greet[1]')}"]`).should('not.exist');
      cy.get('@widgetErrors').should(() => {
        expect(reportsOf(widgetErrors)).to.deep.equal([{ 'greet[1]': '40 none' }]);
      });

      cy.get('[data-cy="name[1]_textinput"]').type('bob');
      cy.get(`[id="${testDomId('greet[1]')}"]`).should('contain.text', 'Hello BOB');
      cy.get('.gui-widget-error').should('not.exist');
      cy.get('@widgetErrors').should(() => {
        expect(reportsOf(widgetErrors)).to.deep.equal([{ 'greet[1]': '40 none' }, {}]);
      });
    });
  });
};
