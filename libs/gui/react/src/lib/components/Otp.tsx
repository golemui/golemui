import type { InputWidget, WithWidget } from '@golemui/core';
import type { StringValidator } from '@golemui/gui-validators';
import { useInputWidget } from '@golemui/react';
import type { OtpProps } from '@golemui/gui-shared/internals';
import { useCallback } from 'react';
import { GuiOtpReact } from '../web-components.js';
import '../styles.scss';

export function Otp(widgetInstance: WithWidget) {
  const widget = widgetInstance.widget as InputWidget<string>;
  const { uid, formName, templateData, onValueChanged, onBlur } = useInputWidget<
    string,
    OtpProps,
    StringValidator
  >(widget);
  const { value, errors, touched } = templateData;

  const handleInput = useCallback(
    (e: Event) => onValueChanged((e as CustomEvent).detail.value),
    [onValueChanged],
  );

  const label = templateData.label as string;
  const isDisabled = templateData.disabled as boolean;
  const isReadonly = templateData.readonly as boolean;
  const isRequired = templateData.validator?.required;
  // The code is as long as the validator's exactLength, which makes a partial code invalid.
  const length = templateData.validator?.exactLength;

  return (
    <div className="gui-otp gui-field">
      <GuiOtpReact
        uid={uid}
        idPrefix={formName}
        label={label}
        hint={templateData.hint}
        errors={errors}
        touched={touched}
        required={isRequired}
        disabled={isDisabled}
        readOnly={isReadonly}
        value={value}
        length={length}
        groups={templateData.groups}
        onGuiInput={handleInput}
        onGuiBlur={onBlur}
      ></GuiOtpReact>
    </div>
  );
}
