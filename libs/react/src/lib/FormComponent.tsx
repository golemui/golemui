import {
  type Action,
  FormContext,
  type FormEvent,
  type FormHealth,
  formHealth as watchFormHealth,
  type LayoutWidget,
  type ValidatorFn,
  type WithWidget,
  getDirectionFromLanguage,
  type FormSubmitEvent,
} from '@golemui/core';
import { type FormInitConfig } from '@golemui/core';
import { cloneObject } from '@golemui/core/internals';
import {
  forwardRef,
  type RefObject,
  useEffect,
  useId,
  useImperativeHandle,
  useLayoutEffect,
  useReducer,
  useRef,
  useState,
  useSyncExternalStore,
} from 'react';
import { DefaultFormHealthBoundary, type FormHealthBoundary } from './FormHealthBoundary';
import { ReactFormContextProvider } from './ReactFormContextProvider';
import WidgetErrorBoundary, { type WidgetErrorFallback } from './WidgetErrorBoundary';
import WidgetRenderer from './WidgetRenderer';

export interface FormComponentHandle {
  /**
   * Returns a copy of the form data, as a form event would carry it now: without the values of
   * hidden inputs. Before the form has started, it returns the data the form will start with.
   */
  getData: () => Record<string, any>;
  setData: (data: Record<string, any>) => void;
  setMeta: (meta: Record<string, any>) => void;
  /** Sets the form health. An errored health shows the boundary and freezes the form until `{ status: 'ok' }`. */
  setHealth: (health: FormHealth) => void;
  /**
   * Gives the form on the screen a new definition. The form keeps its data, its `meta`, its
   * language and what the user did. Each widget that stays in the same layout keeps its
   * component, so it keeps its DOM node, its focus and the text that the user types. A new
   * `config` object starts the form again and keeps none of these.
   *
   * It returns nothing. A definition that cannot be used shows in `formHealth` and in the health
   * boundary (the codes 20 to 23), and the form keeps the definition that it has. The next
   * definition that can be used clears that error. Until then a change of the data does not
   * compute the conditions and the texts again, and a language change only translates the
   * widgets that the form shows.
   *
   * Call it when the definition changes, and not at every render. The same definition again
   * changes nothing, and each call still costs the decode and the comparison of the whole
   * definition. While a definition waits (see below), each call also prints the console messages
   * of that definition again.
   *
   * Which widget stays:
   * - A widget of the new definition is the widget of before when it has the same uid. It keeps
   *   its prop overrides. It keeps its component, and it sends no `load` event, while it stays
   *   in the same layout. React builds a new component for a new parent element, so a widget
   *   that moves into another layout gets a new component: it loses its focus and a text that is
   *   not yet a value, and it sends `load` again. So do the widgets inside a layout that gets a
   *   new component. An input with no written uid has the uid `<path>-<type>`. Any other widget
   *   with no written uid has a uid from its position, so a widget that is added before it gives
   *   it another uid. Write a uid for each widget of a definition that changes.
   * - The value, the touched state, the validation result and the injected issues of an input
   *   belong to its path. They stay while the new definition has an input with that path. An
   *   input that keeps its uid and gets another path starts as a new input: it gets a new
   *   component, and it sends `load` again.
   * - A widget that keeps its uid and gets another type gets a new component of that type, also
   *   when the widget loaders give the same component for both types, and it sends `load` again.
   *   A widget with another uid is another widget, so it gets a new component too.
   * - An issue that a widget reported itself, such as a date that it rejected, is removed unless
   *   an input at its path has the same uid and the same type in both definitions.
   * - The override of a prop is removed when the new definition gives that prop another value.
   *   Every override of a widget is removed when its `kind` or its `type` changed.
   * - A form that the user touched is validated again when a visible input that stays has
   *   another validator or another path. A form that the user has not touched is not validated.
   * - The widget types of a new definition load with the `widgetLoaders` of the config. A type
   *   with no loader, and a type whose load fails, give the error code 30. The form does not try
   *   that load again while it shows the widget with that type. A new `config` object tries it
   *   again.
   *
   * The data:
   * - The value of an input that the new definition does not have is removed from the data, and
   *   an entry of an array becomes `undefined`. An object that has no key after the removal is
   *   removed too, unless it is an item of a list. The value of an input that stays does not
   *   change. A repeater that stays does not keep the value of a row input that is gone.
   * - The form computes the new definition without the values that it removes. So a text of the
   *   new definition that reads such a value shows it after `setData` set it again.
   * - Send the definition first, and then call `setData` with the data that must stay. With
   *   more than one definition, send the definitions first and the data after the last one. This
   *   order gives the same data whether a definition waited or not.
   *
   * A definition that waits. The new definition changes the form only when the form can compute
   * its widgets. Until then it waits, and the form stays as it is: its widgets, its data, its
   * prop overrides and what the user did. `formHealth` is errored while a definition waits, and
   * that is how a host knows it. A newer definition takes the place of a definition that waits.
   * - A text or a condition of the new definition cannot be computed with the data of the form,
   *   for example a text that reads `$form.contact.name` while the data has no `contact`. The
   *   form computes the definition again at each change of the data, so `setData` with that
   *   value shows the new definition.
   * - The form has an error that only the host clears: a code that `setHealth` set, a widget that
   *   could not be loaded, or a validator that failed. `setHealth({ status: 'ok' })` computes the
   *   definition at once. A definition that cannot be used in that time changes nothing, and
   *   only a `console.error` reports it.
   * - When the form computes a definition that waited, it removes the values of the inputs that
   *   the definition does not have, also a text that the user typed into such an input in that
   *   time. A value that `setData` set in that time stays while no widget changes it. A plain
   *   object of that data stays too, also when the removal leaves it with no key. A row that the
   *   user removes in a repeater is no change of the other rows of that data.
   * - Data that `setData` sends between two definitions of one wait stays, also at the path of
   *   an input that only the first of them has. And `setData({ ...getData(), key })` in that time
   *   sends the values of the inputs of before again, so they stay. A host that adds a key in
   *   this way does it before it sends the definition.
   * - Every other call applies to the definition that the form shows. So the callback of a form
   *   event cannot set a prop of a widget that only the waiting definition has: the form warns
   *   that it found no widget. The `load` event of that widget comes when the form shows it.
   *
   * The objects of a definition. The form keeps the objects of a definition and reads them again
   * when the next definition comes. So do not change an object of a definition after it was
   * sent. To change a widget, send new objects for the values that change. A host that changes
   * its own definition object sends a plain copy each time: the JSON text, or
   * `structuredClone(definition)` when the definition is plain data.
   *
   * A widget whose values are the same in the new definition is not built again and does not
   * render again. Two lists, or two plain objects, are the same when they have the same keys in
   * the same order, each with the same value. Any other object, such as a `Date` or an instance
   * of a class, is the same only when it is the same object. An object that a state library made
   * observable or reactive is not plain data, so send a plain copy of it, for example the result
   * of `toJS` of MobX. The form reads every own key of a value of a definition, also a key that
   * is not enumerable and a key that is a symbol, so a getter under such a key runs.
   *
   * A call from a `useEffect` of the host right after a new `config`, through an object ref
   * (`useRef`) that the host passes as `ref`, goes to the form of that config, as a `setData`
   * call does. A callback ref gets the handle of the new form one render later, so a call
   * through a handle that a callback ref stored is lost in that effect. The new form mounts its
   * widgets after the calls of that effect. So when the effect sends a definition that the form
   * can show at once, the new form shows that definition first: a widget that only
   * `config.formDef` has never mounts, and each `load` event has the event name of the new
   * definition. At the first mount, the form renders `config.formDef` before the effects of the
   * host run, so a definition that must show from the start belongs in `config.formDef`. After
   * a `setHealth` call in that effect, the form keeps each later call until it has started, so
   * `getData` before the start does not show the removal of the new definition.
   *
   * @param formDef - The new definition, in the format of `config.formDef`: a JSON text, or an
   * object whose `form` is a list of widgets or a layout.
   *
   * @example
   * ```tsx
   * const formRef = useRef<FormComponentHandle>(null);
   * const showVatField = () => {
   *   formRef.current?.replaceDefinition({ form: [nameInput, vatInput] });
   *   // The input `name` keeps the text that the user typed, and `vat` is new.
   * };
   * return <GuiForm ref={formRef} config={config} />;
   * ```
   */
  replaceDefinition: (formDef: FormInitConfig['formDef']) => void;
}

