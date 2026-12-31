import type { AppPageDraft } from '../../../format/app-document.js';
import type { JsonObject } from '../../../format/json-value.js';
import type { RuntimeCore } from '../../runtime-core.js';
import { argsOfSource } from '../../sources/source-key.js';
import { idOfReference } from '../../state/app-scope.js';
import type { SentPaths, Surface } from '../../surface/surface.js';
import { noteReads } from '../noted-reads.js';
import { plainCopyOf } from '../plain-copy.js';
import { isSaveOfPage, type RecordOfPage } from '../save-of-page.js';
import { DONE, type Effect, type StepWork } from './step-work.js';

const ALL_VALUES: SentPaths = { values: [''], lists: [] };
const NO_VALUES: SentPaths = { values: [], lists: [] };

/** Only a page with a `draft` compares its values with the saved ones. */
function draftOf(core: RuntimeCore, { kind, id }: Surface): AppPageDraft | undefined {
  const { pages } = core.getState().document;
  return kind === 'page' && Object.hasOwn(pages, id) ? pages[id].draft : undefined;
}

/** The source of the `draft` loads the record, so its args name it. */
function recordOfPage(draft: AppPageDraft, { core, start, place }: StepWork): RecordOfPage {
  const state = core.getState();
  // The user can have left the page, and the step still reads the values of it.
  const values = place.pageValues();
  const sourceId = idOfReference(draft.from);
  const source = state.document.sources?.[sourceId];
  const computed = source && argsOfSource(core, source, { ...state, ...values });
  const args = computed?.failure === undefined ? computed?.args : undefined;
  return {
    args: args ?? {},
    data: start.data,
    record: values.sources[sourceId]?.data,
    written: place.written(),
  };
}

/** Calls a request of the host and tells the routes, because the request can be a save. */
export const request: Effect<'request'> = async (step, work) => {
  const { core, start, place, compute } = work;
  const { sources, routes } = core.parts;
  const { surface, event, data } = start;
  const requestId = idOfReference(step.request);
  const draft = draftOf(core, surface);
  const reads = draft === undefined ? undefined : noteReads(data, event.row?.path);
  const computed = compute(step.args ?? {}, reads?.data ?? data);
  // The copy reads each value of the args now. The size limit does not count what a getter gives,
  // so it runs again for the copy. The part that calls the host checks the args.
  const args = (
    reads === undefined
      ? computed
      : core.evaluate('{{ $args }}', { $args: plainCopyOf(computed, reads.noteSent) })
  ) as JsonObject;
  const paths = reads?.sent() ?? ALL_VALUES;
  const written = place.written();
  const isSave = draft === undefined || isSaveOfPage(args, paths.values, recordOfPage(draft, work));
  const result = await sources.request(requestId, args, start.cause);
  if (!place.hasOtherRecord()) {
    const saved = isSave
      ? surface.sentData(data, paths, written)
      : surface.sentData(data, NO_VALUES, {});
    routes.requestSucceeded(surface, requestId, saved);
  }
  return { result };
};

/** Loads a source again and waits for the answer. */
export const reload: Effect<'reload'> = async (step, { core, start }) => {
  await core.parts.sources.reload(idOfReference(step.source), start.cause);
  return DONE;
};
