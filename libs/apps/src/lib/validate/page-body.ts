import { decodeBody, decodeStates } from '../decode/decode-app-document.js';
import { REPEATER_TYPE, ROW_TEMPLATE_PROP } from '../decode/decode-widget.js';
import { optional, required, strictObject } from '../decode/decoders.js';
import { childPointer } from '../decode/json-pointer.js';
import type { AppStates } from '../format/app-document.js';
import type { AppWidget } from '../format/app-widget.js';

/**
 * The states and the widgets of one page or dialog, with no other key of it.
 *
 * @example
 * const pageBody: AppPageBody = {
 *   states: { business: "$form.type === 'business'" },
 *   body: [{ kind: 'input', type: 'textinput', path: 'vat', 'label.business': 'Company VAT' }],
 * };
 */
export type AppPageBody = {
  states?: AppStates;
  body: AppWidget[];
};

/** One widget of a body with its place. */
export type PlacedWidget = {
  widget: AppWidget;
  /** The JSON Pointer of the widget. It starts at the page body. */
  pointer: string;
};

/** Checks the form of a page body with the rules of a page of a document, and builds its copy. */
export const decodePageBody = strictObject<AppPageBody>({
  expected: 'a page body object',
  owner: 'the page body',
  shape: {
    states: optional(decodeStates),
    body: required(decodeBody),
  },
  otherNames: { form: 'body' },
});

/** The decoder accepts a repeater only with a layout widget in this prop. */
function rowTemplateOf(widget: AppWidget): AppWidget | undefined {
  if (widget.type !== REPEATER_TYPE) {
    return undefined;
  }
  return widget.props?.[ROW_TEMPLATE_PROP] as AppWidget | undefined;
}

function addWidget(widget: AppWidget, pointer: string, widgets: PlacedWidget[]): void {
  widgets.push({ widget, pointer });
  const rowTemplate = rowTemplateOf(widget);
  if (rowTemplate !== undefined) {
    const templatePointer = childPointer(childPointer(pointer, 'props'), ROW_TEMPLATE_PROP);
    addWidget(rowTemplate, templatePointer, widgets);
  }
  if (widget.kind === 'layout') {
    const childrenPointer = childPointer(pointer, 'children');
    widget.children.forEach((child, index) => {
      addWidget(child, childPointer(childrenPointer, index), widgets);
    });
  }
}

/**
 * Lists every widget of a page body: the widgets of `body`, the children of each layout and the
 * row template of each repeater.
 *
 * @param pageBody - A page body that the decoder accepted. So its nesting has a limit.
 * @returns The widgets in the order of the document. A widget stands before the widgets inside
 * it.
 * @example
 * widgetsOf({ body: [{ kind: 'layout', type: 'grid', children: [divider] }] });
 * // [{ widget: grid, pointer: '/body/0' }, { widget: divider, pointer: '/body/0/children/0' }]
 */
export function widgetsOf(pageBody: AppPageBody): PlacedWidget[] {
  const widgets: PlacedWidget[] = [];
  const bodyPointer = childPointer('', 'body');
  pageBody.body.forEach((widget, index) => {
    addWidget(widget, childPointer(bodyPointer, index), widgets);
  });
  return widgets;
}
