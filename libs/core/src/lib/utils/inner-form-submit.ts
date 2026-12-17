// The inner forms that have a warning already. A weak set, so a removed form is not kept.
const warnedInnerForms = new WeakSet<object>();

/**
 * Writes a warning for the submit of a `<form>` inside the `<form>` of a form component. HTML does
 * not allow a form inside a form. A widget of another library can render one, for example a search
 * box. The form component ignores that submit: it does not prevent its default action, and it does
 * not validate or submit its own form. The browser stops the event at the outer form, so the form
 * component sees it only with a listener of the capture phase.
 *
 * It writes one warning for each inner form.
 *
 * @param formName - The `id` of the `<form>` of the form component.
 * @param innerForm - The target of the `submit` event, the inner form.
 *
 * @example
 * form.addEventListener(
 *   'submit',
 *   (event) => {
 *     if (event.target !== form) warnOfInnerFormSubmit(form.id, event.target);
 *   },
 *   { capture: true },
 * );
 */
export function warnOfInnerFormSubmit(formName: string, innerForm: EventTarget | null): void {
  if (innerForm === null || warnedInnerForms.has(innerForm)) {
    return;
  }
  warnedInnerForms.add(innerForm);
  console.warn(
    `[GolemUI] A <form> inside the <form> of the form "${formName}" was submitted. HTML does not ` +
      'allow a form inside a form, so the form ignores this submit: it does not validate or ' +
      'submit its own data.',
    innerForm,
  );
}
