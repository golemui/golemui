import type { AppDocument } from '../format/app-document.js';
import type { AppWidget } from '../format/app-widget.js';
import type { AppPageBody } from '../validate/page-body.js';

/**
 * What a catalog does not say about one widget type, in words for a language model.
 *
 * @example
 * const sidebar: AppWidgetText = {
 *   description: 'A part at the side of the page. The first child is the part at the side.',
 *   events: { change: '`open`: true when the part at the side is visible' },
 *   minorProps: ['closeLabel'],
 * };
 */
export type AppWidgetText = {
  readonly description?: string;
  /** For each event: what `$event.detail` holds. */
  readonly events?: { readonly [event: string]: string };
  readonly example?: AppWidget;
  /**
   * Props that only replace a default text or icon. A short description of the widget can give only
   * their number.
   */
  readonly minorProps?: readonly string[];
};

/**
 * What a widget set and its validators say about themselves to a language model. A widget set can
 * give these texts beside its catalog.
 *
 * @example
 * const texts: AppFormatTexts = {
 *   widgets: { heading: { description: 'The title of a part of the page.' } },
 *   validators: { string: 'required, minLength, maxLength, pattern, format' },
 * };
 */
export type AppFormatTexts = {
  readonly widgets?: { readonly [widgetType: string]: AppWidgetText };
  /** For each validator type: its rules in one line. */
  readonly validators?: { readonly [validatorType: string]: string };
  readonly exampleApp?: AppDocument;
  readonly examplePage?: AppPageBody;
};
