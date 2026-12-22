import { isDevMode } from './dev-mode.js';
import { engineFieldsOf } from './engine-fields.js';

/**
 * Throws when properties in widget.props collide with base widget props, or with a field that the
 * engine writes into the `templateData` of the widget's kind (`value`, `errors`, `touched` and
 * `rows` of an input, `children` of a layout, `invalid` of an action). A prop with such a name
 * would hide the field. Only runs when dev mode is enabled via enableDevMode().
 *
 * @param widgetUid to describe which field has collisions
 * @param props widget.props
 * @param base widget props
 * @param kind the kind of the widget, which names the fields of the engine
 */
export function assertNoPropCollisions(
  widgetUid: string,
  props: Record<string, unknown> | undefined,
  base: Record<string, unknown>,
  kind?: string,
): void {
  if (!isDevMode()) {
    return;
  }
  const engineFields = engineFieldsOf(kind);
  const collisions = Object.keys(props ?? {}).filter((k) => k in base || engineFields.includes(k));
  if (collisions.length > 0) {
    throw new Error(
      `[GolemUI] Widget "${widgetUid}": prop keys [${collisions.join(', ')}] collide with widget fields`,
    );
  }
}
