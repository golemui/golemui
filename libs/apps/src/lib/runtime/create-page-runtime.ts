import { describeValue, isPlainObject, quoteText } from '../decode/describe-value.js';
import type { AppDocument } from '../format/app-document.js';
import type { AppWidget } from '../format/app-widget.js';
import type { JsonObject, JsonValue } from '../format/json-value.js';
import { nameWidgets } from '../operations/name-widgets.js';
import type { AppPageBody } from '../validate/page-body.js';
import { pageBodyValidatorOf } from '../validate/validate-page-body.js';
import { AppDocumentError } from './app-document-error.js';
import type { AppRuntimeIssue } from './app-runtime-issue.js';
import type { PageRuntimeOptions } from './app-runtime-options.js';
import type { PageRuntime } from './app-runtime.js';
import type { AppHealth } from './app-runtime-view.js';
import { type CheckedPageOptions, checkedPageOptions } from './checked-runtime-options.js';
import { compileSurface } from './compile/compile-surface.js';
import { missingValidatorMessage, pointerOfFirstValidator } from './compile/find-validator.js';
import { createPropChange } from './images/change-props.js';
import { type JsonCopy, jsonCopyOf } from './json-copy.js';
import { hostEventOf } from './state/host-event.js';
import { createRuntimeBase } from './state/runtime-base.js';
import { createFormCalls, createSurfaceViews } from './state/runtime-view.js';
import { createSurface } from './surface/create-surface.js';
import type { OpenForm } from './surface/surface.js';

const SMALLEST_HOST_CODE = 1000;
const NO_MESSAGES: readonly never[] = [];

/** One page body and one app share the code for names, which reads a document. */
function withNames(body: readonly AppWidget[]): readonly AppWidget[] {
  const document = { pages: { page: { body } } } as unknown as AppDocument;
  return nameWidgets(document).pages['page'].body;
}

function checkedPageBody(
  body: unknown,
  { states, validation }: CheckedPageOptions,
): { pageBody: AppPageBody; warnings: readonly AppRuntimeIssue[] } {
  // An older browser can refuse a regular expression. One input with an error is a smaller fault
  // than a page that does not start.
  const checkPageBody = pageBodyValidatorOf(validation, 'createPageRuntime', 'warning');
  const result = checkPageBody({ body, ...(states === undefined ? {} : { states }) });
  if (!result.ok) {
    throw new AppDocumentError('The page body', result.issues);
  }
  return { pageBody: result.value, warnings: result.issues };
}

function checkValidator({ body }: AppPageBody, { validator }: CheckedPageOptions): void {
  const pointer = validator === undefined ? pointerOfFirstValidator(body, '/body') : undefined;
  if (pointer !== undefined) {
    throw new TypeError(missingValidatorMessage('The page body', pointer));
  }
}

function throwNoJson(copy: Extract<JsonCopy, { ok: false }>, what: string): never {
  const lines = copy.faults.map(
    ({ path, found }) => `- ${path === '' ? 'The value' : path}: ${found}`,
  );
  throw new TypeError(`${what} must be JSON, and these values are not:\n${lines.join('\n')}`);
}

function firstDataOf({ data }: CheckedPageOptions): JsonObject {
  if (data === undefined) {
    return {};
  }
  if (!isPlainObject(data)) {
    throw new TypeError(`"data" must be an object, and it is ${describeValue(data)}.`);
  }
  const copy = jsonCopyOf(data, 'leaveOut');
  return copy.ok ? (copy.value as JsonObject) : throwNoJson(copy, '"data"');
}

/** The messages of a rejection by the path of their input, and the paths with another value. */
type RejectedFields = {
  readonly messages: { readonly [path: string]: readonly string[] };
  readonly wrongPaths: readonly string[];
};

function isText(value: unknown): value is string {
  return typeof value === 'string' && value.trim() !== '';
}

/** Reads `fields` of a rejection. A server can give one text or a list of texts for an input. */
function fieldsOf(reason: unknown): RejectedFields {
  const fields: unknown =
    typeof reason === 'object' && reason !== null && 'fields' in reason ? reason.fields : undefined;
  const messages: { [path: string]: readonly string[] } = {};
  const wrongPaths: string[] = [];
  for (const [path, written] of isPlainObject(fields) ? Object.entries(fields) : []) {
    if (written === undefined || written === null) {
      // Many hosts write each key, with no value for an input that has no message.
      continue;
    }
    const texts = [written].flat();
    if (texts.length > 0 && texts.every(isText)) {
      messages[path] = texts;
    } else {
      wrongPaths.push(path);
    }
  }
  return { messages, wrongPaths };
}

function checkedHostError(error: { message: string; code?: number } | null): AppHealth | null {
  if (error === null) {
    return null;
  }
  const { message, code } = Object(error) as { message?: unknown; code?: unknown };
  if (typeof message !== 'string') {
    throw new TypeError(
      `setError needs null or an object with a text "message", and it got ${describeValue(error)}.`,
    );
  }
  if (code === undefined) {
    return { status: 'errored', message };
  }
  if (!Number.isSafeInteger(code) || (code as number) < SMALLEST_HOST_CODE) {
    throw new TypeError(
      `"code" of setError must be a whole number from ${SMALLEST_HOST_CODE}, because the smaller ` +
        `codes belong to the package, and it is ${describeValue(code)}.`,
    );
  }
  return { status: 'errored', message, code: code as number };
}

function checkedValues(values: unknown): { [name: string]: unknown } {
  if (!isPlainObject(values)) {
    throw new TypeError(`setValues needs an object, and it got ${describeValue(values)}.`);
  }
  return { ...values };
}

