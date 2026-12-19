import { decodeBody, decodeStates } from '../decode/decode-app-document.js';
import { REPEATER_TYPE, ROW_TEMPLATE_PROP } from '../decode/decode-widget.js';
import { optional, required, strictObject } from '../decode/decoders.js';
import { childPointer } from '../decode/json-pointer.js';
import type { AppStates } from '../format/app-document.js';
import type { AppWidget } from '../format/app-widget.js';
import { dotPathFault, isInRow, ROWS_KEY } from './check-paths.js';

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
  /** The JSON Pointer of the widget. */
  pointer: string;
  /** `true` for the row template of a repeater, which is always a layout widget. */
  isRowTemplate: boolean;
  /** `true` for a row template and for each widget inside one. Its expressions read `$item`. */
  isInRow: boolean;
  /**
   * For a widget in the row of a repeater: the text that the path of an input in that row
   * starts with, such as `lines.items.`. `undefined` outside a row, and in the row of a repeater
   * whose own path has a fault. Then the right paths of its row are not known.
   */
  rowPathStart: string | undefined;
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

function rowPathStartOf(repeater: PlacedWidget): string | undefined {
  const { widget, rowPathStart } = repeater;
  if (widget.kind !== 'input' || widget.path.includes('{{')) {
    return undefined;
  }
  const isOutsideItsRow = rowPathStart !== undefined && !isInRow(widget.path, rowPathStart);
  if (isOutsideItsRow || dotPathFault(widget.path) !== undefined) {
    return undefined;
  }
  return `${widget.path}.${ROWS_KEY}.`;
}

function addWidget(placed: PlacedWidget, widgets: PlacedWidget[]): void {
  const { widget, pointer } = placed;
  widgets.push(placed);
  const rowTemplate = rowTemplateOf(widget);
  if (rowTemplate !== undefined) {
    const templatePointer = childPointer(childPointer(pointer, 'props'), ROW_TEMPLATE_PROP);
    const template: PlacedWidget = {
      widget: rowTemplate,
      pointer: templatePointer,
      isRowTemplate: true,
      isInRow: true,
      rowPathStart: rowPathStartOf(placed),
    };
    addWidget(template, widgets);
  }
  if (widget.kind === 'layout') {
    const childrenPointer = childPointer(pointer, 'children');
    widget.children.forEach((child, index) => {
      const childPlace = childPointer(childrenPointer, index);
      const { isInRow, rowPathStart } = placed;
      addWidget(
        { widget: child, pointer: childPlace, isRowTemplate: false, isInRow, rowPathStart },
        widgets,
      );
    });
  }
}

/**
 * Lists every widget of a page body: the widgets of `body`, the children of each layout and the
 * row template of each repeater.
 *
 * @param pageBody - A page body that the decoder accepted. So its nesting has a limit.
 * @param basePointer - The JSON Pointer of the page body. The default is the root.
 * @returns The widgets in the order of the document. A widget stands before the widgets inside
 * it.
 * @example
 * widgetsOf({ body: [{ kind: 'layout', type: 'grid', children: [divider] }] });
 * // Two widgets, with the pointers '/body/0' and '/body/0/children/0'.
 */
export function widgetsOf(pageBody: AppPageBody, basePointer = ''): PlacedWidget[] {
  const widgets: PlacedWidget[] = [];
  const bodyPointer = childPointer(basePointer, 'body');
  pageBody.body.forEach((widget, index) => {
    const pointer = childPointer(bodyPointer, index);
    addWidget(
      { widget, pointer, isRowTemplate: false, isInRow: false, rowPathStart: undefined },
      widgets,
    );
  });
  return widgets;
}
