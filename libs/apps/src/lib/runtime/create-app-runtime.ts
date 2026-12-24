import { describeValue, quoteText } from '../decode/describe-value.js';
import { childPointer } from '../decode/json-pointer.js';
import type { AppDialog, AppDocument, AppPage } from '../format/app-document.js';
import { nameWidgets } from '../operations/name-widgets.js';
import { documentValidatorOf } from '../validate/validate-app-document.js';
import { AppDocumentError } from './app-document-error.js';
import type { AppRuntimeIssue } from './app-runtime-issue.js';
import type { AppRuntimeOptions } from './app-runtime-options.js';
import type { AppRuntime } from './app-runtime.js';
import type { AppToast } from './app-runtime-view.js';
import { type CheckedAppOptions, checkedAppOptions } from './checked-runtime-options.js';
import { missingValidatorMessage, pointerOfFirstValidator } from './compile/find-validator.js';
import { createDialogs } from './dialogs/create-dialogs.js';
import { createHandlers } from './handlers/create-handlers.js';
import { createPropChange } from './images/change-props.js';
import { createRoutes } from './routes/create-routes.js';
import { createLinkProps } from './routes/link-props.js';
import type { AppState, Cause, RuntimeCore, RuntimeParts } from './runtime-core.js';
import { withIssuesOfSourceRequests } from './sources/check-source-requests.js';
import { createSources } from './sources/create-sources.js';
import { createAppForms } from './state/app-forms.js';
import { failedStepToast, withMessage, withoutMessages } from './state/app-messages.js';
import { handlerIdOf } from './state/app-scope.js';
import { createEvaluator } from './state/create-evaluator.js';
import { createDrawingMoment } from './state/drawing-moment.js';
import { handlerEventOf, hostEventOf } from './state/host-event.js';
import { createRuntimeBase } from './state/runtime-base.js';
import { createFormCalls, createSurfaceViews } from './state/runtime-view.js';

/** The functions that create the four parts. A spec of one part gives its own other parts. */
export type PartFactories = {
  readonly [part in keyof RuntimeParts]: (core: RuntimeCore) => RuntimeParts[part];
};

const PARTS: PartFactories = {
  sources: createSources,
  handlers: createHandlers,
  dialogs: createDialogs,
  routes: createRoutes,
};

function checkedDocument(
  input: unknown,
  { validation, requests }: CheckedAppOptions,
): { document: AppDocument; warnings: readonly AppRuntimeIssue[] } {
  const result = documentValidatorOf(validation, 'createAppRuntime')(input);
  if (!result.ok) {
    throw new AppDocumentError(
      'The app document',
      withIssuesOfSourceRequests(result.issues, input, requests),
    );
  }
  // Each widget has a name, so that an agent can name it in an operation.
  return { document: nameWidgets(result.value), warnings: result.issues };
}

function checkValidator(document: AppDocument, { validator }: CheckedAppOptions): void {
  if (validator !== undefined) {
    return;
  }
  const lists: [string, { [id: string]: AppPage | AppDialog }][] = [
    ['pages', document.pages],
    ['dialogs', document.dialogs ?? {}],
  ];
  for (const [list, parts] of lists) {
    for (const [id, { body }] of Object.entries(parts)) {
      const partPointer = childPointer(childPointer('', list), id);
      const pointer = pointerOfFirstValidator(body, childPointer(partPointer, 'body'));
      if (pointer !== undefined) {
        throw new TypeError(missingValidatorMessage('The app document', pointer));
      }
    }
  }
}

/**
 * Starts an app from its document. The host gives the code of the requests, and the document says
 * everything else: the pages, the sources, the handlers.
 *
 * A component shows the runtime. It calls `start()` when it is on the screen and `stop()` when it
 * leaves.
 *
 * @param document - The app document as an object. Nobody needs to check it before. The runtime
 * works with a copy.
 * @param options - The catalog of the widget set, the requests and what the host does with the app.
 * @returns The runtime. The first page exists at once.
 * @throws AppDocumentError with every issue, for a document with a fault.
 * @throws TypeError for a wrong option, and for a document that has a validation rule when the
 * option `validator` is missing.
 * @example
 * const runtime = createAppRuntime(document, {
 *   catalog: guiCatalog,
 *   validator: initValidators(),
 *   requests: { 'orders.list': { readOnly: true, run: () => api.get('/orders') } },
 * });
 * runtime.start();
 */
export function createAppRuntime(document: unknown, options: AppRuntimeOptions): AppRuntime {
  return createAppWithParts(document, options, PARTS);
}