/**
 * Starts one page body as a form, with no app around it. It has no address, no title, no handler
 * and no source: the host gets each event and the submit. The same page body works in an app.
 *
 * A component creates the runtime again when the body changes. It calls `start()` when it is on the
 * screen and `stop()` when it leaves.
 *
 * @param body - The widgets of the page. Nobody needs to check them before. The runtime works with
 * a copy.
 * @param options - The catalog of the widget set, a `name` and what the host does with the form.
 * @returns The runtime. The form exists at once, so `getData()` works before `start()`.
 * @throws AppDocumentError with every issue, for a page body with a fault.
 * @throws TypeError for a wrong option, for `data` that is no JSON, and for a page body that has a
 * validation rule when the option `validator` is missing.
 * @example
 * const runtime = createPageRuntime(
 *   [
 *     { kind: 'input', type: 'textinput', path: 'email', label: 'Email' },
 *     { kind: 'action', type: 'button', label: 'Send', actionType: 'submit' },
 *   ],
 *   { catalog: guiCatalog, name: 'signup', onSubmit: (data) => save(data) },
 * );
 * runtime.start();
 */
export function createPageRuntime(body: unknown, options: PageRuntimeOptions): PageRuntime {
  const checked = checkedPageOptions(options);
  const { pageBody, warnings } = checkedPageBody(body, checked);
  checkValidator(pageBody, checked);
  const data = firstDataOf(checked);
  const compiled = compileSurface(
    { states: pageBody.states, body: withNames(pageBody.body) },
    checked.catalog,
    false,
  );
  let openForms: readonly OpenForm[] = [];
  let isSubmitting = false;

  const forms = () => openForms;
  const surfaces = createSurfaceViews(forms, () => ({ title: undefined, focusHeading: false }));
  const base = createRuntimeBase({ options: checked, warnings, forms, snapshot: surfaces });

  function submit(form: OpenForm): void {
    if (isSubmitting || !form.validate() || checked.onSubmit === undefined || !base.canCallHost()) {
      return;
    }
    const sent = form.data();
    isSubmitting = true;
    const endWork = base.busy();
    const finish = (reason?: { readonly cause: unknown }) => {
      try {
        base.run(() => {
          isSubmitting = false;
          if (reason !== undefined) {
            showRejection(form, reason.cause, sent);
          }
        });
      } finally {
        endWork();
      }
    };
    // The host gets its own copy, because the messages of a rejection compare with the sent data.
    new Promise((resolve) => resolve(checked.onSubmit?.(form.data()))).then(
      () => finish(),
      (cause: unknown) => finish({ cause }),
    );
  }

  function showRejection(form: OpenForm, cause: unknown, sent: JsonObject): void {
    try {
      const { messages, wrongPaths } = fieldsOf(cause);
      if (Object.keys(messages).length > 0) {
        form.setErrors(messages, sent);
        wrongPaths.forEach(reportNoText);
        return;
      }
    } catch (fault) {
      // `fields` can be a getter of the host that throws.
      console.error(fault);
    }
    // The issue has no text of the cause, because the text can have a value of the user.
    console.error(cause);
    base.report({
      code: 'REQUEST_FAILED',
      severity: 'error',
      message:
        'The function "onSubmit" threw or rejected with no message for an input. The form keeps ' +
        'its values. The cause is in the console. Show the fault to the user, for example with ' +
        'setError.',
    });
  }

  function reportNoText(path: string): void {
    base.report({
      code: 'REQUEST_FAILED',
      severity: 'warning',
      message:
        `The function "onSubmit" rejected with a value for the input ${quoteText(path)} that is no ` +
        'text and no list of texts, so the input shows no message.',
    });
  }

  base.run(() => {
    openForms = [
      createSurface({
        key: checked.name,
        id: checked.name,
        kind: 'page',
        formName: checked.name,
        place: {},
        compiled,
        options: checked,
        scopeRoots: [],
        values: { ...checked.values },
        data,
        changeProp: createPropChange(checked.catalog, checked.validation.imageOrigins),
        report: base.report,
        onChange: base.changed,
        busy: base.busy,
      }),
    ];
  });
  const [form] = openForms;

  return {
    ...base.life,
    view: {
      subscribe: base.subscribe,
      surfaces,
      localization: checked.localization,
      documentTitle: () => undefined,
      messages: () => NO_MESSAGES,
      messagesTaken: () => undefined,
      leaveQuestion: () => null,
      answerLeave: () => undefined,
      closeDialog: () => undefined,
      ...createFormCalls(forms, base.run, {
        onEvent(eventForm, { name, formEvent }) {
          const hostEvent = hostEventOf(name, eventForm, formEvent, {});
          base.tellEvent(() => checked.callbacks.onEvent?.(hostEvent));
        },
        onSubmit: submit,
      }),
      openAddress: () => false,
    },
    getData: () => form.data(),
    updateData(values: { readonly [path: string]: JsonValue }) {
      if (base.disposed.aborted) {
        return;
      }
      if (!isPlainObject(values)) {
        throw new TypeError(`updateData needs an object, and it got ${describeValue(values)}.`);
      }
      const copy = jsonCopyOf(values, 'refuse');
      const newValues = copy.ok
        ? (copy.value as JsonObject)
        : throwNoJson(copy, 'The values of updateData');
      base.run(() => form.setData(newValues));
    },
    setValues(values) {
      if (!base.disposed.aborted) {
        const newValues = checkedValues(values);
        base.run(() => form.setValues(newValues));
      }
    },
    setError(error) {
      if (!base.disposed.aborted) {
        const health = checkedHostError(error);
        base.run(() => form.setHostError(health));
      }
    },
  };
}
