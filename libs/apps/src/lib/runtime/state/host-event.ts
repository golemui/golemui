import type { FormEvent } from '@golemui/core';
import type { JsonObject } from '../../format/json-value.js';
import type { AppHostEvent } from '../app-host-event.js';
import type { OpenForm } from '../surface/surface.js';
import { nameWithoutRows, type IssuePlace } from '../surface/surface-errors.js';

function eventWith(
  data: JsonObject,
  name: string,
  form: OpenForm,
  { detail, widget, row }: FormEvent,
  place: IssuePlace,
): AppHostEvent {
  const { type, path } = widget;
  // The detail of an input is its value, so the one of a secret input stays in the form.
  const isSecret = path !== undefined && form.hasSecretAt(path);
  return {
    name,
    data,
    ...(detail === undefined || isSecret ? {} : { detail }),
    ...place,
    widget: {
      uid: nameWithoutRows(widget.uid, row?.indexes ?? []),
      type,
      ...(path === undefined ? {} : { path }),
    },
    ...(row === undefined ? {} : { row: { ...row, indexes: [...row.indexes] } }),
  };
}

/**
 * Makes the event of the host from the event of a widget.
 *
 * @param name - The name of the host event.
 * @param form - The page or dialog of the widget.
 * @param event - The event as the form component gives it.
 * @param place - The page or dialog of the event. It is empty for one page body.
 * @returns The event with a copy of the data of the form. It has no secret value.
 */
export function hostEventOf(
  name: string,
  form: OpenForm,
  event: FormEvent,
  place: IssuePlace,
): AppHostEvent {
  return eventWith(form.redacted(form.data()), name, form, event, place);
}

/**
 * Makes the event that starts a handler, as `hostEventOf`, but with the secret values in `data`.
 * The args of a request need them. The part of the handlers takes them out for each other step.
 *
 * @param name - The reference to the handler.
 * @param form - The page or dialog of the widget.
 * @param event - The event as the form component gives it.
 * @param place - The page or dialog of the event.
 * @returns The event for `Handlers.startFromEvent`.
 */
export function handlerEventOf(
  name: string,
  form: OpenForm,
  event: FormEvent,
  place: IssuePlace,
): AppHostEvent {
  return eventWith(form.data(), name, form, event, place);
}
