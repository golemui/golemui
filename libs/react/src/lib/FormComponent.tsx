import {
  type Action,
  FormContext,
  type FormEvent,
  type FormHealth,
  formHealth as watchFormHealth,
  type LayoutWidget,
  type ValidatorFn,
  type WidgetErrors,
  widgetErrors as watchWidgetErrors,
  type WithWidget,
  getDirectionFromLanguage,
  type FormSubmitEvent,
} from '@golemui/core';
import { type FormInitConfig } from '@golemui/core';
import {
  cloneObject,
  createWidgetErrorLogger,
  createWidgetErrorSource,
  type FormStore,
  hasSubmitAction,
  warnOfInnerFormSubmit,
  type WidgetErrorSource,
} from '@golemui/core/internals';
import {
  forwardRef,
  type RefObject,
  useEffect,
  useId,
  useImperativeHandle,
  useLayoutEffect,
  useMemo,
  useReducer,
  useRef,
  useState,
  useSyncExternalStore,
} from 'react';
import { DefaultFormHealthBoundary, type FormHealthBoundary } from './FormHealthBoundary.js';
import { ReactFormContextProvider } from './ReactFormContextProvider.js';
import WidgetErrorBoundary, { type WidgetErrorFallback } from './WidgetErrorBoundary.js';
import WidgetRenderer from './WidgetRenderer.js';

export interface FormComponentHandle {
  /**
   * Returns a copy of the form data, as a form event would carry it now: without the values of
   * hidden inputs. Before the form has started, it returns the data the form will start with.
   */
  getData: () => Record<string, any>;
  setData: (data: Record<string, any>) => void;
  setMeta: (meta: Record<string, any>) => void;
  /**
   * Sets the form health. An errored health shows the boundary, freezes the form and stops its
   * submit event until `{ status: 'ok' }`.
   */
  setHealth: (health: FormHealth) => void;
  /** Gives the form a new definition and keeps its data and what the user did. A widget with the same uid, type and path keeps its component. */
  replaceDefinition: (formDef: FormInitConfig['formDef']) => void;
}

export interface FormComponentProps {
  config: FormInitConfig<React.ComponentType<WithWidget>>;
  validators: ValidatorFn<any>;
  formEvent?: (event: FormEvent) => void;
  formSubmit?: (event: FormSubmitEvent) => void;
  formHealth?: (error: FormHealth) => void;
  /**
   * Gets the errors of the widgets, by the uid of each widget with an error: the errors of the
   * started form first, also when no widget has one, then each change. Not called during a server
   * render.
   */
  widgetErrors?: (report: WidgetErrors) => void;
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
  /**
   * Replacement UI for a widget that threw, and for a widget with an error and no computed values.
   * Defaults to {@link DefaultWidgetErrorFallback}, which renders DOM elements. In headless mode
   * the default renders nothing.
   */
  widgetErrorFallback?: WidgetErrorFallback;
  /**
   * Renders a `div` with the `id` and the `dir` of the form in the place of the `<form>` when the
   * definition has no action with `actionType: 'submit'`. Without it, every definition gets a
   * `<form>`. With it, the native `submit` event stops at the `<form>`.
   *
   * @internal
   */
  formOnlyWithSubmit?: boolean;
  /**
   * A form store that the host created and started. The form shows this store: it creates no store,
   * and it sends no action of its own when it starts or goes away. A widget can still report an
   * error of its value, or that it cannot be loaded. Of the `config`, the form reads only
   * `widgetLoaders`, `itemRenderers`, `localization` and `dependencies`. The form name and the
   * language come from the store.
   *
   * After a change to another store, the handle of the `ref` acts on the store of before until the
   * effects of that render ran.
   *
   * @internal
   */
  startedStore?: FormStore;
}

type WidgetComponent = React.ComponentType<WithWidget>;

/** The callbacks the subscriptions forward to, read through a ref so a new callback identity never resubscribes. */
type FormCallbacks = Pick<
  FormComponentProps,
  'formEvent' | 'formSubmit' | 'formHealth' | 'widgetErrors'
>;

/**
 * Everything one store initialization produces, kept in one state value so the tree key,
 * the provider value, and the subscriptions can never mix two initializations.
 */
