import { createContext } from '@lit/context';
import type { WidgetErrorFallback } from '../components/widget/widget-error-fallback.js';

/**
 * The `widgetErrorFallback` of the form. The form element provides it, and each `gui-widget`
 * follows its changes. `undefined` when the form uses the default fallback.
 */
export const widgetErrorFallbackContext = createContext<WidgetErrorFallback | undefined>(
  'guiWidgetErrorFallback',
);
