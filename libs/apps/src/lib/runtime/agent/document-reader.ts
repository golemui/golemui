import type { AppCatalog } from '../../catalog/app-catalog.js';
import type { AppDialog, AppDocument, AppPage, AppSource } from '../../format/app-document.js';
import type { AppWidget } from '../../format/app-widget.js';
import type { HandlerStep, OpenDialogStep, SetStep } from '../../format/handler-steps.js';
import type { DialogReference, PageReference } from '../../format/references.js';
import { rowTemplateOf } from '../../operations/walk-widgets.js';
import type { CheckedRequest } from '../checked-runtime-options.js';
import { handlerIdOf, idOfReference } from '../state/app-scope.js';
import { isSecretInput } from '../surface/secret-inputs.js';
import { isRead, type KeysRead, keysReadIn } from '../state/keys-read.js';

/** The names of the pages and dialogs of a document. */
export type SurfaceReference = PageReference | DialogReference;

/** What decides which requests an agent cannot start, and which inputs are secret. */
export type ProtectionRules = {
  readonly requests: ReadonlyMap<
    string,
    Pick<CheckedRequest, 'callers' | 'userGesture' | 'invalidates'>
  >;
  readonly catalog: AppCatalog;
};

/** One step with the handler that has it. */
export type PlacedStep<Step extends HandlerStep = HandlerStep> = {
  readonly handler: string;
  readonly step: Step;
};

/** Why a change of a page or of a dialog needs the host. */
export type Protection = {
  /** The ids of the requests that an agent cannot start and that the page or dialog can reach. */
  readonly requests: ReadonlySet<string>;
  /** `true` also when a dialog gives the value of such an input to a handler of the page. */
  readonly hasSecretInput: boolean;
};

/**
 * Says if a change of a page or of a dialog can need the host.
 *
 * @param protection - What the page or the dialog can reach.
 * @returns `false` when an agent can start each of its requests and it has no secret input.
 */
export function needsHost({ requests, hasSecretInput }: Protection): boolean {
  return requests.size > 0 || hasSecretInput;
}

/** A run of a handler that did not end, as a page of its own in the document. */
export type RunInDocument = {
  readonly page: PageReference;
  /** The page or the dialog that started the run. The document can have none with this name. */
  readonly surface: SurfaceReference;
  /** The handler that the user started. */
  readonly handlerId: string;
  /** The handler with the steps of the run. It is `handlerId` for a start that waits. */
  readonly handler: string;
  /** `true` when the run can have a secret value. Its page counts as one with a secret input. */
  readonly hasSecret: boolean;
};

/** Answers questions about one document. It never changes the document. */
export type DocumentReader = {
  readonly document: AppDocument;
  readonly rules: ProtectionRules;
  readonly runs: readonly RunInDocument[];
  /** Gives the page or the dialog that started the run of a page. Each other one gives itself. */
  starterOf(reference: SurfaceReference): SurfaceReference;
  /** Each page and then each dialog. */
  readonly surfaces: readonly SurfaceReference[];
  /** `undefined` when the document has no such page or dialog. */
  surface(reference: SurfaceReference): AppPage | AppDialog | undefined;
  handler(id: string): readonly HandlerStep[] | undefined;
  source(id: string): AppSource | undefined;
  /** The ids of the handlers that the widgets and the submit of a page or dialog start. */
  handlersOf(reference: SurfaceReference): readonly string[];
  /** The ids of the sources in `uses` and in `draft`. */
  sourcesOf(reference: SurfaceReference): readonly string[];
  /** The pages and dialogs that start a handler. */
  surfacesThatStart(handler: string): readonly SurfaceReference[];
  stepsThatOpen(dialog: DialogReference): readonly PlacedStep<OpenDialogStep>[];
  /** The steps `set` that write the key of `app`, or a value below it. */
  stepsThatSet(key: string): readonly PlacedStep<SetStep>[];
  /**
   * The steps `reload` of a source, and the ones that start a request which names the request of
   * the source in `invalidates`. A request that an agent cannot start is left out, because each
   * change around it needs the host already.
   */
  stepsThatLoad(source: string): readonly PlacedStep[];
  /** Each step of a handler, also the ones of a list `onError`. */
  stepsOf(handler: string): readonly PlacedStep[];
  /** `true` for a request that an agent cannot start, or that needs a click. */
  isProtectedRequest(reference: string): boolean;
  /**
   * What a page or dialog can reach. A dialog also counts what the handler can reach that opens it,
   * because its answer decides what this handler does.
   */
  protectionOf(reference: SurfaceReference): Protection;
  /** The ids of the protected requests that a handler can start, also through a dialog. */
  requestsOfHandler(id: string): ReadonlySet<string>;
  /** The keys of `keysReadIn`, with each key of the document in place of `every`. */
  appKeysIn(value: unknown): readonly string[];
  sourceIdsIn(value: unknown): readonly string[];
  /** The handlers whose state an expression in the value reads. */
  handlerIdsIn(value: unknown): readonly string[];
  /** See `keysReadIn`. */
  keysIn(value: unknown, name: string): KeysRead;
  /** Says if an expression in the value reads the name, with a key and with none. */
  readsName(value: unknown, name: string): boolean;
  /**
   * Computes a value one time for this document. Each page that shares a part with other pages asks
   * for the same value again.
   */
  once<Value>(key: string, compute: () => Value): Value;
};

