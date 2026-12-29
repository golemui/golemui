import type { DecodeContext } from '../decode/decoders.js';
import type { PlainObject } from '../decode/describe-value.js';
import type { ListsOfSchema } from './check-args.js';
import type { DeclaredFunctions } from './checked-options.js';
import type { DocumentRules } from './document-rules.js';
import type { Surface } from './validation.js';

/** The kinds of places that hold an expression. Each kind reads its own names. */
export type ScopeKind =
  | 'pageBody'
  | 'page'
  | 'dialog'
  | 'pageTitle'
  | 'dialogTitle'
  | 'pageData'
  | 'source'
  | 'handler';

/** The step of a handler that holds an expression. */
export type StepOfExpression = {
  handlerId: string;
  /** `true` for a step with `when`, and for each step of the list `onError` of such a step. */
  hasCondition: boolean;
  /** `true` for a step of a list `onError`, at each depth. Only such a step reads `$error`. */
  isInOnError: boolean;
  /** `false` when pages run the handler and no dialog does. Then `$dialog` is always undefined. */
  canReadDialog: boolean;
  /**
   * The ids of the steps that run before the step: the steps that stand before it, without the
   * steps of a list `onError` that has ended. Each id has the id of the request of its step. It is
   * `undefined` for a step with another effect, and for an id that two of these steps have. The map
   * is for the time of the check of the step.
   */
  requestsOfStepsBefore: ReadonlyMap<string, string | undefined>;
};

/** What the expressions of one place read, and what the rules of their reads need. */
export type ExpressionScope = {
  kind: ScopeKind;
  /** It holds the list of the issues. */
  context: DecodeContext;
  /**
   * The names that the place reads, each with its `$`. `undefined` for one page body when the
   * host gave no list of its scope roots. Then a name that starts with `$` gets no check, except
   * `$item` and `$index` outside a row template.
   */
  roots: ReadonlySet<string> | undefined;
  /**
   * The names with no `$` that a form adds to its own scope roots. A param of a translation that
   * starts with one of them is an expression.
   */
  addedRoots: readonly string[];
  /** `undefined` when the host gave no list of its functions. */
  functions: DeclaredFunctions | undefined;
  /** The lists of each schema of an arg that the call has used. */
  listsOfSchemas: Map<PlainObject, ListsOfSchema>;
  /** The state of the call for a document. `undefined` for one page body. */
  document: DocumentRules | undefined;
  /** The page or dialog of a body, of states, of a title or of the first values. */
  surface: Surface | undefined;
  /** The step of a handler. */
  step: StepOfExpression | undefined;
};

/** The names that every form gives to its expressions. A row gives `$item` and `$index`. */
export const FORM_ROOTS: readonly string[] = [
  '$form',
  '$errors',
  '$formIsInvalid',
  '$fn',
  '$log',
  '$item',
  '$index',
];
/** The names that only a widget in the row template of a repeater reads. */
export const ROW_ROOTS: ReadonlySet<string> = new Set(['$item', '$index']);
/** The names with no `$` that the form of a page or dialog of a document adds to its roots. */
const ROOTS_OF_APP = ['sources', 'route', 'app', 'dialog', 'handlers'];

const DIALOG_ROOTS: ReadonlySet<string> = new Set([
  ...FORM_ROOTS,
  ...ROOTS_OF_APP.map((name) => `$${name}`),
]);
/** Only a step `openDialog` gives `$dialog`, so it is always undefined in a page. */
const PAGE_ROOTS: ReadonlySet<string> = new Set(
  [...DIALOG_ROOTS].filter((name) => name !== '$dialog'),
);
const PAGE_TITLE_ROOTS: ReadonlySet<string> = new Set([
  '$sources',
  '$route',
  '$app',
  '$handlers',
  '$fn',
]);
const DIALOG_TITLE_ROOTS: ReadonlySet<string> = new Set([...PAGE_TITLE_ROOTS, '$dialog']);
/** The names that need no answer of a source. */
const SOURCE_ROOTS: ReadonlySet<string> = new Set(['$route', '$app', '$fn']);
const HANDLER_ROOTS: ReadonlySet<string> = new Set([
  '$sources',
  '$route',
  '$app',
  '$dialog',
  '$handlers',
  '$event',
  '$results',
  '$error',
  '$fn',
  '$log',
]);

