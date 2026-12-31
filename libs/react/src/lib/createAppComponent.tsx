import {
  type AppRootParts,
  type AppTexts,
  type AppViewSource,
  type AppViewState,
  type AppViewSurface,
  connectAppRoot,
  createAppFormConfig,
  createAppViewSource,
  dialogTitleId,
  followVisibility,
  type GuiAppRuntime,
  isHidden,
  leaveTitleId,
  loadSurfaceWidgets,
  pageErrorContent,
  widgetErrorContent,
} from '@golemui/apps/internals';
import type { AppRuntimeView } from '@golemui/apps/runtime';
import {
  type FormInitConfig,
  getDirectionFromLanguage,
  type ValidatorFn,
  type WithWidget,
} from '@golemui/core';
import type { WidgetSetDefinition } from '@golemui/core/internals';
import {
  type ComponentPropsWithoutRef,
  type ComponentType,
  type ReactNode,
  type RefObject,
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
} from 'react';
import { AppErrorBoundary, type AppErrorView } from './AppErrorBoundary.js';
import { DefaultAppErrorView, DefaultWidgetErrorView } from './default-app-error-views.js';
import { FormComponent } from './FormComponent.js';
import type { FormHealthBoundary } from './FormHealthBoundary.js';
import { useBrowserLayoutEffect } from './hooks/internal/use-browser-layout-effect.js';
import type { ReactItemRenderer } from './item-renderers/item-renderers.js';
import { cn } from './utils/cn.js';
import type { WidgetErrorFallback } from './WidgetErrorBoundary.js';

/** Draws what the user sees in the place of one widget that has an error. */
export type WidgetErrorView = WidgetErrorFallback;

/** The props of the part `dialog` of an {@link AppWidgetSet}. */
export interface AppDialogProps {
  /** The DOM id for the element of the title. */
  titleId: string;
  title: string;
  /** The widgets of the dialog. */
  children: ReactNode;
  /**
   * Runs when the user closed the dialog, for example with Escape. It can also run after the
   * component closed the dialog, and then it does nothing.
   */
  onClose(): void;
}

/** The props of the part `leaveDialog` of an {@link AppWidgetSet}. */
export interface AppLeaveDialogProps {
  /** The DOM id for the element of the title. */
  titleId: string;
  texts: AppTexts;
  /** Runs when the user answers. Escape is the answer `stay`. As `onClose`, it can also run later. */
  onAnswer(answer: 'leave' | 'stay'): void;
}

/**
 * What the component needs of a widget set: its widgets, and the parts that draw with them.
 *
 * Each of the two dialogs has a native `<dialog>` with the `titleId` in `aria-labelledby`. The
 * component finds it by this id, and closes it when the runtime closes the dialog.
 */
export type AppWidgetSet = WidgetSetDefinition<ComponentType<WithWidget>, any> &
  AppRootParts & {
    /** Draws an open modal dialog with a title. */
    dialog: ComponentType<AppDialogProps>;
    /**
     * Draws the question about unsaved changes as an open alert dialog, with the first focus on the
     * button that keeps the page.
     */
    leaveDialog: ComponentType<AppLeaveDialogProps>;
  };

/**
 * The props of a component that {@link createAppComponent} makes. Each other prop is an attribute of
 * the root element, a `<div class="gui-app">`: `className`, `style`, `id`, `data-*` and so on.
 *
 * @typeParam Dependencies - The services that the widgets of the widget set read.
 */
export interface WidgetSetAppProps<Dependencies extends object = object>
  extends Omit<ComponentPropsWithoutRef<'div'>, 'children' | 'dangerouslySetInnerHTML'> {
  /**
   * The runtime to show. The component starts it after its first render, and stops it when React
   * removes the component or when another runtime comes. With `undefined` the root is empty. Create
   * the runtime one time and not in each render, and give one runtime to one component at a time.
   *
   * With the runtime of an app, the component also shows the open dialog, the question about unsaved
   * changes and the messages for the user. It writes the title of the page into the title of the
   * document. A host that shows the messages or the title itself gives `onToast` or `onTitle` to
   * the runtime.
   */
  runtime: GuiAppRuntime | undefined;
  /**
   * The code of the own widgets of the host, by widget type. A type that the widget set has too
   * gets the widget of the host. Give it before the runtime or together with it: a page with a type
   * that has no loader shows the error of the page.
   */
  customWidgetLoaders?: { [type: string]: () => Promise<ComponentType<WithWidget>> };
  /** The views of list items, by the name that a widget has in `itemRenderer`. */
  itemRenderers?: { [name: string]: ReactItemRenderer<any> };
  /** The services that the widgets read, such as a Markdown parser. */
  dependencies?: Dependencies;
  /** Replaces the text for the user in the place of a page that has an error. */
  errorView?: AppErrorView;
  /** Replaces the text for the user in the place of one widget that has an error. */
  widgetErrorView?: WidgetErrorView;
}

/** The component type that {@link createAppComponent} returns. */
export type WidgetSetAppComponent<Dependencies extends object = object> = ComponentType<
  WidgetSetAppProps<Dependencies>
