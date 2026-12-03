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
      'widgetViewModel',
      'widgetViewModel$',
    ]);
  });

  it('exports these runtime values from the internals entry', async () => {
    const internalsEntry = await import('./internals');

    expect(Object.keys(internalsEntry).sort()).toEqual([
      'ALLOWED_EXPRESSION_METHODS',
      'EXPRESSION_LIMITS',
      'ExpressionRejectedError',
      'assertNoPropCollisions',
      'buildWidgetSetForm',
      'checkExpression',
      'cloneObject',
      'collectWidgetUids',
      'compileExpression',
      'filterTap',
      'isI18nParamExpression',
      'parseAndCheckExpression',
      'resolveItemRenderer',
      'shortUUID',
      'toDomId',
      'writtenUidIssue',
    ]);
  });

  it('exports the error class that compileExpression of the internals entry throws', async () => {
    const { compileExpression, ExpressionRejectedError } = await import('./internals');

    expect(() => compileExpression('$form.tags.push(9)', 'strict')).toThrow(
      ExpressionRejectedError,
    );
  });
});