export interface FormComponentProps {
  config: FormInitConfig<React.ComponentType<WithWidget>>;
  validators: ValidatorFn<any>;
  formEvent?: (event: FormEvent) => void;
  formSubmit?: (event: FormSubmitEvent) => void;
  formHealth?: (error: FormHealth) => void;
  /** Wraps the form and renders the error UI for an errored {@link FormHealth}. Defaults to {@link DefaultFormHealthBoundary} (a red banner). In headless mode the default renders the form only. */
  formHealthBoundary?: FormHealthBoundary;
  autocomplete?: string;
  /**
   * Renders the widget tree without the `div.gui-form` and `form` wrapper, for a host that
   * cannot render DOM elements (a terminal or native renderer). `autocomplete` has no effect in
   * this mode, and a submit button has to call the `onSubmit` of `useActionWidget` itself. The
   * default error UI renders DOM elements, so in this mode it shows nothing unless
   * `formHealthBoundary` and `widgetErrorFallback` are passed. The errors are still logged.
   */
  headless?: boolean;
  /** Replacement UI for a widget that threw. Defaults to {@link DefaultWidgetErrorFallback}, which renders DOM elements. In headless mode the default renders nothing. */
  widgetErrorFallback?: WidgetErrorFallback;
}

type WidgetComponent = React.ComponentType<WithWidget>;