>;

/** What a component with no runtime follows. */
const emptySource: Pick<AppViewSource, 'subscribe'> & { getState(): undefined } = {
  subscribe: () => () => undefined,
  getState: () => undefined,
};

// The component draws the error view itself, beside the form. With the default view of the form, the
// user would see two of them.
const FormOnly: FormHealthBoundary = ({ children }) => children;

/**
 * Makes a component that shows a running app or a running page body with the widgets of one widget
 * set.
 *
 * The host creates the runtime, and the component only shows it: it draws the page and the dialogs,
 * starts the runtime and stops it. The callbacks of the runtime tell the host everything, so the component has
 * no callback of its own.
 *
 * @typeParam Dependencies - The services that the widgets of the widget set read.
 * @param widgetSet - The widgets of the widget set, and the parts that draw with them.
 * @returns The component.
 *
 * @example
 * export const MyApp = createAppComponent<MyDependencies>({
 *   widgetLoaders,
 *   validators,
 *   dialog: MyDialog,
 *   leaveDialog: MyLeaveDialog,
 *   showMessage,
 * });
 */
export function createAppComponent<Dependencies extends object = object>(
  widgetSet: AppWidgetSet,
): WidgetSetAppComponent<Dependencies> {
  const { dialog: Dialog, leaveDialog: LeaveDialog } = widgetSet;

  return function WidgetSetApp({
    runtime,
    customWidgetLoaders,
    itemRenderers,
    dependencies,
    errorView,
    widgetErrorView,
    className,
    ...attributes
  }) {
    const rootRef = useRef<HTMLDivElement>(null);
    // Not a `useMemo` for the config: the function gives the same config for equal props, also after
    // a render that React threw away.
    const [formConfigOf] = useState(() => createAppFormConfig(widgetSet));
    const source = useMemo(() => runtime && createAppViewSource(runtime), [runtime]);
    const { subscribe, getState } = source ?? emptySource;
    const state = useSyncExternalStore<ReturnType<typeof getState>>(subscribe, getState, getState);

    // It comes after `useSyncExternalStore`, so the component follows the runtime before the start
    // and sees each change that the start makes.
    useEffect(() => {
      const root = rootRef.current;
      return root && runtime ? connectAppRoot(root, runtime, widgetSet) : undefined;
    }, [runtime]);

    const page = state?.surfaces.find(({ view }) => view.kind === 'page');
    const dialog = state?.surfaces.find(({ view }) => view.kind === 'dialog');
    const question = page && state?.leaveQuestion;
    const { opening, isShown } = useDialogOpening(rootRef, Boolean(dialog || question));

    const { initConfig, validators } = formConfigOf(
      { customWidgetLoaders, itemRenderers, dependencies },
      runtime?.view.localization,
    );

    function renderParts(runtime: GuiAppRuntime, { texts }: AppViewState) {
      const { view } = runtime;
      // The dialogs and the messages stand outside the form, so they need their own text direction.
      const dir = view.localization && getDirectionFromLanguage(view.localization.lang);
      const renderSurface = (surface: AppViewSurface) => (
        <AppSurface
          key={surface.key}
          surface={surface}
          texts={texts}
          dir={dir}
          runtimeView={view}
          // The bundle has untyped loaders. The ones of this widget set give React components.
          config={initConfig as FormInitConfig<ComponentType<WithWidget>>}
          validators={validators}
          errorView={errorView}
          widgetErrorView={widgetErrorView}
        />
      );
      return (
        <>
          {page && renderSurface(page)}
          {opening !== undefined && (
            <div key={`dialogs:${opening}`} className="gui-app-dialogs" dir={dir}>
              {dialog && (
                <Dialog
                  key={dialog.key}
                  titleId={dialogTitleId(dialog.view)}
                  // A dialog needs a name for a screen reader.
                  title={dialog.view.title?.trim() ? dialog.view.title : dialog.view.id}
                  onClose={() => {
                    // The runtime can have closed this dialog, and another one can be open already.
                    const surfaces = view.surfaces();
                    if (
                      isShown.current &&
                      surfaces.some(({ store }) => store === dialog.view.store)
                    ) {
                      view.closeDialog();
                    }
                  }}
                >
                  {renderSurface(dialog)}
                </Dialog>
              )}
              {page && question && (
                <LeaveDialog
                  key={`question:${numberOf(question)}`}
                  titleId={leaveTitleId(page.view)}
                  texts={texts}
                  onAnswer={(answer) => {
                    // A question that the runtime ended has no answer any more.
                    if (isShown.current && view.leaveQuestion() === question) {
                      view.answerLeave(answer);
                    }
                  }}
                />
              )}
            </div>
          )}
          <div key={`messages:${numberOf(runtime)}`} className="gui-app-messages" dir={dir} />
        </>
      );
    }

    return (
      <div {...attributes} ref={rootRef} className={cn('gui-app', className)}>
        {runtime && state && renderParts(runtime, state)}
      </div>
    );
  };
}

