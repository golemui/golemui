import { valueOfKey } from '../../decode/describe-value.js';
import type { AppDialog, AppDocument, AppPage } from '../../format/app-document.js';
import type { CompiledSurface } from '../compile/compile-surface.js';
import type { AppState, HandlerState, OpenSurface, SourceState } from '../runtime-core.js';
import { keysReadIn } from './keys-read.js';

/** The names that the form of a page adds to its expressions, with no `$`. */
export const PAGE_NAMES: readonly string[] = ['sources', 'route', 'app', 'handlers'];
/** A dialog also reads the `context` of the step that opened it. */
export const DIALOG_NAMES: readonly string[] = [...PAGE_NAMES, 'dialog'];

const IDLE_SOURCE: SourceState = Object.freeze({ status: 'idle' });
const IDLE_HANDLER: HandlerState = Object.freeze({ status: 'idle' });
/** A value of `on` with this start names a handler. Each other value names an event of the host. */
const HANDLER_START = 'handlers.';

/** The sources and the handlers whose records a page or a dialog reads. */
export type SurfaceReads = {
  readonly sources: readonly string[];
  readonly handlers: readonly string[];
};

/** The values of the names of a page or dialog. */
export type SurfaceValues = {
  readonly sources: { readonly [id: string]: SourceState };
  readonly route: AppState['route'];
  readonly app: AppState['app'];
  readonly handlers: { readonly [id: string]: HandlerState };
  readonly dialog?: AppState['app'];
};

/**
 * Gives the id of a part from its reference.
 *
 * @param reference - A reference such as `sources.orders`.
 * @returns The text after the first dot, such as `orders`.
 */
export function idOfReference(reference: string): string {
  return reference.slice(reference.indexOf('.') + 1);
}

/**
 * Gives the id of the handler that a value of `on` names.
 *
 * @param name - The value of `on`, such as `handlers.save`.
 * @returns For example `save`. `undefined` for an event of the host.
 */
export function handlerIdOf(name: string): string | undefined {
  return name.startsWith(HANDLER_START) ? idOfReference(name) : undefined;
}

/**
 * Lists what a page or dialog can read. A record that it does not name is not a reason to compute
 * the page again.
 *
 * @param part - The page or dialog of the document.
 * @param compiled - The same page or dialog after the compile.
 * @param document - The document. An expression can name a handler that only a dialog starts.
 * @returns The ids of the sources and of the handlers, each one time.
 */
export function readsOf(
  part: AppPage | AppDialog,
  compiled: CompiledSurface,
  { handlers: allHandlers = {} }: AppDocument,
): SurfaceReads {
  const page: Partial<AppPage> = part;
  const sources = [...(page.uses ?? []), ...(page.draft === undefined ? [] : [page.draft.from])];
  const names = [...compiled.events.values()].map(({ name }) => name);
  const submit = page.on?.submit;
  const started = [...names, ...(submit === undefined ? [] : [submit])].flatMap(
    (name) => handlerIdOf(name) ?? [],
  );
  const read = keysReadIn(part, '$handlers');
  return {
    sources: [...new Set(sources.map(idOfReference))],
    handlers: [...new Set([...started, ...(read === 'every' ? Object.keys(allHandlers) : read)])],
  };
}

function recordsOf<Item>(
  ids: readonly string[],
  records: { readonly [id: string]: Item },
  idle: Item,
  known: { readonly [id: string]: Item } | undefined,
): { readonly [id: string]: Item } {
  const next = Object.fromEntries(
    ids.map((id) => [id, (valueOfKey(records, id) as Item | undefined) ?? idle]),
  );
  return known !== undefined && ids.every((id) => known[id] === next[id]) ? known : next;
}

/**
 * Gives the values that a page or dialog reads.
 *
 * @param state - The state of the app.
 * @param reads - What the page or dialog can read.
 * @param open - The open page or dialog.
 * @param known - The values of before.
 * @returns The values by the name with no `$`. It is `known` itself while no value changed, so that
 * the form computes nothing.
 */
export function valuesOf(
  state: AppState,
  reads: SurfaceReads,
  open: OpenSurface,
  known: SurfaceValues | undefined,
): SurfaceValues {
  const { route, app, dialog } = state;
  const next: SurfaceValues = {
    sources: recordsOf(reads.sources, state.sources, IDLE_SOURCE, known?.sources),
    route,
    app,
    handlers: recordsOf(reads.handlers, state.handlers, IDLE_HANDLER, known?.handlers),
    ...(dialog?.key === open.key ? { dialog: dialog.context } : {}),
  };
  const isSame =
    known !== undefined &&
    known.sources === next.sources &&
    known.route === next.route &&
    known.app === next.app &&
    known.handlers === next.handlers &&
    known.dialog === next.dialog;
  return isSame ? known : next;
}
