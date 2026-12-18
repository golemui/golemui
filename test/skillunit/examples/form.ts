// The form module that the server and the client of the Lit SSR examples import.
import { type GuiFormInitConfig } from '@golemui/gui-shared';

export const config: GuiFormInitConfig = {
  formName: 'signup',
  formDef: { form: [{ kind: 'input', type: 'textinput', path: 'email', label: 'Email' }] },
};