/** Collects the entries with the same key. */
function grouped<Entry>(entries: readonly (readonly [key: string, entry: Entry])[]) {
  const groups = new Map<string, Entry[]>();
  for (const [key, entry] of entries) {
    const group = groups.get(key);
    if (group === undefined) {
      groups.set(key, [entry]);
    } else {
      group.push(entry);
    }
  }
  return groups;
}

/**
 * Visits the widgets of a body, also the ones in a layout and in the row of a repeater.
 *
 * @param widgets - A `body`, or the `children` of a layout.
 * @returns Each widget, one before the widgets inside it.
 */
export function* everyWidget(widgets: readonly AppWidget[]): Iterable<AppWidget> {
  for (const widget of widgets) {
    yield widget;
    if (widget.kind === 'layout') {
      yield* everyWidget(widget.children);
    }
    const rowTemplate = rowTemplateOf(widget) as AppWidget | undefined;
    if (rowTemplate !== undefined) {
      yield* everyWidget([rowTemplate]);
    }
  }
}

/**
 * Visits the steps of a handler, also the ones of a list `onError`.
 *
 * @param steps - The steps of a handler.
 * @returns Each step, one before the steps of its `onError`.
 */
export function* everyStep(steps: readonly HandlerStep[]): Iterable<HandlerStep> {
  for (const step of steps) {
    yield step;
    yield* everyStep(step.onError ?? []);
  }
}

/**
 * Says if an input has a secret value.
 *
 * @param widget - Any widget.
 * @param catalog - The catalog of the host.
 * @returns `true` for an input that the catalog marks as `sensitive`, and for one whose
 * `autocomplete` names a secret value.
 */
function isSecretWidget(widget: AppWidget, catalog: AppCatalog): boolean {
  return (
    widget.kind === 'input' &&
    (catalog[widget.type]?.sensitive === true || isSecretInput(widget.props))
  );
}

/**
 * Prepares the answers about one document. The reader keeps what it found, so use one reader for
 * one document and one check.
 *
 * @param document - A document that the validator accepted. Each widget has a name.
 * @param rules - The requests and the catalog of the host.
 * @param runs - The runs that have a page in the document. See `readerWithRuns`.
 * @returns The reader.
 */
