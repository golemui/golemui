import { describeValue, isPlainObject } from '../../decode/describe-value.js';
import { childPointer } from '../../decode/json-pointer.js';
import type { AppDialog, AppDocument, AppPage } from '../../format/app-document.js';
import type { JsonObject } from '../../format/json-value.js';
import type { AppRuntimeIssueCode } from '../app-runtime-issue.js';
import type { CheckedAppOptions } from '../checked-runtime-options.js';
import { type CompiledSurface, compileSurface } from '../compile/compile-surface.js';
import type { AppState, OpenSurface, RuntimeCore, StepFailure } from '../runtime-core.js';
import { WHERE_CAUSE_IS, writeCause } from '../secrets/cause-of-expression.js';
import { createSurface, type SurfaceSetup } from '../surface/create-surface.js';
import { type IssuePlace, pointerOfPlace, wordsForPlace } from '../surface/surface-errors.js';
import type { OpenForm } from '../surface/surface.js';
import {
  DIALOG_NAMES,
  idOfReference,
  PAGE_NAMES,
  readsOf,
  type SurfaceReads,
  type SurfaceValues,
  valuesOf,
} from './app-scope.js';

/** What the forms of an app need from the runtime. */
export type AppFormsSetup = Pick<RuntimeCore, 'busy' | 'evaluate' | 'getState' | 'report'> & {
  readonly options: CheckedAppOptions;
  /** Writes the address of a link and checks the one of an image. */
  readonly changeProp: SurfaceSetup['changeProp'];
  /** Tells the runtime that something in a form changed. */
  onChange(): void;
};

/** The form of the page and the one of the open dialog. */
export type AppForms = {
  /** The page, and the dialog when one is open. */
  all(): readonly OpenForm[];
  /** The page or dialog of the document that a form shows. */
  placeOf(form: OpenForm): IssuePlace;
  titleOf(form: OpenForm): string | undefined;
  /** `true` for a page that a navigation opened. */
  isAfterNavigation(form: OpenForm): boolean;
  /** Opens and closes the forms for the state, and gives them their data and their values. */
  follow(): void;
};

/** One open form with what the runtime remembers for it. */
type AppForm = {
  readonly form: OpenForm;
  readonly place: IssuePlace;
  part: AppPage | AppDialog;
  reads: SurfaceReads;
  /** The document that the form and its links were computed with. */
  document: AppDocument;
  readonly isAfterNavigation: boolean;
  values: SurfaceValues;
  title: string | undefined;
  /** The values and the language that the title was computed with. */
  titleValues: SurfaceValues | undefined;
  titleLanguage: number | undefined;
  hasTitleFault: boolean;
  /** The data of the source of the draft that the form has. */
  draftData: unknown;
  /** `true` when the form refused this data, because it makes too many widgets. */
  isDraftRefused: boolean;
};

/**
 * Creates the forms of a running app. The state says which page and which dialog are open, and
 * this code follows it.
 *
 * @param setup - What the forms need from the runtime.
 * @returns No form is open before the first call of `follow()`.
 */
