import {
  type Action,
  defineForm,
  FormContext,
  type FormEvent,
  type I18nTranslator,
  identityTranslator,
  type Middleware,
  type State,
} from '@golemui/core';
import { type FormStore } from '@golemui/core/internals';
import { initValidators } from '@golemui/gui-validators';
import { afterTwoFrames, type FormHandle, type MountComponentFn } from '../utils';

type WidgetJson = Record<string, unknown>;

const nameInput: WidgetJson = {
  uid: 'name',
  kind: 'input',
  type: 'textinput',
  path: 'name',
  label: 'Name',
  validator: { type: 'string', required: true },
};

/** Has an error while `price` is not a number. */
const totalText: WidgetJson = {
  uid: 'total',
  kind: 'display',
  type: 'alert',
  props: { text: 'Total: {{ $form.price.toFixed(2) }}' },
};

const saveButton: WidgetJson = {
  uid: 'save',
  kind: 'action',
  type: 'button',
  label: 'Save',
  actionType: 'submit',
  on: { click: 'saveClicked' },
};

const dateInput: WidgetJson = { uid: 'date', kind: 'input', type: 'dateInput', path: 'date' };

const formOf = (widgets: WidgetJson[]) => defineForm({ form: widgets as never });

/** Creates and starts a form store with no form component, and records what reaches it. */
const startStore = (options: {
  formName: string;
  widgets: WidgetJson[];
  data?: Record<string, any>;
  lang?: string;
}) => {
  const actions: Action['type'][] = [];
  const recordActions: Middleware<State, Action> = () => (next) => (action) => {
    actions.push(action.type);
    next(action);
  };
  const context = new FormContext<unknown>();
  context.initialize(
    {},
    [recordActions],
    initValidators(),
    'eager',
    {},
    identityTranslator(options.lang ?? 'en'),
    {},
  );
  const store: FormStore = context.store;
  store.dispatch({
    type: 'INITIALIZE',
    payload: { formName: options.formName, formDef: formOf(options.widgets) },
  });
  store.dispatch({ type: 'SET_DATA', payload: { data: options.data ?? {} } });
  actions.length = 0;

  const subscriptions: { closed: boolean }[] = [];
  const subscribe = store.state$.subscribe;
  store.state$.subscribe = ((...args: unknown[]) => {
    const subscription = Reflect.apply(subscribe, store.state$, args) as { closed: boolean };
    subscriptions.push(subscription);
    return subscription;
  }) as typeof store.state$.subscribe;

  return {
    store,
    /** The types of the actions since the start of the store. */
    actions,
    openSubscriptions: () => subscriptions.filter((subscription) => !subscription.closed).length,
  };
};

/**
 * Taps an element, as a finger does. The browser sends the `blur` of the input with the focus, the
 * `click` and the `submit` of a tap in one task, and the events of `cy.click()` do not show that.
 */
const tap = (element: HTMLElement) => {
  // `frameElement` is null in the runner: find the frame from the side of the runner.
  const frame = window.parent.document.querySelector('iframe.aut-iframe') as HTMLIFrameElement;
  const page = element.ownerDocument.defaultView as Window;
  const frameBox = frame.getBoundingClientRect();
  const box = element.getBoundingClientRect();
  // The runner scales the frame of the page.
  const scale = frameBox.width / page.innerWidth;
  const touch = (type: 'touchStart' | 'touchEnd', touchPoints: { x: number; y: number }[]) =>
    Cypress.automation('remote:debugger:protocol', {
      command: 'Input.dispatchTouchEvent',
      params: { type, touchPoints },
    });
  // `Input.synthesizeTapGesture` sends no event in Chrome on the Linux runner of the CI.
  return touch('touchStart', [
    {
      x: frameBox.x + (box.x + box.width / 2) * scale,
      y: frameBox.y + (box.y + box.height / 2) * scale,
    },
  ]).then(() => touch('touchEnd', []));
};

/** Types a text into the input with the focus. Only after such a text, Chrome sends `change`. */
const typeAsUser = (text: string) =>
  Cypress.automation('remote:debugger:protocol', {
    command: 'Input.insertText',
    params: { text },
  });

const nameField = () => cy.get('[data-cy="name_textinput"]');
const nameErrors = () => cy.get('[data-cy="name_validator-errors"]');

/** The console lines of widget errors among the calls of a `console.error` spy. */
const widgetErrorLinesOf = (spy: sinon.SinonSpy): unknown[] =>
  spy
    .getCalls()
    .map((call) => call.args[0] as unknown)
    .filter((first) => typeof first === 'string' && first.startsWith('[GolemUI] The widget '));

/**
 * Registers the tests for a form component that shows a store that other code created and started.
 *
 * @param mountFn - Mounts a form with the options and the framework of the calling package. It
 * must support `startedStore`, and give `onFormReady` a handle with `showStores`.
 */
