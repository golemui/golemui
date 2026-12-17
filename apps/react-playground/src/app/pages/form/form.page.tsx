import {
  allowedNames,
  commonLanguages,
  initializeI18n,
  kitchenSink,
  mockMarkdownParser,
  mockUploadService,
  onFormEvent,
} from '@golemui/apps-shared';
import {
  type FormEvent,
  type FormHealth,
  type FormSubmitEvent,
  type ValidateOn,
  devToolsMiddleware,
} from '@golemui/core';
// for the language picker
import { GuiSelect } from '@golemui/gui-components/react';
import { GuiForm } from '@golemui/gui-react';
import { type Dependencies, type GuiFormInitConfig } from '@golemui/gui-shared';
import type { CustomValidatorSchemas } from '@golemui/gui-validators';
import { type FormHealthBoundary, type ReactItemRenderer } from '@golemui/react';
import i18next from 'i18next';
import { AirportItemRenderer } from '../../item-renderers/AirportItemRenderer';
import { ComplexListItemRenderer } from '../../item-renderers/ComplexListItemRenderer';
import { CountryItemRenderer } from '../../item-renderers/CountryItemRenderer';
import { ProductItemRenderer } from '../../item-renderers/ProductItemRenderer';

const mock = kitchenSink;
const formData = mock.data;
const formMeta = mock.meta;
const localization = initializeI18n(mock.resources);
const languages = commonLanguages
  .filter(({ code }) => Object.keys(mock.resources).includes(code))
  .map(({ code, label, flag }) => ({
    value: code,
    label: `${flag} ${label}`,
  }));
const deps: Dependencies = {
  markdown: mockMarkdownParser,
  uploadService: mockUploadService,
  // The demo renderer of the charts, loaded with Chart.js when a chart first renders.
  charts: () => import('@golemui/chart-renderers/chartjs').then((m) => m.chartJsRenderer),
};
const customWidgetLoaders = {
  'app-heading': async () =>
    (await import('../../custom-fields/heading/heading.component')).HeadingComponent,
};
const middlewares = [devToolsMiddleware()];
const customValidators: CustomValidatorSchemas = {
  allowedNames: allowedNames,
};
const itemRenderers: Record<string, ReactItemRenderer<any>> = {
  complexListItemRenderer: ComplexListItemRenderer,
  productItemRenderer: ProductItemRenderer,
  airportItemRenderer: AirportItemRenderer,
  countryItemRenderer: CountryItemRenderer,
};
const validateOn: ValidateOn = 'eager';
function formEventHandler(event: FormEvent) {
  if (mock.onFormEvent) {
    mock.onFormEvent(event);
  }
  onFormEvent(event);
}
function formSubmitHandler(event: FormSubmitEvent) {
  console.log('👉 onFormSubmit', event.data);
}

const CustomFormHealthBoundary: FormHealthBoundary = ({ health, children }) => (
  <>
    {health.status === 'errored' && (
      <div
        role="alert"
        style={{
          padding: '0.75rem 1rem',
          marginBottom: '0.5rem',
          borderLeft: '4px solid #b91c1c',
          borderRadius: 4,
          background: '#fef2f2',
          color: '#b91c1c',
        }}
      >
        <strong>This form could not be loaded</strong>
        <div>{health.message}</div>
      </div>
    )}
    {children}
  </>
);

const config: GuiFormInitConfig = {
  formDef: mock.form,
  data: formData,
  meta: formMeta,
  customValidators,
  middlewares,
  itemRenderers,
  localization,
  dependencies: deps,
  functions: mock.functions,
  customWidgetLoaders,
  validateOn,
};

export function FormPage() {
  function onFormHealth(formHealth: FormHealth) {
    if (formHealth.status === 'errored') {
      console.log('GolemUI form health error:', formHealth.message);
    }
  }

  return (
    <div>
      {languages.length > 0 ? <LanguagePicker /> : null}
      <GuiForm
        config={config}
        autocomplete="off"
        formHealthBoundary={CustomFormHealthBoundary}
        formHealth={onFormHealth}
        formEvent={formEventHandler}
        formSubmit={formSubmitHandler}
      />
    </div>
  );
}

function onLanguageChanged(event: CustomEvent<{ value: unknown }>) {
  const code = event.detail.value;
  if (typeof code === 'string') {
    i18next.changeLanguage(code);
  }
}

// The wrapper imports the element class, so `gui-select` is defined before the first render and
// React sets `options` as a property. A raw `<gui-select>` rendered first gets `options` as the
// attribute "[object Object],..." because the form loads the element later.
function LanguagePicker() {
  return (
    <div>
      <GuiSelect
        label="Language picker"
        uid="language"
        value="en"
        options={languages}
        onGuiChange={onLanguageChanged}
      />
    </div>
  );
}

export default FormPage;
