import { type FormComponentHandle } from '@golemui/react';

declare const form: FormComponentHandle;

// #region example
form.setHealth({ status: 'errored', code: 10_001, message: 'The server cannot be reached' });
form.setHealth({ status: 'ok' }); // later, when the server is back
// #endregion
