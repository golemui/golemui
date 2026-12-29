import { isPlainObject } from '../../decode/describe-value.js';
import { jsonCopyOf } from '../json-copy.js';
import type { HandlerStart } from './handler-start.js';
import { isSameJson } from './same-json.js';

/** One handler runs one time in one place: a page or dialog, or one row of a repeater in it. */
type Place<Start> = { readonly running: Start; readonly waiting?: Start };

/** Decides which start of a handler runs, waits or does nothing. */
export type StartQueue<Start extends HandlerStart> = {
  /**
   * A new start.
   *
   * @returns `true` when it runs now. Otherwise it waits, or it does nothing.
   */
  add(start: Start): boolean;
  /**
   * The run of a start ended.
   *
   * @returns The start that waited for it. It runs now.
   */
  end(start: Start): Start | undefined;
  /** Lists the starts that run and the ones that wait. */
  all(): readonly Start[];
};

/**
 * Names the place of a start: its page or dialog, its handler and its row of a repeater. The same
 * page with another record is another place.
 *
 * @param start - The start.
 * @returns The same text for two starts that share one place.
 */
export function placeKeyOf({ record, handlerId, row }: HandlerStart): string {
  // An id can have a comma or a dot, so the parts are not joined as they are.
  return JSON.stringify([record, handlerId, row?.key]);
}

/**
 * Says if the detail of a click names what the user picked, such as a row of a table. A DOM event
 * with no detail gives `null`. A number is no pick, because the browser counts the clicks there: a
 * double click on a custom "Pay" with 1 and then 2 must not pay two times.
 */
function isPick({ event: { detail } }: HandlerStart): boolean {
  const isEmpty = detail === undefined || detail === null;
  return !isEmpty && typeof detail !== 'number' && jsonCopyOf(detail, 'leaveOut').ok;
}

/** Gives the id of the picked row, as text. A table and a chart give the row at the key `row`. */
function pickedIdOf(detail: unknown): string | undefined {
  const row = isPlainObject(detail) ? detail['row'] : undefined;
  const id = isPlainObject(row) ? row['id'] : undefined;
  return typeof id === 'number' || (typeof id === 'string' && id !== '') ? String(id) : undefined;
}

/**
 * Says if two clicks pick the same row. With an `id`, the row is the same one also when its values
 * or its index are new, because a second "Pay" for one record must not run. Two tables can have
 * different records with one `id`.
 */
function isSamePick({ event: firstEvent }: HandlerStart, { event: secondEvent }: HandlerStart) {
  const { detail: first } = firstEvent;
  const { detail: second } = secondEvent;
  const isOneWidget = firstEvent.widget?.uid === secondEvent.widget?.uid;
  const id = pickedIdOf(first);
  if (!isOneWidget || id === undefined || id !== pickedIdOf(second)) {
    return isSameJson(first, second);
  }
  const withoutRow = (detail: unknown) => ({ ...(detail as object), row: id, index: null });
  return isSameJson(withoutRow(first), withoutRow(second));
}

/** Gives the start that waits after a new one came during a run. */
function waitingAfter<Start extends HandlerStart>(
  { running, waiting }: Place<Start>,
  start: Start,
): Start | undefined {
  const { by } = start.cause;
  if (by !== 'click' && by !== 'submit') {
    // The next run must see the newest value that the user typed.
    return start;
  }
  // A submit has no detail.
  if (!isPick(start) || !isPick(running)) {
    return waiting;
  }
  const isWaitingPick = waiting?.cause.by === 'click';
  if (isSamePick(start, running)) {
    // The newest pick is the row whose run works, so nobody needs the click on another row now.
    return isWaitingPick ? undefined : waiting;
  }
  return isWaitingPick && isSamePick(start, waiting) ? waiting : start;
}

/**
 * Creates the rule for a handler that starts while it runs already.
 *
 * - A click and a submit do nothing, so a double click on "Pay" pays one time.
 * - A click on another row of a table waits. The `id` of the row in the `detail` of the two clicks
 *   says that it is another one, or the complete `detail` when a row has no `id`. The newest click
 *   decides which row waits.
 * - Each other event waits, and only the newest one.
 *
 * @returns The queue. It knows nothing about the steps of a handler.
 * @example
 * const queue = createStartQueue();
 * queue.add(clickOnRow3); // true
 * queue.add(clickOnRow4); // false, it waits
 * queue.end(clickOnRow3); // clickOnRow4
 */
export function createStartQueue<Start extends HandlerStart>(): StartQueue<Start> {
  const places = new Map<string, Place<Start>>();
  return {
    add(start) {
      const key = placeKeyOf(start);
      const place = places.get(key);
      if (place === undefined) {
        places.set(key, { running: start });
        return true;
      }
      places.set(key, { ...place, waiting: waitingAfter(place, start) });
      return false;
    },
    end(start) {
      const key = placeKeyOf(start);
      const next = places.get(key)?.waiting;
      if (next === undefined) {
        places.delete(key);
      } else {
        places.set(key, { running: next });
      }
      return next;
    },
    all: () =>
      [...places.values()].flatMap(({ running, waiting }) =>
        waiting === undefined ? [running] : [running, waiting],
      ),
  };
}
