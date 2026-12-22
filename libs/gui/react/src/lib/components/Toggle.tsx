import type { InputWidget, Validator, WithWidget } from '@golemui/core';
import { useInputWidget } from '@golemui/react';
import type { ToggleProps } from '@golemui/gui-shared/internals';
import { useCallback } from 'react';
import { GuiToggleReact } from '../web-components.js';
import '../styles.scss';

export function Toggle(widgetInstance: WithWidget) {
  const widget = widgetInstance.widget as InputWidget<boolean>;
  const { uid, formName, onValueChanged, onBlur, templateData } = useInputWidget<
    boolean,
    ToggleProps
  >(widget);
  const { value, errors, touched } = templateData;

  const handleChange = useCallback(
    (e: Event) => onValueChanged((e as CustomEvent).detail.value),
    [onValueChanged],
  );

  const label = templateData.label as string;
  const hint = templateData.hint;
  const togglePosition = templateData.togglePosition;
  const isDisabled = templateData.disabled as boolean;
  const isReadonly = templateData.readonly as boolean;
  const isRequired = (templateData.validator as Validator)?.required;

  return (
    <div className={`gui-toggle gui-field`}>
      <GuiToggleReact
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
        togglePosition={togglePosition}
        onGuiInput={handleChange}
        onGuiBlur={onBlur}
      />
    </div>
  );
}