export function createAppForms(setup: AppFormsSetup): AppForms {
  const { options, getState, evaluate, changeProp, report, busy, onChange } = setup;
  // An unchanged page of a new document is the same object, so it is not compiled again.
  const compiledParts = new WeakMap<object, CompiledSurface>();
  let page: AppForm | undefined;
  let dialog: AppForm | undefined;

  const all = () => [page, dialog].filter((entry) => entry !== undefined);

  function compiledOf(part: AppPage | AppDialog): CompiledSurface {
    const known = compiledParts.get(part);
    if (known !== undefined) {
      return known;
    }
    const compiled = compileSurface(part, options.catalog, draftSourceOf(part) !== undefined);
    compiledParts.set(part, compiled);
    return compiled;
  }

  function open(
    kind: 'page' | 'dialog',
    { key, id }: OpenSurface,
    state: AppState,
    data: JsonObject,
  ): AppForm {
    const isPage = kind === 'page';
    const part = partOf(state, kind, id);
    const place: IssuePlace = isPage ? { page: `pages.${id}` } : { dialog: `dialogs.${id}` };
    const compiled = compiledOf(part);
    const reads = readsOf(part, compiled, state.document);
    const values = valuesOf(state, reads, { key, id }, undefined);
    const form = createSurface({
      key,
      id,
      kind,
      // The validator refuses a dialog with the id of a page, so the two DOM ids are different.
      formName: options.name === '' ? id : `${options.name}-${id}`,
      place,
      compiled,
      options,
      scopeRoots: isPage ? PAGE_NAMES : DIALOG_NAMES,
      values,
      // The form of a draft waits for the data of its source.
      ...(compiled.hasLock ? {} : { data }),
      typedText: isPage ? state.page.typedText : undefined,
      changeProp,
      report,
      onChange,
      busy,
    });
    return {
      form,
      place,
      part,
      reads,
      document: state.document,
      isAfterNavigation: isPage && page !== undefined,
      values,
      title: undefined,
      titleValues: undefined,
      titleLanguage: undefined,
      hasTitleFault: false,
      draftData: undefined,
      isDraftRefused: false,
    };
  }

  /** Shows the page or the dialog of a changed document in the form that is open. */
  function followDocument(entry: AppForm, state: AppState): void {
    const { form, document: knownDocument } = entry;
    const { document } = state;
    if (document === knownDocument) {
      return;
    }
    const { key, id, kind } = form;
    const part = partOf(state, kind, id);
    const compiled = compiledOf(part);
    entry.reads = readsOf(part, compiled, document);
    // A new object also for the same values, so that each link computes its address again.
    const known = document.pages === knownDocument.pages ? entry.values : undefined;
    entry.values = valuesOf(state, entry.reads, { key, id }, known);
    if (part !== entry.part) {
      const isOpenedAgain = form.replaceDefinition(compiled, entry.values);
      entry.part = part;
      entry.title = undefined;
      entry.titleValues = undefined;
      entry.hasTitleFault = false;
      if (isOpenedAgain) {
        entry.draftData = undefined;
      }
    }
    // At the end, so that the next work does this again after an error.
    entry.document = document;
  }

  /**
   * @param isNewDefinition - `true` when the definition of this form changed. A record with too
   * many rows can fit now.
   */
  function followDraft(entry: AppForm, state: AppState, isNewDefinition: boolean): void {
    const sourceId = draftSourceOf(entry.part);
    const data = sourceId === undefined ? undefined : state.sources[sourceId]?.data;
    if (data === entry.draftData && !(isNewDefinition && entry.isDraftRefused)) {
      return;
    }
    entry.isDraftRefused = false;
    if (data === undefined) {
      // The source loads another record now, and the text of the user belongs to the old one.
      entry.form.clear();
    }
    if (isPlainObject(data)) {
      entry.isDraftRefused = !entry.form.fill(data as JsonObject);
    }
    // After the fill, so that the next work does it again after an error.
    entry.draftData = data;
    if (data === undefined || isPlainObject(data)) {
      return;
    }
    report({
      code: 'INVALID_REQUEST_RESULT',
      severity: 'error',
      message:
        `The draft${wordsForPlace(entry.place)} needs an object, and the source ` +
        `"${sourceId}" gave ${kindOfValue(data)}.`,
      path: childPointer(childPointer(pointerOfPlace(entry.place), 'draft'), 'from'),
      ...entry.place,
    });
  }

  function followTitle(entry: AppForm): void {
    const { part, values, place, form } = entry;
    const { setLanguageCount } = form.store.getState();
    const isSame = entry.titleValues === values && entry.titleLanguage === setLanguageCount;
    if (part.title === undefined || isSame) {
      return;
    }
    entry.titleValues = values;
    // A function of the host can give a text in the language of now.
    entry.titleLanguage = setLanguageCount;
    const scope = Object.fromEntries(
      Object.entries(values).map(([name, value]) => [`$${name}`, value]),
    );
    try {
      const title = evaluate(part.title, scope);
      entry.title = String(title ?? '');
      entry.hasTitleFault = false;
    } catch (failure) {
      if (!entry.hasTitleFault) {
        report({
          code: codeOfTitleFault(failure, options),
          severity: 'error',
          message: `The title${wordsForPlace(place)} cannot be computed. ${WHERE_CAUSE_IS}`,
          path: childPointer(pointerOfPlace(place), 'title'),
          ...place,
        });
      }
      entry.hasTitleFault = true;
    }
  }

  return {
    all: () => all().map(({ form }) => form),
    placeOf: (form) => all().find((entry) => entry.form === form)?.place ?? {},
    titleOf: (form) => all().find((entry) => entry.form === form)?.title,
    isAfterNavigation: (form) =>
      all().find((entry) => entry.form === form)?.isAfterNavigation === true,
    follow() {
      const state = getState();
      if (page?.form.key !== state.page.key) {
        const next = open('page', state.page, state, {});
        page?.form.close();
        page = next;
      }
      if (dialog?.form.key !== state.dialog?.key) {
        dialog?.form.close();
        dialog =
          state.dialog === null
            ? undefined
            : open('dialog', state.dialog, state, state.dialog.data ?? {});
      }
      for (const entry of all()) {
        const isNewDefinition = partOf(state, entry.form.kind, entry.form.id) !== entry.part;
        followDocument(entry, state);
        followDraft(entry, state, isNewDefinition);
        const { key, id } = entry.form;
        entry.values = valuesOf(state, entry.reads, { key, id }, entry.values);
        entry.form.setValues(entry.values);
        followTitle(entry);
      }
    },
  };
}

/** The cause can also be no `StepFailure`: the text of a value whose own `toString` throws. */
function codeOfTitleFault(failure: unknown, options: CheckedAppOptions): AppRuntimeIssueCode {
  const { kind, code } = Object(failure) as Partial<StepFailure>;
  if (kind !== 'stepFailure') {
    writeCause(failure, options);
  }
  return kind !== 'stepFailure' || code === undefined || code === 'STEP_FAILED'
    ? 'WIDGET_ERROR'
    : code;
}

function partOf(
  { document: { pages, dialogs = {} } }: AppState,
  kind: 'page' | 'dialog',
  id: string,
): AppPage | AppDialog {
  return kind === 'page' ? pages[id] : dialogs[id];
}

function draftSourceOf(part: AppPage | AppDialog): string | undefined {
  const draft = 'draft' in part ? part.draft : undefined;
  return draft === undefined ? undefined : idOfReference(draft.from);
}

/** Names the kind only, because the answer of a server cannot stand in an issue. */
function kindOfValue(value: unknown): string {
  return Array.isArray(value)
    ? describeValue(value)
    : value === null
      ? 'null'
      : `a ${typeof value}`;
}
