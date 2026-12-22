import type { InputWidget, Validator, WithWidget } from '@golemui/core';
import { useInputWidget } from '@golemui/react';
import type { OptionValue, RadiogroupProps } from '@golemui/gui-shared/internals';
import { useCallback } from 'react';
import { GuiRadiogroupReact } from '../web-components.js';
import '../styles.scss';

export function RadioGroup(widgetInstance: WithWidget) {
  const widget = widgetInstance.widget as InputWidget<string>;
  const { uid, formName, templateData, onValueChanged, onBlur } = useInputWidget<
    OptionValue,
    RadiogroupProps
  >(widget);
  const { value, errors, touched } = templateData;

  const handleChange = useCallback(
    (e: Event) => onValueChanged((e as CustomEvent).detail.value),
    [onValueChanged],
  );

  const label = templateData.label as string;
  const hint = templateData.hint;
  const options = templateData.options;
  const labelField = templateData.labelField;
  const valueField = templateData.valueField;
  const direction = templateData.direction;
  const appearance = templateData.appearance;
  const isDisabled = templateData.disabled as boolean;
  const isReadonly = templateData.readonly as boolean;
  const isRequired = (templateData.validator as Validator)?.required;

  return (
    <div className="gui-radiogroup gui-field">
      <GuiRadiogroupReact
        uid={uid}
        idPrefix={formName}
        label={label}
        errors={errors}
        touched={touched}
        required={isRequired}
        disabled={isDisabled}
        readOnly={isReadonly}
        value={value}
        hint={hint}
        options={options}
        labelField={labelField}
        valueField={valueField}
        direction={direction}
        appearance={appearance}
        onGuiInput={handleChange}
        onGuiBlur={onBlur}
      ></GuiRadiogroupReact>
    </div>
  );
}
