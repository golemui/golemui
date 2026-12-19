// Browser surface of the form-definition validator: `@golemui/gui-mcp/json/lazy`.
//
// Same results as `validateFormDefinition` from `@golemui/gui-mcp/json`, but each generated
// validator is its own module, loaded the first time a form needs it. A form with five widget
// types loads the validators of those five. Nothing here imports Node built-ins, the TypeScript
// compiler or the MCP SDK.

import { collectUidIssues } from './json/repeated-uids.js';
import type { FormattedError } from './json/errors.js';
import {
  collectValidatorNeeds,
  loadValidators,
  preloadValidators,
} from './json/schemas/lazy-validators.js';
import { runValidation, type ValidateInput, type ValidateResult } from './json/validate-core.js';

export type { ValidateInput, ValidateResult } from './json/validate-core.js';
export type { FormattedError } from './json/errors.js';
export type { ExpressionFinding } from './shared/lint/reactive-expressions.js';
export type { InterpolationFinding } from './json/string-interpolation.js';

/**
 * Validates a GolemUI form definition, loading first the validators of the widget types,
 * validator types and custom widget kinds it contains.
 * @returns The same result as the synchronous `validateFormDefinition`.
 */
export async function validateFormDefinitionAsync(input: ValidateInput): Promise<ValidateResult> {
  const [validators, uidErrors] = await Promise.all([
    loadValidators(collectValidatorNeeds(input.formDefinition)),
    lazyUidErrors(input.formDefinition),
  ]);
  return runValidation(input, validators, uidErrors);
}

/** A form with valid uids has no uid diagnostics to load or format. */
async function lazyUidErrors(formDefinition: unknown): Promise<FormattedError[]> {
  const issues = collectUidIssues(formDefinition);
  if (issues.length === 0) {
    return [];
  }
  const { formatUidErrors } = await import('./json/format-uid-errors.js');
  return formatUidErrors(issues);
}

/**
 * Starts loading the validators a form will most likely need, without validating: the root of
 * the form, every validator type and, when given, the validators of some widget types. Call it
 * when a form starts being written, so validating it later does not wait for the network.
 * @param widgetTypes - Widget `type` values to load as well. Unknown types are ignored.
 */
export function preload(widgetTypes?: readonly string[]): Promise<void> {
  return preloadValidators(widgetTypes);
}
