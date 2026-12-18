import { type GuiFormInitConfig } from '@golemui/gui-shared';

declare const form: GuiFormInitConfig['formDef'];

// #region example
import '@golemui/gui-components/index.css';
import '@golemui/gui-shared/forms.css';
import { GuiForm } from '@golemui/gui-react';
import type { FormSubmitEvent } from '@golemui/core';

<GuiForm config={{ formDef: form }} formSubmit={(e: FormSubmitEvent) => console.log(e.data)} />;
// #endregion
