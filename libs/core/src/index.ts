// @ts-expect-error The following few lines are a hack to make subscrip/justin work
// eslint-disable-next-line import/no-namespace
import type * as justin from './types/subscript__justin.js';
type _ = justin;

export { FormContext } from './lib/context/form.context.js';
export { preloadFormWidgets, type WidgetLoaders } from './lib/context/widget-registry.js';
export type { WithWidget } from './lib/context/with-widget.type.js';

export { errorCodes } from './lib/errors.js';

export { defineForm } from './lib/form.js';
export type { Form, FormInitConfig } from './lib/form.js';

export { isStandardValidateSuccess, standardValidate } from './lib/form-validator.js';
export type { ValidatorFn } from './lib/form-validator.js';

export type {
  ActionWidget,
  BaseWidget,
  DisplayWidget,
  FormWidget,
  InputWidget,
  LayoutWidget,
  OneTemplate,
} from './lib/form-widget.js';

export { getDirectionFromLanguage, identityTranslator } from './lib/i18n.js';
export type {
  I18nParams,
  I18nTranslator,
  Localizable,
  MutableI18nTranslator,
  TranslationKey,
} from './lib/i18n.js';

export type { WidgetError, WidgetErrors } from './lib/instances/widget-error.js';

export type { ItemRenderContext, ItemRenderItemData } from './lib/item-renderer.js';

export { devToolsMiddleware } from './lib/middleware/devtools/devtools.middleware.js';

export { formEventNames } from './lib/shared.js';
export type {
  ActionWidgetTemplateData,
  ControlTemplateData,
  DisplayWidgetTemplateData,
  DotPath,
  EventHandlerCallback,
  ExpressionFunction,
  ExpressionFunctions,
  FormEvent,
  FormEventRow,
  FormEventWidget,
  FormSubmitEvent,
  LayoutTemplateData,
  ReactiveExpression,
  Uid,
  UiState,
  ValidateOn,
  Validator,
  WidgetExtraProps,
} from './lib/shared.js';

export type { Action } from './lib/store/actions.js';

export type { FormHealth, Middleware, State } from './lib/store/model.js';

export { formHealth, widgetErrors } from './lib/store/selectors.js';

export {
  createWidgetViewModelReader,
  widgetViewModel,
  widgetViewModel$,
} from './lib/store/view-model.js';
export type { WidgetViewModel } from './lib/store/view-model.js';

export { enableDevMode } from './lib/utils/dev-mode.js';