export const runStartedStoreTests = (mountFn: MountComponentFn) => {
  describe('A form component with a started store', () => {
    it('shows the text of the store, puts the name of the store in the ids, and sends no action at its start', () => {
      const { store, actions } = startStore({
        formName: 'orders',
        widgets: [nameInput],
        data: { name: 'Ada' },
      });

      // The definition, the data and the name of the config are not the ones of the store.
      mountFn({
        formDef: formOf([{ ...nameInput, uid: 'other', label: 'Other' }]),
        formName: 'formOfTheConfig',
        data: { name: 'Grace' },
        startedStore: store,
      });

      nameField().should('have.value', 'Ada');
      cy.get('[data-cy="other_textinput"]').should('not.exist');
      nameField()
        .should('have.attr', 'id')
        .and('match', /^orders-name/);
      cy.get('#orders').should('match', 'form').find('[data-cy="name_textinput"]').should('exist');
      cy.get('#formOfTheConfig').should('not.exist');
      cy.then(() => afterTwoFrames()).then(() => expect(actions).to.deep.equal([]));
    });

    it('shows the typed text in a second component, and writes the console line of a widget error one time', () => {
      let handle!: FormHandle;
      let consoleError!: sinon.SinonSpy;
      const widgetErrors = cy.spy().as('widgetErrors');
      const formHealth = cy.spy().as('formHealth');
      cy.window().then((win) => {
        consoleError = cy.spy(win.console, 'error');
      });
      const { store } = startStore({ formName: 'orders', widgets: [nameInput, totalText] });
      mountFn({
        formDef: formOf([]),
        startedStore: store,
        widgetErrors,
        formHealth,
        onFormReady: (formHandle) => (handle = formHandle),
      });

      nameField().type('Ada');
      cy.then(() => handle.showStores?.([]));
      nameField().should('not.exist');
      cy.then(() => handle.showStores?.([store]));
      nameField().should('have.value', 'Ada');

      // Each component has its own listeners, so each one sends its health and its report.
      cy.get('@formHealth').should('have.been.calledTwice');
      cy.get('@widgetErrors').should('have.been.calledTwice');
      cy.then(() => expect(widgetErrorLinesOf(consoleError)).to.have.length(1));
    });

    it('leaves no subscription on the store, and does not mark the input with the focus as touched, when it goes away', () => {
      let handle!: FormHandle;
      const { store, actions, openSubscriptions } = startStore({
        formName: 'orders',
        widgets: [nameInput],
      });
      mountFn({
        formDef: formOf([]),
        startedStore: store,
        onFormReady: (formHandle) => (handle = formHandle),
      });

      nameField().focus();
      cy.then(() => expect(openSubscriptions()).to.be.greaterThan(0));
      cy.then(() => handle.showStores?.([]));
      nameField().should('not.exist');
      cy.then(() => afterTwoFrames()).then(() => {
        expect(openSubscriptions()).to.equal(0);
        expect(actions).to.deep.equal([]);
      });

      // The field is required and empty, so a touched field shows its error.
      cy.then(() => handle.showStores?.([store]));
      nameField().should('exist');
      nameErrors().should('not.exist');
      nameField().focus();
      nameField().blur();
      nameErrors().should('exist');
    });

    // Only Chromium sends a `change` when a script removes an input that the user changed.
    if (Cypress.isBrowser({ family: 'chromium' })) {
      it('does not write the part of a date that the user did not leave, when it goes away', () => {
        let handle!: FormHandle;
        const data = { date: '2025-01-15' };
        const { store, actions } = startStore({ formName: 'orders', widgets: [dateInput], data });
        mountFn({
          formDef: formOf([]),
          startedStore: store,
          onFormReady: (formHandle) => (handle = formHandle),
        });
        const dayPart = () => cy.get<HTMLInputElement>('input[data-type="day"]');

        dayPart()
          .should('have.value', '15')
          .then((part) => {
            part[0].focus();
            part[0].select();
            return typeAsUser('2');
          });
        dayPart().should('have.value', '2');
        cy.then(() => {
          actions.length = 0;
          handle.showStores?.([]);
        });

        dayPart().should('not.exist');
        cy.then(() => afterTwoFrames()).then(() => {
          expect(actions).to.deep.equal([]);
          expect(store.getState().data).to.deep.equal(data);
        });
      });
    }

    it('draws the widgets again for another store, and leaves the first store as it is', () => {
      let handle!: FormHandle;
      const first = startStore({ formName: 'orders', widgets: [nameInput], data: { name: 'Ada' } });
      const second = startStore({
        formName: 'invoices',
        widgets: [nameInput],
        data: { name: 'Grace' },
      });
      mountFn({
        formDef: formOf([]),
        startedStore: first.store,
        onFormReady: (formHandle) => (handle = formHandle),
      });

      // A browser sends the blur of an input with the focus that the form removes.
      nameField().should('have.value', 'Ada').focus();
      cy.then(() => handle.showStores?.([second.store]));

      nameField().should('have.value', 'Grace');
      cy.get('#invoices').should('exist');
      cy.get('#orders').should('not.exist');
      nameField().type(' Hopper');
      cy.then(() => {
        expect(second.store.getState().data).to.deep.equal({ name: 'Grace Hopper' });
        expect(first.store.getState().data).to.deep.equal({ name: 'Ada' });
        expect(first.actions).to.deep.equal([]);
        expect(first.openSubscriptions()).to.equal(0);
      });
    });

    it('acts on the store with the methods of its handle', () => {
      let handle!: FormHandle;
      const { store } = startStore({ formName: 'orders', widgets: [nameInput] });
      mountFn({
        formDef: formOf([]),
        startedStore: store,
        onFormReady: (formHandle) => (handle = formHandle),
      });

      nameField().should('have.value', '');
      cy.then(() => handle.setData({ name: 'Ada' }));
      nameField().should('have.value', 'Ada');
      cy.then(() => {
        expect(store.getState().data).to.deep.equal({ name: 'Ada' });
        expect(handle.getData()).to.deep.equal({ name: 'Ada' });
        handle.replaceDefinition?.(formOf([nameInput, saveButton]));
      });
      cy.get('[data-cy="save_button"]').should('exist');
      nameField().should('have.value', 'Ada');
    });

    it('reads the language from the store, and does not listen to the translator of the config', () => {
      const { store, actions } = startStore({
        formName: 'orders',
        widgets: [nameInput],
        lang: 'ar',
      });
      const translator = identityTranslator('en');
      const subscribe = cy.spy().as('subscribeToTranslator');
      const localization: I18nTranslator = {
        lang: 'en',
        translate: translator.translate,
        subscribe: (listener) => {
          subscribe();
          return translator.subscribe(listener);
        },
      };
      mountFn({ formDef: formOf([]), startedStore: store, localization });

      cy.get('#orders').should('have.attr', 'dir', 'rtl');
      cy.then(() => afterTwoFrames()).then(() => expect(actions).to.deep.equal([]));
      cy.then(() => store.dispatch({ type: 'SET_LANGUAGE', payload: { lang: 'en' } }));
      cy.get('#orders').should('have.attr', 'dir', 'ltr');
      cy.get('@subscribeToTranslator').should('not.have.been.called');
    });
  });

  describe('A form component without a started store', () => {
    it('creates its own store and starts it from the config', () => {
      const actions: Action['type'][] = [];
      const recordActions: Middleware<State, Action> = () => (next) => (action) => {
        actions.push(action.type);
        next(action);
      };
      mountFn({
        formDef: formOf([nameInput]),
        formName: 'formOfTheConfig',
        data: { name: 'Grace' },
        middlewares: [recordActions],
      });

      nameField().should('have.value', 'Grace');
      cy.get('#formOfTheConfig').should('exist');
      cy.then(() => {
        expect(actions.slice(0, 3)).to.deep.equal(['INITIALIZE', 'SET_DATA', 'SET_META']);
      });
    });
  });

  describe('A button with a click event and actionType "submit"', () => {
    [true, false].forEach((withStartedStore) => {
      const kindOfForm = withStartedStore ? 'with a started store' : 'without a started store';
      it(`sends its event before the submit, in one task, in a form ${kindOfForm}`, () => {
        const calls: string[] = [];
        const widgets = [nameInput, saveButton];
        const data = { name: 'Ada' };
        mountFn({
          formDef: formOf(widgets),
          data,
          startedStore: withStartedStore
            ? startStore({ formName: 'orders', widgets, data }).store
            : undefined,
          formEvent: (event: FormEvent) => {
            if (event.name === 'saveClicked') {
              calls.push('event');
            }
          },
          formSubmit: () => calls.push('submit'),
        });

        nameField().should('have.value', 'Ada');
        cy.get<HTMLButtonElement>('[data-cy="save_button"]').then((button) => {
          button[0].click();
          // No other task can run between the click and this line.
          expect(calls).to.deep.equal(['event', 'submit']);
        });
      });

      // Cypress sends a tap of the browser in Chromium only.
      if (Cypress.isBrowser({ family: 'chromium' })) {
        it(`sends its event and the submit after the blur of the input, when the user taps it in a form ${kindOfForm}`, () => {
          const calls: string[] = [];
          const widgets = [{ ...nameInput, on: { blur: 'nameLeft' } }, saveButton];
          mountFn({
            formDef: formOf(widgets),
            startedStore: withStartedStore
              ? startStore({ formName: 'orders', widgets }).store
              : undefined,
            formEvent: (event: FormEvent) => {
              calls.push(event.name);
            },
            formSubmit: () => calls.push('submit'),
          });

          nameField().type('Ada');
          // The browser sends this event directly after the `blur`, so the widget did not wait.
          cy.document().then((page) =>
            page.addEventListener('focusout', () => calls.push('focusout'), { once: true }),
          );
          cy.get<HTMLButtonElement>('[data-cy="save_button"]').then((button) => tap(button[0]));

          cy.wrap(calls).should('deep.equal', ['nameLeft', 'focusout', 'saveClicked', 'submit']);
        });
      }
    });
  });
};
