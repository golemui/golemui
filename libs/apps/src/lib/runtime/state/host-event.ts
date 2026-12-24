import type { FormEvent } from '@golemui/core';
import type { AppHostEvent } from '../app-host-event.js';
import type { OpenForm } from '../surface/surface.js';
import { nameWithoutRows, type IssuePlace } from '../surface/surface-errors.js';

/**
 * Makes the event of the host from the event of a widget.
 *
 * @param name - The name of the host event.
 * @param form - The page or dialog of the widget.
 * @param event - The event as the form component gives it.
 * @param place - The page or dialog of the event. It is empty for one page body.
 * @returns The event with a copy of the data of the form.
 */
export function hostEventOf(
  name: string,
  form: OpenForm,
  { detail, widget, row }: FormEvent,
  place: IssuePlace,
): AppHostEvent {
  const { type, path } = widget;
  return {
    name,
    data: form.data(),
    ...(detail === undefined ? {} : { detail }),
    ...place,
    widget: {
      uid: nameWithoutRows(widget.uid, row?.indexes ?? []),
      type,
      ...(path === undefined ? {} : { path }),
    },
    ...(row === undefined ? {} : { row: { ...row, indexes: [...row.indexes] } }),
  };
}
