import type { OpenRun } from '../agent/open-runs.js';
import type { AppHostEvent } from '../app-host-event.js';
import type { Cause } from '../runtime-core.js';
import type { Surface } from '../surface/surface.js';

/** The part that runs the handlers of the document. */
export type Handlers = {
  /**
   * A widget sent an event that names a handler.
   *
   * @param surface - The page or dialog of the widget.
   * @param handlerId - The id with no prefix.
   * @param event - The event with the reference to the handler as its `name`. Its `data` has the
   * secret values, which the event of the host does not have.
   * @param cause - `by` is the event of the widget, such as `click`.
   */
  startFromEvent(surface: Surface, handlerId: string, event: AppHostEvent, cause: Cause): void;
  /** The user submitted a valid form whose page names a handler for it. */
  startFromSubmit(surface: Surface, handlerId: string, cause: Cause): void;
  /**
   * The user did something that starts no handler, such as a click on a link, "back", or an answer
   * to a question. The limit of the work counts from 0 again, except while the app is changing.
   */
  noteUserAction(): void;
  /**
   * Lists the runs that did not end, for example because a dialog is open, and the ones that wait.
   */
  openRuns(): readonly OpenRun[];
};