type FormInstance = {
  context: FormContext<WidgetComponent>;
  store: FormStore;
  /** The store of the host that this instance shows. Undefined when the instance has its own. */
  startedStore: FormStore | undefined;
  /** The React key of the widget tree. Every instance increments it, so the whole tree is
   * destroyed and recreated and every widget subscribes to the store of this instance. */
  generation: number;
  /** The formName of the start of the store. The `form` element takes its id from here, so the id
   * always matches the DOM ids of the widgets of this store. */
  formName: string;
  /** The exact prop identities this instance was initialized with, compared by the reinit effect. */
  config: FormInitConfig<WidgetComponent>;
  validators: ValidatorFn<any>;
  /** The handle of this instance. It is one object, so the ref of the host holds the same handle
   * before and after React commits the instance. */
  handle: FormComponentHandle;
  /** The errors of single widgets of this store, for the renderers. */
  widgetErrorSource: WidgetErrorSource;
  /** Writes a console line for each new error of a widget. One for each store, so a second
   * subscription to the same store writes no line again. */
  logWidgetErrors: (errors: WidgetErrors) => void;
  subscribe: (onStoreChange: () => void) => () => void;
  getFormLayout: () => LayoutWidget<string>;
  getLang: () => string;
  getHealthError: () => FormHealth | null;
};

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

/** Creates the store of the form from the config and starts it. */
function startOwnStore(
  context: FormContext<WidgetComponent>,
  config: FormInitConfig<WidgetComponent>,
  validators: ValidatorFn<any>,
  formName: string,
) {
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
}

function createFormInstance(
  config: FormInitConfig<WidgetComponent>,
  validators: ValidatorFn<any>,
  generatedFormName: string,
  generation: number,
  handleState: HandleState,
  startedStore: FormStore | undefined,
): FormInstance {
  const context = new FormContext<WidgetComponent>();
  let formName: string;
  if (startedStore) {
    context.useStore(
      startedStore,
      config.widgetLoaders,
      config.itemRenderers ?? {},
      config.localization,
      config.dependencies ?? {},
    );
    formName = startedStore.getState().formName;
  } else {
    formName = config.formName ?? generatedFormName;
    startOwnStore(context, config, validators, formName);
  }
  const store = context.store;

  // While a derive error is active the reducer allocates a new errored object on every
  // dispatch, so the snapshot returns the cached one while message and code are unchanged.
  let lastHealthError: FormHealth | null = null;

  return {
    context,
    store,
    startedStore,
    generation,
    formName,
    config,
    validators,
    handle: createHandle(context, handleState),
    widgetErrorSource: createWidgetErrorSource(store),
    logWidgetErrors: createWidgetErrorLogger(store),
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
 * Creates the handle of one instance. Each call goes to its store, so a late call through the
 * handle of a replaced form never reaches a form with another store.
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
 * Subscribes to the form events, the submit events, the form health and the errors of the
 * widgets. Renders nothing.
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
    // React runs the cleanup of a layout effect before it removes the elements of the form. So the
    // form context knows that the form is gone when the browser sends the blur of a removed input.
    instance.context.isFormGone = false;
    const eventSub = instance.context.events$.subscribe((event) =>
      callbacksRef.current.formEvent?.(event),
    );
    const submitSub = instance.context.submit$.subscribe((event) =>
      callbacksRef.current.formSubmit?.(event),
    );
    const healthSub = watchFormHealth(instance.store.state$).subscribe((health) => {
      // A code from 1000 in a started store is an error that the host of the store set itself.
      const isErrorOfHost =
        instance.startedStore !== undefined && health.status === 'errored' && health.code >= 1000;
      if (health.status === 'errored' && !isErrorOfHost) {
        console.error('GolemUI form failed to initialize:', health.message);
      }
      callbacksRef.current.formHealth?.(health);
    });
    const widgetErrorsSub = watchWidgetErrors(instance.store.state$).subscribe((report) => {
      instance.logWidgetErrors(report);
      callbacksRef.current.widgetErrors?.(report);
    });
    return () => {
      instance.context.isFormGone = true;
      eventSub.unsubscribe();
      submitSub.unsubscribe();
      healthSub.unsubscribe();
      widgetErrorsSub.unsubscribe();
    };
    // callbacksRef is a ref object, its identity never changes, so only `instance` resubscribes.
  }, [instance, callbacksRef]);

  return null;
}

/**
 * The `<form>` of a page of a running app. An element around the app must not take its `submit` for
 * its own, so the event stops here.
 *
 * React listens at its root, so an element between the `<form>` and that root gets the event before
 * an `onSubmit` can stop it. A native listener on the `<form>` does the complete work instead. It is
 * in a component of its own because a form health boundary can remove the `<form>` and show a new
 * one later, and each new element needs the listener.
 */
function AppPageForm({
  context,
  children,
  ...attributes
}: Omit<React.ComponentPropsWithoutRef<'form'>, 'onSubmit'> & {
  context: FormContext<WidgetComponent>;
}) {
  const formRef = useRef<HTMLFormElement>(null);

  // A layout effect, so the listener exists before the user can submit.
  useBrowserLayoutEffect(() => {
    const form = formRef.current;
    const onSubmit = (event: Event) => {
      if (event.target !== form) {
        return;
      }
      event.preventDefault();
      event.stopPropagation();
      context.emitSubmitEvent();
    };
    form?.addEventListener('submit', onSubmit);
    return () => form?.removeEventListener('submit', onSubmit);
  }, [context]);

  return (
    <form {...attributes} ref={formRef}>
      {children}
    </form>
  );
}

