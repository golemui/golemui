import type { InputWidget, WithWidget } from '@golemui/core';
import type { StringValidator } from '@golemui/gui-validators';
import { useInputWidget } from '@golemui/react';
import type { TextareaProps } from '@golemui/gui-shared/internals';
import { useCallback } from 'react';
import { GuiTextareaReact } from '../web-components.js';
import '../styles.scss';

export function TextArea(widgetInstance: WithWidget) {
  const widget = widgetInstance.widget as InputWidget<string>;
  const { uid, formName, templateData, onValueChanged, onBlur } = useInputWidget<
    string,
    TextareaProps,
    StringValidator
  >(widget);
  const { value, errors, touched } = templateData;

  const handleChange = useCallback(
    (e: Event) => onValueChanged((e as CustomEvent).detail.value),
    [onValueChanged],
  );

  const label = templateData.label as string;
  const hint = templateData.hint;
  const placeholder = templateData.placeholder;
  const maxLength = templateData.validator?.maxLength;
  const counterMode = templateData.counterMode;
  const autocomplete = templateData.autocomplete;
  const autoGrow = templateData.autoGrow;
  const minimumHeight = templateData.minimumHeight;
  const isDisabled = templateData.disabled as boolean;
  const isReadonly = templateData.readonly as boolean;
  const isRequired = templateData.validator?.required;

  return (
    <div className="gui-textarea gui-field">
      <GuiTextareaReact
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
        placeholder={placeholder}
        autocomplete={autocomplete ?? undefined}
        counterMode={counterMode}
        minimumHeight={minimumHeight}
        autoGrow={autoGrow}
        maxLength={maxLength}
        onGuiInput={handleChange}
        onGuiBlur={onBlur}
      ></GuiTextareaReact>
    </div>
  );
}