/**
 * Says if the component can draw its dialogs now. A modal dialog makes the rest of the web page inert,
 * also when nobody sees the dialog. So a dialog of an app in a hidden part of the web page waits until
 * the app is visible.
 *
 * @returns `opening`: the key of the dialogs, or `undefined` when none can show. In a server render and
 * in the first render none can show, because nobody knows yet if the user sees the root. A layout
 * effect draws them before the browser shows the page. `isShown`: `false` while React hides the
 * component. A dialog that closes in this time stays open in the runtime.
 */
function useDialogOpening(
  rootRef: RefObject<HTMLElement | null>,
  hasDialogs: boolean,
): { opening: number | undefined; isShown: RefObject<boolean> } {
  const [isVisible, setIsVisible] = useState(false);
  const [showCount, setShowCount] = useState(0);
  const isShown = useRef(false);

  useBrowserLayoutEffect(() => {
    const root = rootRef.current;
    if (!root || !hasDialogs) {
      return undefined;
    }
    isShown.current = true;
    // A dialog that was closed below is not modal any more, so new ones come.
    setShowCount((count) => count + 1);
    setIsVisible(!isHidden(root));
    const endVisibility = followVisibility(root, (isRootHidden) => setIsVisible(!isRootHidden));
    return () => {
      isShown.current = false;
      endVisibility();
      setIsVisible(false);
      // React also ends this effect when it hides the component, for example in a `Suspense` that
      // waits. It keeps the elements and draws nothing in this time. So the dialogs close here.
      queueMicrotask(() => {
        if (!isShown.current) {
          root
            .querySelectorAll<HTMLDialogElement>('.gui-app-dialogs dialog')
            .forEach((dialog) => dialog.close());
        }
      });
    };
  }, [rootRef, hasDialogs]);

  return { opening: hasDialogs && isVisible ? showCount : undefined, isShown };
}

const numbers = new WeakMap<object, number>();
let lastNumber = 0;

/** React needs a text as a key, and two questions or two runtimes can have the same content. */
function numberOf(object: object): number {
  let number = numbers.get(object);
  if (number === undefined) {
    lastNumber += 1;
    number = lastNumber;
    numbers.set(object, number);
  }
  return number;
}

/**
 * Draws a page or dialog with its error view. Its key is the one of the surface, so its load is for one
 * page or dialog.
 */
function AppSurface({
  surface: { view },
  texts,
  dir,
  runtimeView,
  config,
  validators,
  errorView,
  widgetErrorView,
}: {
  surface: AppViewSurface;
  texts: AppTexts;
  dir: 'ltr' | 'rtl' | undefined;
  runtimeView: AppRuntimeView;
  config: FormInitConfig<ComponentType<WithWidget>>;
  validators: ValidatorFn<any>;
  errorView: AppErrorView | undefined;
  widgetErrorView: WidgetErrorView | undefined;
}) {
  // New loaders of the host start no new load: with a loader that is new in each render, the page
  // would never appear.
  const [load] = useState(() => loadSurfaceWidgets(view, config.widgetLoaders));
  // The subscription starts the load. A server render makes none, so it loads nothing.
  const isReady = useSyncExternalStore(
    load.whenReady,
    () => load.ready,
    () => load.ready,
  );
  const widgetErrorFallback = useMemo<WidgetErrorFallback>(
    () =>
      widgetErrorView ??
      ((error, widget) => (
        <DefaultWidgetErrorView content={widgetErrorContent(error, widget, texts)} />
      )),
    [widgetErrorView, texts],
  );

  const error = pageErrorContent(view.health, texts);
  const defaultView = error && <DefaultAppErrorView content={error} dir={dir} />;
  return (
    <>
      {defaultView && errorView ? (
        <AppErrorBoundary view={errorView} health={view.health} fallback={defaultView} />
      ) : (
        defaultView
      )}
      {/* The widgets of a dialog with an error cannot close it, and a phone has no key Escape. */}
      {error && view.kind === 'dialog' && (
        <button type="button" className="gui-app-close" onClick={() => runtimeView.closeDialog()}>
          {texts.close}
        </button>
      )}
      {isReady && (
        <div
          className="gui-app-surface"
          data-kind={view.kind}
          hidden={error?.page === 'hidden'}
          {...inertAttribute(error?.page === 'inert')}
        >
          <FormComponent
            config={config}
            validators={validators}
            startedStore={view.store}
            formOnlyWithSubmit
            formHealthBoundary={FormOnly}
            widgetErrorFallback={widgetErrorFallback}
            // The runtime reads the health and the errors of the widgets from the store.
            formEvent={(event) => runtimeView.handleFormEvent(view.key, event)}
            formSubmit={() => runtimeView.handleFormSubmit(view.key)}
          />
        </div>
      )}
    </>
  );
}

/**
 * React 19 knows `inert` as a boolean. React 18 does not, and it leaves out `true` for an attribute
 * that it does not know. A text that is not empty works in both, and any text turns `inert` on.
 */
function inertAttribute(isInert: boolean): object {
  return isInert ? { inert: 'inert' } : {};
}
