import type { JsonObject } from '../../format/json-value.js';
import type { AppRuntimeOperationsResult } from '../app-runtime-operation.js';
import type { AppChangeToApprove, AppRuntimeOptions } from '../app-runtime-options.js';
import type { AppRuntime } from '../app-runtime.js';
import { agentDocument, agentRequests, agentWritableKeys } from '../fixtures/agent-app.js';
import { runApp, type RunAppSetup, type TestApp } from '../testing/run-app.js';
import type { Json } from '../testing/widgets.js';

/** An app of a spec with each question that the host got. */
export type AgentApp = TestApp & {
  readonly questions: AppChangeToApprove[];
  /** Sends a batch. */
  send(...operations: Json[]): Promise<AppRuntimeOperationsResult>;
};

/** What `runAgentApp` changes beside the options of `runApp`. */
export type AgentAppSetup = RunAppSetup & {
  document?: Json;
  /** The answer of the host. With `null` the host has no function. The default is `true`. */
  answer?: Json;
};

/** One record for the page of an order. */
export const ORDER = { customer: 'Ada', status: 'open', lines: [], version: 3 };

/** The first answers of the page with the list. */
export const LISTS: { readonly [requestId: string]: readonly unknown[] } = {
  'orders.list': [[{ id: '1', customer: 'Ada' }]],
  'statuses.list': [['open', 'closed']],
};

/** The answers of the page of an order. */
export const ORDER_ANSWERS: { readonly [requestId: string]: readonly unknown[] } = {
  ...LISTS,
  'orders.get': [ORDER],
  'stock.list': [{ total: 7 }],
};

/**
 * Starts the example app of the changes of an agent.
 *
 * @param setup - What is different from the example app and from a host that approves each change.
 * @returns The app with the questions of the host.
 */
export function runAgentApp(setup: AgentAppSetup = {}): AgentApp {
  const { document = agentDocument, answer = true, options, ...rest } = setup;
  const questions: AppChangeToApprove[] = [];
  const approveChange: AppRuntimeOptions['approveChange'] = (change) => {
    questions.push(change);
    return typeof answer === 'function' ? answer(change) : answer;
  };
  const app = runApp(document, {
    requests: agentRequests,
    answers: LISTS,
    ...rest,
    options: {
      agentWritable: agentWritableKeys,
      ...(answer === null ? {} : { approveChange }),
      ...options,
    },
  });
  return {
    ...app,
    questions,
    send: (...operations) => app.runtime.applyOperations(operations),
  };
}

/**
 * Opens the page of an order and waits for its record.
 *
 * @param app - A running example app with `ORDER_ANSWERS`.
 */
export async function openOrder({ runtime, core }: TestApp): Promise<void> {
  await core.parts.routes.navigate('order', { params: { id: '1' } });
  await runtime.idle();
}

/**
 * Lists the codes of a refused batch.
 *
 * @param result - The result of `applyOperations`.
 * @returns The codes in their order. A batch that applied gives the text `applied`.
 */
export function codesOf(result: AppRuntimeOperationsResult): string[] | 'applied' {
  return result.ok ? 'applied' : result.issues.map(({ code }) => code);
}

/**
 * Reads the values of the page on the screen.
 *
 * @param runtime - The running app.
 * @returns The data of the form, with the values that nobody saved.
 */
export const dataOf = ({ view }: AppRuntime): JsonObject =>
  view.surfaces()[0].store.getState().data as JsonObject;

/**
 * Makes an operation that replaces one value of the document.
 *
 * @param path - The JSON Pointer of the value.
 * @param value - The new value.
 * @returns The operation `replace`.
 */
export const replace = (path: string, value: Json): Json => ({ op: 'replace', path, value });

/**
 * Makes an operation that adds one value to the document.
 *
 * @param path - The JSON Pointer of the new value.
 * @param value - The value.
 * @returns The operation `add`.
 */
export const add = (path: string, value: Json): Json => ({ op: 'add', path, value });

/**
 * Makes an operation that removes one value of the document.
 *
 * @param path - The JSON Pointer of the value.
 * @returns The operation `remove`.
 */
export const remove = (path: string): Json => ({ op: 'remove', path });

/**
 * Makes an operation that writes a live value.
 *
 * @param path - For example `app.filter`.
 * @param value - The new value.
 * @returns The operation `setApp`.
 */
export const setApp = (path: string, value: Json): Json => ({ op: 'setApp', path, value });

/** Finds a widget of the example app by its name, also in a layout and in a row. */
function widgetIn(widgets: readonly Json[], name: string): Json {
  return widgets
    .flatMap((widget) => {
      const inside = widget.props?.template ? [widget.props.template] : (widget.children ?? []);
      return [(widget.uid ?? widget.path) === name ? widget : widgetIn(inside, name)];
    })
    .find((widget) => widget !== undefined);
}

const placeOf = (surface: string) => ({
  [surface.startsWith('pages.') ? 'page' : 'dialog']: surface,
});

/**
 * Makes an operation that changes keys of one widget of the example app.
 *
 * @param surface - For example `pages.order`.
 * @param name - The name of the widget.
 * @param keys - The new keys. The other ones stay.
 * @returns The operation `upsertWidget`.
 */
export function change(surface: string, name: string, keys: Json): Json {
  const [part, id] = surface.split('.');
  const { body } = (agentDocument as Json)[part][id];
  const widget = { ...structuredClone(widgetIn(body, name)), ...keys };
  return { op: 'upsertWidget', ...placeOf(surface), widget };
}

/**
 * Makes an operation that puts a widget into a page or a dialog.
 *
 * @param surface - For example `pages.order`.
 * @param widget - The widget. It replaces the one with the same name.
 * @param position - The place, such as `{ before: 'save' }`. The default is the end.
 * @returns The operation `upsertWidget`.
 */
export const put = (surface: string, widget: Json, position: Json = {}): Json => ({
  op: 'upsertWidget',
  ...placeOf(surface),
  widget,
  ...position,
});

/**
 * Makes an operation that removes a widget.
 *
 * @param surface - For example `pages.order`.
 * @param uid - The name of the widget.
 * @returns The operation `removeWidget`.
 */
export const take = (surface: string, uid: string): Json => ({
  op: 'removeWidget',
  ...placeOf(surface),
  uid,
});
