import type { FormEventRow } from '@golemui/core';
import type { AppHostEvent } from '../../app-host-event.js';
import { isGoneRow } from '../../surface/followed-rows.js';
import {
  eventWithNoSecret,
  type HandlerStart,
  referenceOf,
  type StepEvent,
} from '../handler-start.js';
import { plainCopyOf } from '../plain-copy.js';
import type { RunPlace } from '../run-place.js';
import { DONE, type Effect } from './step-work.js';

/** Shows a short message. */
export const toast: Effect<'toast'> = ({ level, text }, { core, compute, failedRequests }) => {
  if (core.showToast({ level, text: String(compute(text) ?? '') })) {
    failedRequests.noteShown('toast');
  }
  return DONE;
};

/**
 * Gives the indexes of now. A path can have more indexes than the row of the event, because another
 * repeater can show the list of a fixed index.
 */
function indexesOf(row: FormEventRow, { path }: FormEventRow): number[] {
  const keys = row.path.split('.');
  const keysNow = path.split('.');
  let position = keys.length;
  return row.indexes.reduceRight<number[]>((indexes, index) => {
    position = keys.lastIndexOf(String(index), position - 1);
    return [Number(keysNow[position]), ...indexes];
  }, []);
}

/**
 * Gives the data of now with no secret value, and the row at its place of now. When the page or the
 * row is gone, both are the ones of the event, because an index of the event says nothing about
 * newer data.
 */
function dataAndRow(
  start: HandlerStart,
  place: RunPlace,
): Pick<StepEvent, 'data' | 'row' | 'widget'> {
  const { event, row } = start;
  const form = place.form();
  const rowNow = row?.now();
  if (form === undefined || (rowNow !== undefined && isGoneRow(rowNow))) {
    return eventWithNoSecret(start);
  }
  const { widget } = event;
  const data = form.redacted(form.data());
  if (rowNow === undefined || event.row === undefined) {
    return { data, widget };
  }
  const newRow = { ...rowNow, indexes: indexesOf(event.row, rowNow) };
  if (widget?.path === undefined) {
    return { data, row: newRow, widget };
  }
  const path = `${rowNow.path}${widget.path.slice(event.row.path.length)}`;
  return { data, row: newRow, widget: { ...widget, path } };
}

/** Sends an event to the host. The copies are for a host that changes a value of the event. */
export const emit: Effect<'emit'> = ({ name, context }, { core, start, place, compute }) => {
  const { data, widget, row } = dataAndRow(start, place);
  const event = plainCopyOf({
    name,
    payload: context === undefined ? undefined : compute(context),
    data,
    ...referenceOf(start.surface),
    widget,
    row,
  }) as AppHostEvent;
  core.callHost(() => core.options.callbacks.onEvent?.(event));
  return DONE;
};