/** The three callbacks the subscriptions forward to, read through a ref so a new callback identity never resubscribes. */
type FormCallbacks = Pick<FormComponentProps, 'formEvent' | 'formSubmit' | 'formHealth'>;

/**
 * Everything one store initialization produces, kept in one state value so the tree key,
 * the provider value, and the subscriptions can never mix two initializations.
 */
type FormInstance = {
  context: FormContext<WidgetComponent>;
  store: FormContext<WidgetComponent>['store'];
  /** The React key of the widget tree. Every initialization increments it, so the whole
   * tree is destroyed and recreated and every widget subscribes to the store INITIALIZE
   * ran on. */
  generation: number;
  /** The formName INITIALIZE ran with. The `form` element takes its id from here, so the id
   * always matches the DOM ids of the widgets of this store. */
  formName: string;
  /** The exact prop identities this instance was initialized with, compared by the reinit effect. */
  config: FormInitConfig<WidgetComponent>;
  validators: ValidatorFn<any>;
  /** The handle of this instance. It is one object, so the ref of the host holds the same handle
   * before and after React commits the instance. */
  handle: FormComponentHandle;
  subscribe: (onStoreChange: () => void) => () => void;
  getFormLayout: () => LayoutWidget<string>;
  getLang: () => string;
  getHealthError: () => FormHealth | null;
};

type FormStore = FormInstance['store'];

/** The store action of a handle call. */
type HandleAction = Extract<
  Action,
  { type: 'SET_DATA' | 'SET_META' | 'SET_FORM_HEALTH' | 'REPLACE_DEFINITION' }
>;

/** What the handles of one form component share. */
type HandleState = {
  /** The store of the instance that the component created and React has not committed yet. */
  uncommittedStore: FormStore | null;
  /** The calls to that store, in call order. They are applied when React commits its instance. */
  keptCalls: HandleAction[];
  /** How many of the kept calls the store has got. `getData` replays only the calls after them. */
  appliedCount: number;
};

