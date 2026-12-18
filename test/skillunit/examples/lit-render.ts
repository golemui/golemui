/* eslint-disable @typescript-eslint/no-unused-expressions -- the example is the template expression */
import '@golemui/gui-lit';
import { type GuiFormInitConfig } from '@golemui/gui-shared';
import { html } from 'lit';

declare const form: GuiFormInitConfig['formDef'];

// #region example
html`<gui-form
  .config=${{ formDef: form }}
  @formSubmit=${(e: CustomEvent) => e.detail.data}
></gui-form>`;
// #endregion
