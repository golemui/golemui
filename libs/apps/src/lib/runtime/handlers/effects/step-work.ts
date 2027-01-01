import type { AppEffectName, HandlerStep } from '../../../format/handler-steps.js';
import type { JsonObject, JsonValue, TemplateValue } from '../../../format/json-value.js';
import type { RuntimeCore } from '../../runtime-core.js';
import type { FailedRequests } from '../failed-requests.js';
import type { HandlerStart } from '../handler-start.js';
import type { RunPlace } from '../run-place.js';
import { jsonOf } from '../step-failure.js';

/** What a step gets to do its work. */
export type StepWork = {
  readonly core: RuntimeCore;
  readonly start: HandlerStart;
  readonly place: RunPlace;
  /**
   * Computes a value of the step with the values of this moment.
   *
   * @param value - The value as the document has it.
   * @param data - The value of `$event.data`. The default is the data of the event with no secret
   * value.
   */
  compute(value: TemplateValue, data?: JsonObject): unknown;
  /** Waits for an answer. `idle()` does not wait for it while `isWaiting()` is `true`. */
  waitForPerson<Answer>(answer: Promise<Answer>, isWaiting: () => boolean): Promise<Answer>;
  /** Counts a page or a dialog that opens. It throws when too many opened with no action. */
  countOpening(): void;
  /** A step that shows something to the user notes it here. */
  readonly failedRequests: Pick<FailedRequests, 'noteShown'>;
};

/** How a step ended, when it did not fail. */
export type StepEnd = {
  /** The value of `$results.<id>`. */
  readonly result?: JsonValue;
  /** `true` when no later step runs. This is no failure. */
  readonly endsRun?: boolean;
  /** The reason why the step had no place to work. */
  readonly skipped?: string;
};

/**
 * The code of one effect. The twelve functions of this type share these parameters.
 *
 * @param step - The step of the document.
 * @param work - What the step gets from its run.
 * @returns How the step ended.
 * @throws StepFailure when the step cannot do its work.
 */
export type Effect<Name extends AppEffectName> = (
  step: Extract<HandlerStep, { effect: Name }>,
  work: StepWork,
) => StepEnd | Promise<StepEnd>;

/** The end of a step with no result. */
export const DONE: StepEnd = Object.freeze({});
/** The reason of a step whose form is not on the screen any more, or shows another record. */
export const PAGE_GONE = 'its page, dialog or record is gone';
/** The reason of a step for a row that the user removed, or that new data does not name. */
export const ROW_GONE = 'the row of the event is gone';

/**
 * Computes a map of the step, such as `params`, for another part.
 *
 * @param values - The map of the document.
 * @param work - What the step got.
 * @returns A copy as JSON. A key whose value is `undefined` is left out.
 * @throws StepFailure for a value that JSON does not have.
 */
export function computedMap(
  values: { readonly [name: string]: TemplateValue },
  { compute }: StepWork,
): JsonObject {
  return jsonOf(compute(values)) as JsonObject;
}

/**
 * Waits until the part did the work of a call. During the first step of a run, the change of the
 * state waits for the work that is open.
 *
 * @param answer - What the call gave.
 * @throws The reason, when the part refused the call at once.
 */
export async function afterCall(answer?: Promise<unknown>): Promise<void> {
  await Promise.race([answer, Promise.resolve()]);
}
