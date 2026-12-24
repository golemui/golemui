import { safeDefine } from '@golemui/lit-utils';
import { FormElement } from '../form/form.element.js';

/**
 * The form of a page or dialog of an app. It has a tag of its own, so the CSS and the scripts of a
 * host for `gui-form` and `gui-core-form` do not reach it.
 */
export class AppFormElement extends FormElement {}

safeDefine('gui-app-form', AppFormElement);