function createFormInstance(
  config: FormInitConfig<WidgetComponent>,
  validators: ValidatorFn<any>,
  generatedFormName: string,
  generation: number,
  handleState: HandleState,
): FormInstance {
  const formName = config.formName ?? generatedFormName;
  const context = new FormContext<WidgetComponent>();
  context.initialize(
    config.widgetLoaders,
    config.middlewares ?? [],
    validators,
    config.validateOn ?? 'eager',
    config.itemRenderers ?? {},
    config.localization,
    config.dependencies ?? {},
    config.functions ?? {},
    config.expressionPolicy ?? 'warn',
    config.metaScopeRoots,
  );
  // Dispatching during render is safe here: the store was created one line above and has
  // no subscribers yet, so these stay private to this instance. Running init in render
  // (not in an effect) is what gives a server render a populated store.
  const store = context.store;
  store.dispatch({ type: 'INITIALIZE', payload: { formName, formDef: config.formDef } });
  store.dispatch({ type: 'SET_DATA', payload: { data: config.data ?? {} } });
  store.dispatch({ type: 'SET_META', payload: { meta: config.meta ?? {} } });

  // While a derive error is active the reducer allocates a new errored object on every
  // dispatch, so the snapshot returns the cached one while message and code are unchanged.
  let lastHealthError: FormHealth | null = null;

  return {
    context,
    store,
    generation,
    formName,
    config,
    validators,
    handle: createHandle(context, handleState),
    subscribe: (onStoreChange) => {
      const subscription = store.state$.subscribe(onStoreChange);
      return () => subscription.unsubscribe();
    },
    getFormLayout: () => store.getState().formDef.form,
    getLang: () => store.getState().lang,
    getHealthError: () => {
      const health = store.getState().formHealth;
      if (health.status !== 'errored') {
        lastHealthError = null;
        return null;
      }
      const isSameError =
        lastHealthError?.status === 'errored' &&
        lastHealthError.message === health.message &&
        lastHealthError.code === health.code;
      if (!isSameError) {
        lastHealthError = health;
      }
      return lastHealthError;
    },
  };
}

/**
 * Creates the handle of one store. Each call goes to that store, so a late call through the
 * handle of a replaced form never reaches the form of a newer config.
 */
function createHandle(
  context: FormContext<WidgetComponent>,
  handleState: HandleState,
): FormComponentHandle {
  const store = context.store;
  const dispatchOrKeep = (action: HandleAction) => {
    // An uncommitted store has no health subscription yet. A health call is applied after the
    // subscription exists, so the host gets the health of the started form first. Each call
    // after a kept call is kept too, so the call order stays.
    const isKept =
      store === handleState.uncommittedStore &&
      (action.type === 'SET_FORM_HEALTH' || handleState.keptCalls.length > 0);
    if (isKept) {
      handleState.keptCalls.push(action);
      return;
    }
    store.dispatch(action);
  };
  return {
    getData: () => {
      if (store !== handleState.uncommittedStore) {
        return context.getData();
      }
      // Before the start: the data of the last kept setData call, else the data the store has.
      // During the start, the store has the result of the calls that it got, also a removal.
      let data = store.getState().data;
      for (const action of handleState.keptCalls.slice(handleState.appliedCount)) {
        if (action.type === 'SET_DATA') {
          data = action.payload.data;
        }
      }
      return cloneObject(data);
    },
    setData: (data) => dispatchOrKeep({ type: 'SET_DATA', payload: { data } }),
    setMeta: (meta) => dispatchOrKeep({ type: 'SET_META', payload: { meta } }),
    setHealth: (health) =>
      dispatchOrKeep({ type: 'SET_FORM_HEALTH', payload: { formHealth: health } }),
    replaceDefinition: (formDef) =>
      dispatchOrKeep({ type: 'REPLACE_DEFINITION', payload: { formDef } }),
  };
}

