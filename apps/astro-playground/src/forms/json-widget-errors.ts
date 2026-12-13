import { widgetErrorsDemo } from '@golemui/apps-shared';
import type { GuiFormInitConfig } from '@golemui/gui-shared';

// Shared by the server render (page frontmatter) and the client resume (page script).
export const config: GuiFormInitConfig = {
  // Stable id: the server and the client must agree on the form id.
  formName: 'astro-json-widget-errors',
  formDef: widgetErrorsDemo.form,
  data: widgetErrorsDemo.data,
};
