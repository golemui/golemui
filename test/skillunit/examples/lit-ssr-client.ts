/* eslint-disable @typescript-eslint/no-non-null-assertion -- the page has the form element */
// #region example
import { preloadFormWidgets } from '@golemui/core';
import { widgetLoaders, type FormElement } from '@golemui/gui-lit';
import { initValidators } from '@golemui/gui-validators';
import { resumeServerRenderedForm, type FormElement as CoreFormElement } from '@golemui/lit';
import { config } from './form';

await preloadFormWidgets({ widgetLoaders }); // same preload, or the first render resolves no widgets
const form = document.querySelector<FormElement>('gui-form')!;
form.addEventListener('formSubmit', (e) => console.log((e as CustomEvent).detail.data)); // BEFORE the resume
resumeServerRenderedForm(form as unknown as CoreFormElement, {
  config: config as never, // typed for the core element; <gui-form> follows the same contract
  validators: initValidators(), // <gui-form> builds its own; the value is ignored
});
// #endregion