// Effects never run during a server render, and renderToString warns on useLayoutEffect.
const useBrowserLayoutEffect = typeof document === 'undefined' ? useEffect : useLayoutEffect;

// The default error UI renders DOM elements, which a headless host cannot draw. The errors
// still reach the console through FormSubscriptions and WidgetErrorBoundary.
const HeadlessFormHealthBoundary: FormHealthBoundary = ({ children }) => children;
const headlessWidgetErrorFallback: WidgetErrorFallback = () => null;

/**
 * Subscribes to the form events, the submit events and the form health. Renders nothing.
 *
 * It is the first child of the form, so its effect runs before every widget effect and
 * catches the `load` events of the first commit. In the browser it is a layout effect, so
 * the subscriptions also exist before the first paint, when the user can start to click.
 */
function FormSubscriptions({
  instance,
  callbacksRef,
}: {
  instance: FormInstance;
  callbacksRef: RefObject<FormCallbacks>;
}) {
  useBrowserLayoutEffect(() => {
    const eventSub = instance.context.events$.subscribe((event) =>
      callbacksRef.current.formEvent?.(event),
    );
    const submitSub = instance.context.submit$.subscribe((event) =>
      callbacksRef.current.formSubmit?.(event),
    );
    const healthSub = watchFormHealth(instance.store.state$).subscribe((health) => {
      if (health.status === 'errored') {
        console.error('GolemUI form failed to initialize:', health.message);
      }
      callbacksRef.current.formHealth?.(health);
    });
    return () => {
      eventSub.unsubscribe();
      submitSub.unsubscribe();
      healthSub.unsubscribe();
    };
    // callbacksRef is a ref object, its identity never changes, so only `instance` resubscribes.
  }, [instance, callbacksRef]);

  return null;
}

