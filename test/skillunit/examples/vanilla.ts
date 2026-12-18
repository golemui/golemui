import { type GuiFormInitConfig } from '@golemui/gui-shared';

declare const form: GuiFormInitConfig['formDef'];

// #region example
import '@golemui/gui-lit';
import type { FormElement } from '@golemui/gui-lit';

const el = document.querySelector<FormElement>('gui-form');
if (el) {
  el.config = { formDef: form };
  el.addEventListener('formSubmit', (e) => console.log((e as CustomEvent).detail.data));
}
// #endregion
