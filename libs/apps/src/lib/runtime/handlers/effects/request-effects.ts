import type { JsonObject } from '../../../format/json-value.js';
import type { RuntimeCore } from '../../runtime-core.js';
import { idOfReference } from '../../state/app-scope.js';
import type { SentPaths, Surface } from '../../surface/surface.js';
import { noteReads } from '../noted-reads.js';
import { plainCopyOf } from '../plain-copy.js';
import { DONE, type Effect } from './step-work.js';

const ALL_VALUES: SentPaths = { values: [''], lists: [] };

/** Only a page with a `draft` compares its values with the saved ones. */
function hasDraft(core: RuntimeCore, { kind, id }: Surface): boolean {
  const { pages } = core.getState().document;
  return kind === 'page' && Object.hasOwn(pages, id) && pages[id].draft !== undefined;
}

/** Calls a request of the host and tells the routes, because the request can be a save. */
export const request: Effect<'request'> = async (step, { core, start, place, compute }) => {
  const { sources, routes } = core.parts;
  const { surface, event, data } = start;
  const requestId = idOfReference(step.request);
  const reads = hasDraft(core, surface) ? noteReads(data, event.row?.path) : undefined;
  const computed = compute(step.args ?? {}, reads?.data ?? data);
  // The copy reads each value of the args now. The size limit does not count what a getter gives,
  // so it runs again for the copy. The part that calls the host checks the args.
  const args = (
    reads === undefined
      ? computed
      : core.evaluate('{{ $args }}', { $args: plainCopyOf(computed, reads.noteSent) })
  ) as JsonObject;
  const sentPaths = reads?.sent() ?? ALL_VALUES;
  const written = place.written();
  const result = await sources.request(requestId, args, start.cause);
  if (!place.hasOtherRecord()) {
    routes.requestSucceeded(surface, requestId, surface.sentData(data, sentPaths, written));
  }
  return { result };
};

/** Loads a source again and waits for the answer. */
export const reload: Effect<'reload'> = async (step, { core, start }) => {
  await core.parts.sources.reload(idOfReference(step.source), start.cause);
  return DONE;
};