export const FormComponent = forwardRef<FormComponentHandle, FormComponentProps>(
  function FormComponent(
    {
      config,
      validators,
      formHealth,
      formEvent,
      formSubmit,
      widgetErrors,
      formHealthBoundary,
      autocomplete,
      headless,
      widgetErrorFallback,
      formOnlyWithSubmit,
      startedStore,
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
      createFormInstance(config, validators, generatedFormName, 0, handleState, startedStore),
    );
    // Renders the form again after the kept calls of a start.
    const [, renderAfterKeptCalls] = useReducer((renders: number) => renders + 1, 0);

    const callbacksRef = useRef<FormCallbacks>({ formHealth, formEvent, formSubmit, widgetErrors });
    callbacksRef.current = { formHealth, formEvent, formSubmit, widgetErrors };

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
    // The definition decides, so the element stays while the user changes the data.
    const definitionHasSubmit = useMemo(
      () => !!formLayoutField && hasSubmitAction(formLayoutField),
      [formLayoutField],
    );
    const rendersForm = !formOnlyWithSubmit || definitionHasSubmit;

    // Reinit only when the identity of the config, of the validators or of the started store
    // changes. The run after the first mount compares the identities the lazy initializer
    // recorded and does nothing. Creation stays outside the setState updater, which has to be pure.
    useEffect(() => {
      if (
        instance.config === config &&
        instance.validators === validators &&
        instance.startedStore === startedStore
      ) {
        return;
      }
      const nextInstance = createFormInstance(
        config,
        validators,
        generatedFormName,
        instance.generation + 1,
        handleState,
        startedStore,
      );
      // The calls to a started store are not kept, because the host can also dispatch to it and the
      // actions must keep their order.
      handleState.uncommittedStore = startedStore ? null : nextInstance.store;
      handleState.keptCalls = [];
      // The effects of the host for this config run after this effect and before the next render.
      // So an object ref gets the handle of the new form here, and not only in the next commit.
      if (ref && typeof ref !== 'function') {
        ref.current = nextInstance.handle;
      }
      setInstance(nextInstance);
      // `ref` is not in the list: a new ref identity must not start the form again.
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [config, validators, startedStore, generatedFormName, instance, handleState]);

    // Browser-only subscription: a language change reaches the render through the store. The host
    // that started a store sets its language.
    useEffect(() => {
      if (instance.startedStore) {
        return undefined;
      }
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
      // React sends this handler the submit of a `<form>` in a portal of a widget, which is not
      // this form.
      if (e.target !== e.currentTarget) {
        return;
      }
      e.preventDefault();
      instance.context.emitSubmitEvent();
    };

    // The browser stops the submit of a `<form>` inside this one at this form, so the handler above
    // never gets it. Only a capture handler sees it. HTML does not allow a form inside a form.
    const onInnerFormSubmit = (e: React.FormEvent<HTMLFormElement>) => {
      if (e.target !== e.currentTarget) {
        warnOfInnerFormSubmit(instance.formName, e.target);
      }
    };

    const formAttributes = {
      id: instance.formName,
      noValidate: true,
      dir: direction,
      autoComplete: autocomplete,
      onSubmitCapture: onInnerFormSubmit,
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

    let formRoot: React.ReactNode;
    if (!rendersForm) {
      formRoot = (
        <div id={instance.formName} dir={direction}>
          {widgetTree}
        </div>
      );
    } else if (formOnlyWithSubmit) {
      formRoot = (
        <AppPageForm {...formAttributes} context={instance.context}>
          {widgetTree}
        </AppPageForm>
      );
    } else {
      formRoot = (
        <form {...formAttributes} onSubmit={onFormSubmit}>
          {widgetTree}
        </form>
      );
    }

    return (
      <ReactFormContextProvider
        formContext={instance.context}
        widgetErrorSource={instance.widgetErrorSource}
        widgetErrorFallback={errorFallback}
      >
        <FormSubscriptions instance={instance} callbacksRef={callbacksRef} />
        <Boundary health={healthError ?? { status: 'ok' }}>
          {headless ? (
            // One element for a custom boundary, also while the widgets wait for the kept calls.
            // eslint-disable-next-line react/jsx-no-useless-fragment
            <>{widgetTree}</>
          ) : (
            <div className="gui-form">{formRoot}</div>
          )}
        </Boundary>
      </ReactFormContextProvider>
    );
  },
);

export default FormComponent;