export const FormComponent = forwardRef<FormComponentHandle, FormComponentProps>(
  function FormComponent(
    {
      config,
      validators,
      formHealth,
      formEvent,
      formSubmit,
      formHealthBoundary,
      autocomplete,
      headless,
      widgetErrorFallback,
    },
    ref,
  ) {
    // useId gives the same id on the server and the hydrating client, so an omitted
    // formName still produces matching markup. The id never changes for this component, so
    // every config without a formName gets the same one.
    const generatedFormName = useId();
    // One mutable object for the life of the component. It is a state value, so the first
    // instance gets it in the first render.
    const [handleState] = useState<HandleState>(() => ({
      uncommittedStore: null,
      keptCalls: [],
      appliedCount: 0,
    }));
    const [instance, setInstance] = useState(() =>
      createFormInstance(config, validators, generatedFormName, 0, handleState),
    );
    // Renders the form again after the kept calls of a start.
    const [, renderAfterKeptCalls] = useReducer((renders: number) => renders + 1, 0);

    const callbacksRef = useRef({ formHealth, formEvent, formSubmit });
    callbacksRef.current = { formHealth, formEvent, formSubmit };

    const formLayoutField = useSyncExternalStore(
      instance.subscribe,
      instance.getFormLayout,
      instance.getFormLayout,
    );
    const lang = useSyncExternalStore(instance.subscribe, instance.getLang, instance.getLang);
    const healthError = useSyncExternalStore(
      instance.subscribe,
      instance.getHealthError,
      instance.getHealthError,
    );
    const direction = getDirectionFromLanguage(lang);

    // Reinit only when the config or validators object identity changes. The run after the
    // first mount compares the identities the lazy initializer recorded and does nothing.
    // Creation stays outside the setState updater, which has to be pure.
    useEffect(() => {
      if (instance.config === config && instance.validators === validators) {
        return;
      }
      const nextInstance = createFormInstance(
        config,
        validators,
        generatedFormName,
        instance.generation + 1,
        handleState,
      );
      handleState.uncommittedStore = nextInstance.store;
      handleState.keptCalls = [];
      // The effects of the host for this config run after this effect and before the next render.
      // So an object ref gets the handle of the new form here, and not only in the next commit.
      if (ref && typeof ref !== 'function') {
        ref.current = nextInstance.handle;
      }
      setInstance(nextInstance);
      // `ref` is not in the list: a new ref identity must not start the form again.
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [config, validators, generatedFormName, instance, handleState]);

    // Browser-only subscription: a language change reaches the render through the store.
    useEffect(() => {
      const unsubscribeI18n = instance.context.localization.subscribe((newLang) => {
        instance.store.dispatch({ type: 'SET_LANGUAGE', payload: { lang: newLang } });
      });
      return () => unsubscribeI18n();
    }, [instance]);

    useImperativeHandle(ref, () => instance.handle, [instance]);

    // After useImperativeHandle, so the ref of the host holds the handle of this instance when a
    // host callback reacts to a kept call. FormSubscriptions is a child, so its health
    // subscription exists here.
    useBrowserLayoutEffect(() => {
      if (handleState.uncommittedStore !== instance.store) {
        return;
      }
      // The store still counts as uncommitted during the loop. So a call that a host callback
      // makes during the loop is added to the list, and the loop applies it in call order.
      const keptCalls = handleState.keptCalls;
      try {
        for (let index = 0; index < keptCalls.length; index += 1) {
          // Counted before the dispatch, because a host callback can read the data during it.
          handleState.appliedCount = index + 1;
          instance.store.dispatch(keptCalls[index]);
        }
      } finally {
        // Also after a dispatch that throws, or every later call would be kept and never applied.
        handleState.keptCalls = [];
        handleState.appliedCount = 0;
        handleState.uncommittedStore = null;
      }
      if (keptCalls.length > 0) {
        // When a call was kept before the render of this commit, that render left out the widget
        // tree, and the next render mounts it. In the browser, that render comes before the paint.
        renderAfterKeptCalls();
      }
    }, [instance, handleState]);

    const onFormSubmit = (e: React.FormEvent<HTMLFormElement>) => {
      e.preventDefault();
      instance.context.emitSubmitEvent();
    };

    // Always render the form inside the boundary so a recovered health clears the error in place.
    const Boundary =
      formHealthBoundary ?? (headless ? HeadlessFormHealthBoundary : DefaultFormHealthBoundary);
    const errorFallback =
      widgetErrorFallback ?? (headless ? headlessWidgetErrorFallback : undefined);

    // A kept call can change what the form shows, for example with a new definition. So when
    // calls were kept before this render, the widgets mount after them, and no widget of the
    // state before them sends `load`. Once a call is kept, the list is not empty until the layout
    // effect above has applied it.
    const waitsForKeptCalls =
      handleState.uncommittedStore === instance.store && handleState.keptCalls.length > 0;

    const widgetTree = !waitsForKeptCalls && formLayoutField && (
      <WidgetErrorBoundary
        key={instance.generation}
        widget={formLayoutField}
        fallback={errorFallback}
      >
        <WidgetRenderer widget={formLayoutField} />
      </WidgetErrorBoundary>
    );

    return (
      <ReactFormContextProvider formContext={instance.context} widgetErrorFallback={errorFallback}>
        <FormSubscriptions instance={instance} callbacksRef={callbacksRef} />
        <Boundary health={healthError ?? { status: 'ok' }}>
          {headless ? (
            // One element for a custom boundary, also while the widgets wait for the kept calls.
            // eslint-disable-next-line react/jsx-no-useless-fragment
            <>{widgetTree}</>
          ) : (
            <div className="gui-form">
              <form
                id={instance.formName}
                noValidate
                dir={direction}
                autoComplete={autocomplete}
                onSubmit={onFormSubmit}
              >
                {widgetTree}
              </form>
            </div>
          )}
        </Boundary>
      </ReactFormContextProvider>
    );
  },
);

export default FormComponent;