/**
 * Starts an app with other functions for its four parts.
 *
 * @param input - The app document.
 * @param options - The options of the host.
 * @param factories - They get the core of the runtime. None of them can read the state or call
 * another part before it returns.
 * @returns The app, as `createAppRuntime` gives it.
 * @throws AppDocumentError and TypeError as `createAppRuntime`.
 */
export function createAppWithParts(
  input: unknown,
  options: AppRuntimeOptions,
  factories: PartFactories,
): AppRuntime {
  const checked = checkedAppOptions(options);
  const { document, warnings } = checkedDocument(input, checked);
  checkValidator(document, checked);
  const { onToast, onTitle } = checked.appCallbacks;
  const evaluator = createEvaluator(checked);
  const drawing = createDrawingMoment();

  let state: AppState | undefined;
  let lastSurfaceNumber = 0;
  let lastMessageNumber = 0;
  let sentTitle: string | undefined;
  let isConnecting = false;

  function getState(): AppState {
    if (state === undefined) {
      throw new Error('A part of the app read the state at its creation.');
    }
    return state;
  }

  const appForms = createAppForms({
    options: checked,
    getState,
    ...evaluator,
    changeProp: createPropChange(
      checked.catalog,
      checked.validation.imageOrigins,
      createLinkProps(checked.catalog, (address) => parts.routes.hrefOf(address)),
    ),
    report: (issue) => base.report(issue),
    onChange: () => base.changed(),
    busy: () => base.busy(),
  });
  const surfaces = createSurfaceViews(appForms.all, (form) => ({
    title: appForms.titleOf(form),
    focusHeading: appForms.isAfterNavigation(form),
  }));
  const pageTitle = () => {
    const [page] = appForms.all();
    return page === undefined ? undefined : appForms.titleOf(page);
  };
  const documentTitle = () => (onTitle === undefined ? pageTitle() : undefined);
  const messages = () => state?.messages ?? [];
  const leaveQuestion = () => state?.leaveQuestion ?? null;

  const base = createRuntimeBase({
    options: checked,
    forms: appForms.all,
    snapshot: () => [surfaces(), documentTitle(), state?.messages, leaveQuestion()],
    followChange() {
      if (state === undefined) {
        // A part can report an issue at its creation.
        return;
      }
      const sources = parts.sources.recordsFor(getState());
      if (sources !== getState().sources) {
        state = { ...getState(), sources };
      }
      appForms.follow();
      if (base.isStarted()) {
        parts.routes.formsChanged();
        parts.sources.loadWhatIsNeeded();
      }
    },
    connect() {
      isConnecting = true;
      try {
        parts.routes.start();
      } finally {
        isConnecting = false;
      }
      return () => parts.routes.stop();
    },
    endForever() {
      if ((state?.leaveQuestion ?? null) !== null) {
        parts.routes.answerLeave('leave');
      }
    },
    tellHost() {
      const title = pageTitle() ?? '';
      if (title !== sentTitle) {
        sentTitle = title;
        base.callHost(() => onTitle?.(title));
      }
    },
  });

  function update(change: (current: AppState) => AppState): void {
    const changeState = () =>
      drawing.change(() => {
        state = change(getState());
      });
    if (isConnecting) {
      // The address can be another one now. The app must not load the sources of the old page first.
      changeState();
      return;
    }
    base.run(changeState);
  }

  function showToast(toast: AppToast): void {
    if (onToast !== undefined) {
      base.tellEvent(() => onToast(toast));
      return;
    }
    lastMessageNumber += 1;
    const message = { ...toast, id: String(lastMessageNumber) };
    update((current) => ({ ...current, messages: withMessage(current.messages, message) }));
  }

  function newSurfaceKey(id: string): string {
    lastSurfaceNumber += 1;
    return `${id}:${lastSurfaceNumber}`;
  }

  // The parts read each other through the core, so the object exists before them.
  const parts = {} as { -readonly [part in keyof RuntimeParts]: RuntimeParts[part] };
  const core: RuntimeCore = {
    options: checked,
    getState,
    update,
    surface: (key) => appForms.all().find((form) => form.key === key),
    newSurfaceKey,
    isStarted: base.isStarted,
    ...evaluator,
    report: base.report,
    showToast,
    showFailedStep: () =>
      showToast(
        failedStepToast(checked.localization, (cause) =>
          base.reportCallback('The translator', cause),
        ),
      ),
    callHost: base.tellEvent,
    isChanging: drawing.isNow,
    noteChange: drawing.note,
    watchQuestion: drawing.watchQuestion,
    busy: base.busy,
    disposed: base.disposed,
    parts,
  };
  parts.sources = factories.sources(core);
  parts.handlers = factories.handlers(core);
  parts.dialogs = factories.dialogs(core);
  parts.routes = factories.routes(core);

  base.run(() => {
    warnings.forEach(base.report);
    const route = parts.routes.first(document);
    state = {
      document,
      route,
      app: document.app ?? {},
      sources: {},
      handlers: {},
      page: { key: newSurfaceKey(route.page), id: route.page },
      dialog: null,
      leaveQuestion: null,
      messages: [],
    };
  });

  const isDisposed = () => base.disposed.aborted;

  /** A component can also answer a question that the app ended already. */
  function noteUserActionIf(isAsked: boolean): void {
    if (isAsked) {
      parts.handlers.noteUserAction();
    }
  }

  return {
    ...base.life,
    get document() {
      return getState().document;
    },
    view: {
      subscribe: base.subscribe,
      surfaces,
      localization: checked.localization,
      documentTitle,
      messages,
      messagesTaken: (ids) =>
        update((current) => {
          const left = withoutMessages(current.messages, ids);
          return left === current.messages ? current : { ...current, messages: left };
        }),
      leaveQuestion,
      answerLeave(answer) {
        if (!isDisposed()) {
          noteUserActionIf(leaveQuestion() !== null);
          parts.routes.answerLeave(answer);
        }
      },
      closeDialog() {
        if (!isDisposed()) {
          noteUserActionIf(getState().dialog !== null);
          parts.dialogs.close();
        }
      },
      ...createFormCalls(appForms.all, base.run, {
        onEvent(form, { event, name, formEvent }) {
          const place = appForms.placeOf(form);
          const handlerId = handlerIdOf(name);
          if (handlerId === undefined) {
            const hostEvent = hostEventOf(name, form, formEvent, place);
            base.tellEvent(() => checked.callbacks.onEvent?.(hostEvent));
            return;
          }
          // Core drops an event name that its `onDecoder` does not know, and the validator refuses a
          // handler on `load`. So only the events of `Cause` are left.
          const cause: Cause = { caller: 'user', by: event as Cause['by'] };
          const handlerEvent = handlerEventOf(name, form, formEvent, place);
          parts.handlers.startFromEvent(form, handlerId, handlerEvent, cause);
        },
        onSubmit(form) {
          const isValid = form.validate();
          const { page } = appForms.placeOf(form);
          const submit =
            page === undefined ? undefined : getState().document.pages[form.id].on?.submit;
          const handlerId = submit === undefined ? undefined : handlerIdOf(submit);
          if (isValid && handlerId !== undefined) {
            parts.handlers.startFromSubmit(form, handlerId, { caller: 'user', by: 'submit' });
          }
        },
      }),
      openAddress(address) {
        if (isDisposed()) {
          return false;
        }
        parts.handlers.noteUserAction();
        return parts.routes.openAddress(address);
      },
    },
    getData(page) {
      const open = `pages.${getState().page.id}`;
      if (page !== undefined && page !== open) {
        throw new RangeError(`getData reads the page on the screen, and it is "${open}".`);
      }
      return appForms.all()[0].data();
    },
    getAppValues: () => structuredClone(getState().app),
    refresh(requests) {
      if (isDisposed()) {
        return;
      }
      if (!Array.isArray(requests)) {
        throw new TypeError(
          `refresh needs a list of ids of the option "requests", and it got ${describeValue(requests)}.`,
        );
      }
      const unknown = requests.filter((id) => !checked.requests.has(id));
      if (unknown.length > 0) {
        const names = unknown.map((id) =>
          typeof id === 'string' ? quoteText(id) : describeValue(id),
        );
        throw new TypeError(
          `refresh needs ids of the option "requests", and it has no ${names.join(', ')}.`,
        );
      }
      parts.sources.refresh(requests, { caller: 'user', by: 'source' });
    },
    applyOperations() {
      return Promise.resolve(
        isDisposed()
          ? {
              ok: false,
              issues: [
                {
                  code: 'RUNTIME_DISPOSED',
                  severity: 'error',
                  message: 'The batch came after dispose(), so nothing changed.',
                  pathIn: 'operations',
                  path: '',
                },
              ],
            }
          : Promise.reject(
              new Error('applyOperations does not work in this version of @golemui/apps.'),
            ),
      );
    },
  };
}
