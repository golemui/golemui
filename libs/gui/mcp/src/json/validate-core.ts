import { collectFormErrors, type FormattedError } from './errors.js';
import type { ValidatorLookup } from './schemas/validator-lookup.js';
import {
  lintReactiveExpressions,
  type ExpressionFinding,
} from '../shared/lint/reactive-expressions.js';
import { lintBooleanValidators } from '../shared/lint/boolean-validator.js';
import { lintCardRegions } from '../shared/lint/card-regions.js';
import { lintChartKeys, lintPieSeries } from '../shared/lint/chart-keys.js';
import { lintStringInterpolations, type InterpolationFinding } from './string-interpolation.js';

export type ValidateInput = {
  formDefinition: unknown;
};

export type ValidateResult = {
  valid: boolean;
  errors: FormattedError[];
  warnings: FormattedError[];
  expressionWarnings: ExpressionFinding[];
  interpolationWarnings: InterpolationFinding[];
};

/**
 * The validation shared by the synchronous and the lazy entries: the schema errors of the walk,
 * then the lints the schema cannot express. Only where the validators come from differs.
 */
export function runValidation(
  input: ValidateInput,
  validators: ValidatorLookup,
  uidErrors: FormattedError[],
): ValidateResult {
  const { errors, warnings } = collectFormErrors(input.formDefinition, validators);
  const expressionFindings = lintReactiveExpressions(input.formDefinition);
  const interpolationFindings = lintStringInterpolations(input.formDefinition);

  // Semantic lint the schema cannot express: a boolean validator with only half of the
  // `required: true` + `const: true` pair validates something the author almost never
  // means (the mandatory-checkbox trap).
  const booleanValidatorWarnings = lintBooleanValidators(input.formDefinition).map<FormattedError>(
    (f) => ({
      path: f.path,
      message: f.message,
      suggestion: f.suggestion,
      keyword: 'booleanValidator',
    }),
  );

  // A pie draws the first series only. The chart still draws, so these are warnings.
  const pieSeriesWarnings = lintPieSeries(input.formDefinition).map<FormattedError>((f) => ({
    path: f.path,
    message: f.message,
    suggestion: f.suggestion,
    keyword: 'pieSeries',
  }));

  // The form rejects these expressions at runtime, so they are hard errors here, after the
  // schema errors.
  for (const finding of expressionFindings.filter((f) => f.failsAtRuntime === true)) {
    errors.push({
      path: finding.path,
      message: finding.message,
      suggestion: finding.suggestion,
      keyword: 'reactiveExpression',
      params: { expression: finding.expression },
    });
  }
  for (const finding of interpolationFindings.filter((f) => f.failsAtRuntime === true)) {
    errors.push({
      path: finding.path,
      message: finding.message,
      suggestion: finding.suggestion,
      keyword: 'stringInterpolation',
      params: { expression: finding.slot },
    });
  }
  // The schema can't tie a uid in a card's `media`, `body` or `footer` to its children. The form
  // leaves such a child or region out, so these are hard errors.
  for (const finding of lintCardRegions(input.formDefinition)) {
    errors.push({
      path: finding.path,
      message: finding.message,
      suggestion: finding.suggestion,
      keyword: 'cardRegion',
    });
  }
  // The schema can't tie a chart's `x` and `series[].key` to the keys of its rows. A key that no
  // row has draws nothing, so these are hard errors.
  for (const finding of lintChartKeys(input.formDefinition)) {
    errors.push({
      path: finding.path,
      message: finding.message,
      suggestion: finding.suggestion,
      keyword: 'chartKey',
    });
  }
  errors.push(...uidErrors);

  // `valid` follows hard errors only — custom-widget warnings don't fail validation.
  return {
    valid: errors.length === 0,
    errors,
    warnings: [...warnings, ...booleanValidatorWarnings, ...pieSeriesWarnings],
    expressionWarnings: expressionFindings.filter((f) => f.failsAtRuntime !== true),
    interpolationWarnings: interpolationFindings.filter((f) => f.failsAtRuntime !== true),
  };
}
