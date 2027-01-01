import { isPlainObject, quoteText } from '../../../decode/describe-value.js';
import type { JsonObject } from '../../../format/json-value.js';
import type { RuntimeCore } from '../../runtime-core.js';
import { shapeOfSurface } from '../../compile/surface-shape.js';
import { secretPlacesOf, writesRedactedText } from '../../secrets/secret-places.js';
import { idOfReference } from '../../state/app-scope.js';
import { jsonOf, redactedTextFailed, stepFailed } from '../step-failure.js';
import {
  afterCall,
  computedMap,
  DONE,
  type Effect,
  PAGE_GONE,
  type StepWork,
} from './step-work.js';

/**
 * Waits for the work that is open at the moment of the event. Another handler of the same moment
 * can open a page or a dialog in it, and a step that closes one must see it.
 */
async function openWorkDone(): Promise<void> {
  await afterCall();
}

/** Says why a step cannot open a page or a dialog now. */
function reasonToSkip({ core, place }: StepWork): string | undefined {
  if (!core.isStarted()) {
    return 'the app is not on the screen';
  }
  return place.canMoveUser() ? undefined : PAGE_GONE;
}

/** Says if a step opens a page. A new query changes only `$route.query` of the open page. */
function isOtherPage({ core }: StepWork, pageId: string, params: JsonObject): boolean {
  const { page, params: openParams } = core.getState().route;
  return (
    page !== pageId ||
    Object.entries(params).some(([name, value]) => String(value) !== openParams[name])
  );
}

/** Opens another page. The run ends with no failure when the user stays on the page. */
export const navigate: Effect<'navigate'> = async (step, work) => {
  const { core, place } = work;
  await openWorkDone();
  const skipped = reasonToSkip(work);
  if (skipped !== undefined) {
    return { skipped };
  }
  const pageId = idOfReference(step.page);
  if (!Object.hasOwn(core.getState().document.pages, pageId)) {
    throw stepFailed(`The app has no page ${quoteText(pageId)}.`);
  }
  const params = computedMap(step.params ?? {}, work);
  const query = computedMap(step.query ?? {}, work);
  if (isOtherPage(work, pageId, params)) {
    work.countOpening();
  }
  const endChange = place.startChange();
  const answer = core.parts.routes.navigate(pageId, { params, query, replace: step.replace });
  const isLeaving = await work.waitForPerson(answer, () => core.getState().leaveQuestion !== null);
  if (!isLeaving) {
    return { endsRun: true };
  }
  endChange();
  place.movedUser();
  return DONE;
};

function firstDataOf(data: unknown, core: RuntimeCore, dialogId: string): JsonObject | undefined {
  if (data === undefined || data === null) {
    return undefined;
  }
  if (!isPlainObject(data)) {
    throw stepFailed('The first data of a dialog must be an object.');
  }
  const firstData = jsonOf(data) as JsonObject;
  const { dialogs = {} } = core.getState().document;
  const { body = [] } = Object.hasOwn(dialogs, dialogId) ? dialogs[dialogId] : {};
  const places = secretPlacesOf(shapeOfSurface(body, core.options.catalog).data);
  if (writesRedactedText(places, firstData)) {
    throw redactedTextFailed();
  }
  return firstData;
}

/**
 * Reads the key of the open dialog between the changes of the state that come before and after this
 * call. A later read can find the dialog of another run.
 *
 * @returns The function that gives the key after `afterCall()`.
 */
function nextDialogKey(core: RuntimeCore): () => string | undefined {
  let dialogKey: string | undefined;
  core.update((state) => {
    dialogKey = state.dialog?.key;
    return state;
  });
  return () => dialogKey;
}

/** Opens a dialog. A step with an `id` waits for its end. */
export const openDialog: Effect<'openDialog'> = async (step, work) => {
  const { core, place, compute, failedRequests } = work;
  const skipped = reasonToSkip(work);
  if (skipped !== undefined) {
    return { skipped };
  }
  const context = computedMap(step.context ?? {}, work);
  const dialogId = idOfReference(step.dialog);
  const data =
    step.data === undefined ? undefined : firstDataOf(compute(step.data), core, dialogId);
  work.countOpening();
  const keyBefore = nextDialogKey(core);
  const answer = core.parts.dialogs.open(dialogId, place.opener(), {
    context,
    ...(data === undefined ? {} : { data }),
  });
  const keyAfter = nextDialogKey(core);
  await afterCall(answer);
  const dialogKey = keyAfter() === keyBefore() ? undefined : keyAfter();
  // The new dialog can take the place of the dialog of this run.
  place.movedUser();
  if (dialogKey !== undefined) {
    place.openedDialog(dialogKey);
    // The dialog of a step that waits is on the screen until the user or another run closes it. The app
    // does not know if the component could load the code of its dialogs.
    failedRequests.noteShown('dialog', () => step.id !== undefined || core.isOnScreen(dialogKey));
  }
  if (step.id === undefined) {
    return DONE;
  }
  const isOpen = () => dialogKey !== undefined && core.getState().dialog?.key === dialogKey;
  return { result: await work.waitForPerson(answer, isOpen) };
};

/** Closes the open dialog with a result. */
export const closeDialog: Effect<'closeDialog'> = async ({ result }, { core, place, compute }) => {
  await openWorkDone();
  if (!place.canMoveUser()) {
    return { skipped: PAGE_GONE };
  }
  if (!place.canCloseDialog()) {
    return { skipped: 'the open dialog is not the one of this run' };
  }
  const value = result === undefined ? undefined : compute(result);
  core.parts.dialogs.close(value === undefined ? null : jsonOf(value));
  place.movedUser();
  return DONE;
};
