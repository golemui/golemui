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
   * @param event - The event as the host would get it. Its `name` is the reference to the handler.
   * @param cause - `by` is the event of the widget, such as `click`.
   */
  startFromEvent(surface: Surface, handlerId: string, event: AppHostEvent, cause: Cause): void;
  /** The user submitted a valid form whose page names a handler for it. */
  startFromSubmit(surface: Surface, handlerId: string, cause: Cause): void;
};