/**
 * Builds the scope of the expressions of one page body.
 *
 * @param context - It holds the list of the issues.
 * @param functions - The functions of the host, or `undefined`.
 * @param scopeRoots - The names with no `$` that the host adds to the roots of a form, or
 * `undefined` when the host gave no list.
 * @returns The scope.
 * @example
 * const scope = pageBodyScope(context, undefined, ['meta']);
 * // The roots of the scope are the roots of a form and `$meta`.
 */
export function pageBodyScope(
  context: DecodeContext,
  functions: DeclaredFunctions | undefined,
  scopeRoots: readonly string[] | undefined,
): ExpressionScope {
  const addedRoots = scopeRoots ?? [];
  const roots =
    scopeRoots === undefined
      ? undefined
      : new Set([...FORM_ROOTS, ...addedRoots.map((name) => `$${name}`)]);
  return {
    kind: 'pageBody',
    context,
    roots,
    addedRoots,
    functions,
    listsOfSchemas: new Map(),
    document: undefined,
    surface: undefined,
    step: undefined,
  };
}

function documentScope(
  kind: Exclude<ScopeKind, 'pageBody'>,
  roots: ReadonlySet<string>,
  rules: DocumentRules,
): ExpressionScope {
  return {
    kind,
    context: rules.context,
    roots,
    addedRoots: ROOTS_OF_APP,
    functions: rules.functions,
    listsOfSchemas: rules.listsOfSchemas,
    document: rules,
    surface: undefined,
    step: undefined,
  };
}

/**
 * Builds the scope of the expressions of the body and of the states of a page or dialog.
 *
 * @param surface - The page or dialog.
 * @param rules - The state of the call.
 * @returns The scope. Only a dialog reads `$dialog`.
 */
export function surfaceScope(surface: Surface, rules: DocumentRules): ExpressionScope {
  const scope =
    surface.kind === 'dialog'
      ? documentScope('dialog', DIALOG_ROOTS, rules)
      : documentScope('page', PAGE_ROOTS, rules);
  return { ...scope, surface };
}

/**
 * Builds the scope of the expressions of the `title` of a page or dialog.
 *
 * @param surface - The page or dialog.
 * @param rules - The state of the call.
 * @returns The scope. Only the title of a dialog reads `$dialog`.
 */
export function titleScope(surface: Surface, rules: DocumentRules): ExpressionScope {
  const scope =
    surface.kind === 'dialog'
      ? documentScope('dialogTitle', DIALOG_TITLE_ROOTS, rules)
      : documentScope('pageTitle', PAGE_TITLE_ROOTS, rules);
  return { ...scope, surface };
}

/**
 * Builds the scope of the expressions of the `data` of a page.
 *
 * @param surface - The page.
 * @param rules - The state of the call.
 * @returns The scope. An expression reads `$route`, `$app` and `$fn`. It does not read `$sources`,
 * because the page does not wait for a source when it opens.
 */
export function pageDataScope(surface: Surface, rules: DocumentRules): ExpressionScope {
  return { ...documentScope('pageData', SOURCE_ROOTS, rules), surface };
}

/**
 * Builds the scope of the expressions of the args of a source.
 *
 * @param rules - The state of the call.
 * @returns The scope.
 */
export function sourceScope(rules: DocumentRules): ExpressionScope {
  return documentScope('source', SOURCE_ROOTS, rules);
}

/**
 * Builds the scope of the expressions of one step of a handler.
 *
 * @param step - The step.
 * @param rules - The state of the call.
 * @returns The scope.
 */
export function stepScope(step: StepOfExpression, rules: DocumentRules): ExpressionScope {
  return { ...documentScope('handler', HANDLER_ROOTS, rules), step };
}