export function createDocumentReader(
  document: AppDocument,
  rules: ProtectionRules,
  runs: readonly RunInDocument[] = [],
): DocumentReader {
  const { pages, dialogs = {}, handlers = {}, sources = {}, app = {} } = document;
  const surfaces = [
    ...Object.keys(pages).map((id): SurfaceReference => `pages.${id}`),
    ...Object.keys(dialogs).map((id): SurfaceReference => `dialogs.${id}`),
  ];
  const steps = Object.entries(handlers).flatMap(([handler, list]) =>
    [...everyStep(list)].map((step): PlacedStep => ({ handler, step })),
  );
  const stepsByHandler = grouped(
    steps.map((placed): [string, PlacedStep] => [placed.handler, placed]),
  );
  const known = new Map<string, unknown>();
  const knownReads = new WeakMap<object, Map<string, KeysRead>>();

  function once<Value>(key: string, compute: () => Value): Value {
    if (!known.has(key)) {
      known.set(key, compute());
    }
    return known.get(key) as Value;
  }

  function keysIn(value: unknown, name: string): KeysRead {
    if (typeof value !== 'object' || value === null) {
      return keysReadIn(value, name);
    }
    const reads = knownReads.get(value) ?? new Map<string, KeysRead>();
    knownReads.set(value, reads);
    const keys = reads.get(name) ?? keysReadIn(value, name);
    reads.set(name, keys);
    return keys;
  }

  function surface(reference: SurfaceReference): AppPage | AppDialog | undefined {
    const parts: { [id: string]: AppPage | AppDialog } = reference.startsWith('pages.')
      ? pages
      : dialogs;
    const id = idOfReference(reference);
    return Object.hasOwn(parts, id) ? parts[id] : undefined;
  }

  const handler = (id: string) => (Object.hasOwn(handlers, id) ? handlers[id] : undefined);
  const source = (id: string) => (Object.hasOwn(sources, id) ? sources[id] : undefined);

  const handlersOf = (reference: SurfaceReference) =>
    once(`handlers of ${reference}`, (): string[] => {
      const part = surface(reference);
      if (part === undefined) {
        return [];
      }
      const submit = 'on' in part ? part.on?.submit : undefined;
      const names = [...everyWidget(part.body)].flatMap(({ on = {} }) => Object.values(on));
      const ids = [submit ?? [], names].flat().flatMap((name) => handlerIdOf(name) ?? []);
      return [...new Set(ids)];
    });

  function sourcesOf(reference: SurfaceReference): string[] {
    const { uses = [], draft }: Partial<AppPage> = surface(reference) ?? {};
    const references = draft === undefined ? uses : [...uses, draft.from];
    return [...new Set(references.map(idOfReference))];
  }

  function isProtectedRequest(reference: string): boolean {
    const request = rules.requests.get(idOfReference(reference));
    return request === undefined || !request.callers.has('agent') || request.userGesture;
  }

  /** Lists the requests that a handler starts itself, and the dialogs that it opens. */
  function startedByHandler(id: string) {
    const steps = [...everyStep(handler(id) ?? [])];
    return {
      requests: steps.flatMap((step) => (step.effect === 'request' ? [step.request] : [])),
      sources: steps.flatMap((step) =>
        step.effect === 'reload' ? [idOfReference(step.source)] : [],
      ),
      dialogs: steps.flatMap((step) => (step.effect === 'openDialog' ? [step.dialog] : [])),
    };
  }

  /**
   * Finds the protected requests that a page or a dialog and some handlers can start, also through
   * a dialog that a handler opens.
   */
  function requestsReachedFrom(
    handlerIds: Iterable<string>,
    first?: SurfaceReference,
  ): ReadonlySet<string> {
    const requests = new Set<string>();
    const sourceIds = new Set<string>();
    // A `Set` also visits the entries that the loop adds, so a long chain needs no recursion.
    const reachedHandlers = new Set(handlerIds);
    const reachedSurfaces = new Set<SurfaceReference>();
    const reachSurface = (reference: SurfaceReference) => {
      if (!reachedSurfaces.has(reference)) {
        reachedSurfaces.add(reference);
        sourcesOf(reference).forEach((id) => sourceIds.add(id));
        handlersOf(reference).forEach((id) => reachedHandlers.add(id));
      }
    };
    if (first !== undefined) {
      reachSurface(first);
    }
    for (const id of reachedHandlers) {
      const started = startedByHandler(id);
      started.requests.forEach((request) => requests.add(request));
      started.sources.forEach((sourceId) => sourceIds.add(sourceId));
      started.dialogs.forEach(reachSurface);
    }
    const requestsOfSources = [...sourceIds].flatMap((id) => source(id)?.request ?? []);
    return new Set(
      [...requests, ...requestsOfSources].filter(isProtectedRequest).map(idOfReference),
    );
  }

  const openers = grouped(
    steps.flatMap(({ handler: id, step }): [string, PlacedStep<OpenDialogStep>][] =>
      step.effect === 'openDialog' ? [[step.dialog, { handler: id, step }]] : [],
    ),
  );
  const writers = grouped(
    steps.flatMap(({ handler: id, step }): [string, PlacedStep<SetStep>][] =>
      step.effect === 'set'
        ? [[idOfReference(step.path).split('.')[0], { handler: id, step }]]
        : [],
    ),
  );
  const sourcesOfRequest = grouped(
    Object.entries(sources).map(([id, { request }]): [string, string] => [
      idOfReference(request),
      id,
    ]),
  );
  /** Lists the sources that load again because of a step. */
  function sourcesLoadedBy(step: HandlerStep): string[] {
    if (step.effect === 'reload') {
      return [idOfReference(step.source)];
    }
    if (step.effect !== 'request' || isProtectedRequest(step.request)) {
      return [];
    }
    const { invalidates = [] } = rules.requests.get(idOfReference(step.request)) ?? {};
    return invalidates.flatMap((request) => sourcesOfRequest.get(request) ?? []);
  }
  const loaders = grouped(
    steps.flatMap((placed) =>
      sourcesLoadedBy(placed.step).map((id): [string, PlacedStep] => [id, placed]),
    ),
  );
  const stepsThatOpen = (dialog: DialogReference) => openers.get(dialog) ?? [];
  const starters = () =>
    once('the pages and dialogs of each handler', () =>
      grouped(
        surfaces.flatMap((reference) =>
          handlersOf(reference).map((id): [string, SurfaceReference] => [id, reference]),
        ),
      ),
    );

  /** A step can make the input secret while the page is open. */
  function hasOwnSecretInput(reference: SurfaceReference): boolean {
    if (runs.some(({ page, hasSecret }) => page === reference && hasSecret)) {
      return true;
    }
    const { body = [] } = surface(reference) ?? {};
    const isMadeSecret = handlersOf(reference).some((id) =>
      [...everyStep(handler(id) ?? [])].some(
        (step) => step.effect === 'formProp' && isSecretInput({ [step.prop]: step.value }),
      ),
    );
    return (
      isMadeSecret || [...everyWidget(body)].some((widget) => isSecretWidget(widget, rules.catalog))
    );
  }

  /** A dialog can give a secret value to the run that opened it with an `id`. */
  function hasSecretInput(reference: SurfaceReference): boolean {
    const reached = new Set([reference]);
    for (const each of reached) {
      if (once(`secret input of ${each}`, () => hasOwnSecretInput(each))) {
        return true;
      }
      for (const { step } of handlersOf(each).flatMap((id) => stepsByHandler.get(id) ?? [])) {
        if (step.effect === 'openDialog' && step.id !== undefined) {
          reached.add(step.dialog);
        }
      }
    }
    return false;
  }

  const protectionOf = (reference: SurfaceReference) =>
    once(`protection of ${reference}`, (): Protection => {
      const openedBy = stepsThatOpen(reference as DialogReference).map((opener) => opener.handler);
      const requests = requestsReachedFrom(openedBy, reference);
      return { requests, hasSecretInput: hasSecretInput(reference) };
    });

  /** A read with a computed key can read each key that the document has. */
  const idsOf = (keys: KeysRead, parts: object) =>
    keys === 'every' ? Object.keys(parts) : [...keys];

  return {
    document,
    rules,
    runs,
    starterOf: (reference) => runs.find(({ page }) => page === reference)?.surface ?? reference,
    surfaces,
    surface,
    handler,
    source,
    handlersOf,
    sourcesOf,
    surfacesThatStart: (id) => starters().get(id) ?? [],
    stepsThatOpen,
    stepsThatSet: (key) => writers.get(key) ?? [],
    stepsThatLoad: (id) => loaders.get(id) ?? [],
    stepsOf: (id) => stepsByHandler.get(id) ?? [],
    isProtectedRequest,
    protectionOf,
    requestsOfHandler: (id) => requestsReachedFrom([id]),
    appKeysIn: (value) => idsOf(keysIn(value, '$app'), app),
    sourceIdsIn: (value) => idsOf(keysIn(value, '$sources'), sources),
    handlerIdsIn: (value) => idsOf(keysIn(value, '$handlers'), handlers),
    keysIn,
    readsName: (value, name) => isRead(keysIn(value, name)),
    once,
  };
}
