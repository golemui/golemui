import type { InputWidget, Validator, WithWidget } from '@golemui/core';
import { useInputWidget } from '@golemui/react';
import type { OptionValue, SelectProps } from '@golemui/gui-shared/internals';
import { useCallback } from 'react';
import { GuiSelectReact } from '../web-components.js';
import '../styles.scss';

export function Select(widgetInstance: WithWidget) {
  const widget = widgetInstance.widget as InputWidget<string>;
  const {
    uid,
    formName,
    errors,
    value,
    isTouched,
    templateData,
    onValueChanged,
    onBlur,
    injectValidationIssues,
  } = useInputWidget<OptionValue, SelectProps>(widget);

  const handleChange = useCallback(
    (e: Event) => {
      injectValidationIssues(null);
      onValueChanged((e as CustomEvent).detail.value);
    },
    [injectValidationIssues, onValueChanged],
  );

  // An empty message withdraws the error.
  const handleInputError = useCallback(
    (e: Event) => {
      const message = (e as CustomEvent).detail.message as string;
      injectValidationIssues(message ? [message] : null);
    },
    [injectValidationIssues],
  );

  const options = templateData.options;
  const label = templateData.label as string;
  const hint = templateData.hint;
  const placeholder = templateData.placeholder;
  const autocomplete = templateData.autocomplete;
  const icon = templateData.icon;
  const valueField = templateData.valueField;
  const labelField = templateData.labelField;
  const isDisabled = templateData.disabled as boolean;
  const isReadonly = templateData.readonly as boolean;
  const isRequired = (templateData.validator as Validator)?.required;

  return (
    <div className="gui-select gui-field">
      <GuiSelectReact
        uid={uid}
        idPrefix={formName}
        label={label}
        errors={errors}
        touched={isTouched}
        required={isRequired}
        disabled={isDisabled}
        readOnly={isReadonly}
        value={value}
        hint={hint}
        placeholder={placeholder}
        autocomplete={autocomplete ?? undefined}
        icon={icon}
        options={options}
        labelField={labelField}
        valueField={valueField}
        invalidOptionMessage={templateData.invalidOptionMessage as string}
        onGuiInput={handleChange}
        onGuiBlur={onBlur}
        onGuiInputError={handleInputError}
      ></GuiSelectReact>
    </div>
  );
}
