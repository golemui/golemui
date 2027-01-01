import { describe, expect, it } from 'vitest';

/**
 * The runtime exports are listed in full, so adding or removing one shows as a change in this
 * file. Types are not listed because they do not exist at runtime.
 *
 * Run: npx vitest run --config libs/core/vite.config.ts src/index.spec.ts
 */
describe('@golemui/core entry points', () => {
  it('exports these runtime values from the public entry', async () => {
    const publicEntry = await import('./index');

    expect(Object.keys(publicEntry).sort()).toEqual([
      'FormContext',
      'createWidgetViewModelReader',
      'defineForm',
      'devToolsMiddleware',
      'enableDevMode',
      'errorCodes',
      'formEventNames',
      'formHealth',
      'getDirectionFromLanguage',
      'identityTranslator',
      'isStandardValidateSuccess',
      'preloadFormWidgets',
      'standardValidate',
      'widgetErrors',
      'widgetViewModel',
      'widgetViewModel$',
    ]);
  });

  it('exports these runtime values from the internals entry', async () => {
    const internalsEntry = await import('./internals');

    expect(Object.keys(internalsEntry).sort()).toEqual([
      'ALLOWED_EXPRESSION_METHODS',
      'Debug',
      'EXPRESSION_LIMITS',
      'ValueTooLargeError',
      'WidgetRegistry',
      'addLayoutParts',
      'assertNoPropCollisions',
      'buildWidgetSetForm',
      'checkExpression',
      'cloneObject',
      'collectWidgetUids',
      'copyOnWriteSet',
      'createUidCollisionChecker',
      'createWidgetErrorLogger',
      'createWidgetErrorSource',
      'endErrorOfLostText',
      'errorOfWidgetError',
      'filterTap',
      'forEachInstance',
      'forEachInstanceOnScreen',
      'get',
      'getFormEventRow',
      'hasSubmitAction',
      'instancesByUid',
      'isDevMode',
      'isI18nParamExpression',
      'isOneTemplate',
      'noWidgetErrorSource',
      'resolveItemRenderer',
      'set',
      'shortUUID',
      'toDomId',
      'warnOfInnerFormSubmit',
      'withinPlaces',
      'writtenUidIssue',
    ]);
  });

  it('exports these runtime values from the expression-internals entry', async () => {
    const expressionInternalsEntry = await import('./expression-internals');

    expect(Object.keys(expressionInternalsEntry).sort()).toEqual([
      'ComputationTooLargeError',
      'DEFAULT_FORM_LIMITS',
      'ExpressionRejectedError',
      'compileExpression',
      'isI18nParamExpression',
      'parseAndCheckExpression',
      'readsOfExpression',
      'runComputation',
      'transformRepeaterItemWhenExpression',
    ]);
  });

  it('exports the error class that compileExpression of the expression-internals entry throws', async () => {
    const { compileExpression, ExpressionRejectedError } = await import('./expression-internals');

    expect(() => compileExpression('$form.tags.push(9)', 'strict')).toThrow(
      ExpressionRejectedError,
    );
  });
});
