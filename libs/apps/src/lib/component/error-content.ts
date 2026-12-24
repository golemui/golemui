import type { FormWidget } from '@golemui/core';
import { isDevMode } from '@golemui/core/internals';
import { tooManyRowsHealthCode } from '../runtime/app-health-codes.js';
import type { AppHealth } from '../runtime/app-runtime-view.js';
import type { AppTexts } from './app-texts.js';

/** What the default error view of a page or dialog shows, and what happens to its form. */
export type PageErrorContent = {
  /** The text for the user. */
  text: string;
  /** The technical message. It is there only after `enableDevMode()`. */
  detail?: string;
  /**
   * - `hidden`: the user does not see the form.
   * - `inert`: the user sees the form and cannot use it.
   */
  page: 'hidden' | 'inert';
};

/** What the default error view of one widget shows. */
export type WidgetErrorContent = {
  /** The text for the user. */
  text: string;
  /** The type, the uid and the technical message. It is there only after `enableDevMode()`. */
  detail?: string;
};

// The smaller codes belong to the library, so the message of such a health is for a developer.
const FIRST_HOST_CODE = 1000;

/**
 * Tells what the component shows for the health of a page or dialog. With an error view of the
 * host, only `page` counts.
 *
 * @param health - The health of the page or dialog.
 * @param texts - The fixed texts of the component.
 * @returns `undefined` when the page works.
 */
export function pageErrorContent(health: AppHealth, texts: AppTexts): PageErrorContent | undefined {
  if (health.status !== 'errored') {
    return undefined;
  }
  const { code, message = '' } = health;
  if (code !== undefined && code < FIRST_HOST_CODE) {
    return {
      text: code === tooManyRowsHealthCode ? texts.tooManyRows : texts.pageError,
      ...detailInDevMode(message),
      page: 'hidden',
    };
  }
  return { text: message.trim() === '' ? texts.pageError : message, page: 'inert' };
}

/**
 * Tells what the component shows in the place of a widget that has an error.
 *
 * @param error - The error of the widget, as the form component gives it.
 * @param widget - The widget.
 * @param texts - The fixed texts of the component.
 * @returns The text for the user, and in the dev mode also the one for the developer.
 */
export function widgetErrorContent(
  error: Error,
  widget: FormWidget<string>,
  texts: AppTexts,
): WidgetErrorContent {
  return {
    text: texts.widgetError,
    ...detailInDevMode(`${widget.type}[${widget.uid}]: ${error.message}`),
  };
}

function detailInDevMode(detail: string): { detail?: string } {
  return isDevMode() && detail !== '' ? { detail } : {};
}
