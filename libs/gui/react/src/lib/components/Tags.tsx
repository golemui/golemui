import type { InputWidget, Validator, WithWidget } from '@golemui/core';
import { useInputWidget } from '@golemui/react';
import type { TagsProps } from '@golemui/gui-shared/internals';
import { useCallback } from 'react';
import { GuiTagsReact } from '../web-components.js';
import '../styles.scss';

export function Tags(widgetInstance: WithWidget) {
  const widget = widgetInstance.widget as InputWidget<string[]>;
  const { uid, formName, templateData, onValueChanged, onBlur } = useInputWidget<
    string[],
    TagsProps
  >(widget);
  const { value, errors, touched } = templateData;

  const handleChange = useCallback(
    (e: Event) => onValueChanged((e as CustomEvent).detail.value),
    [onValueChanged],
  );

  const label = templateData.label as string;
  const hint = templateData.hint;
  const placeholder = templateData.placeholder;
  const icon = templateData.icon;
  const separators = templateData.separators;
  const allowDuplicates = templateData.allowDuplicates ?? false;
  const trim = templateData.trim ?? true;
  const removeAriaLabel = templateData.removeAriaLabel;
  const removeIcon = templateData.removeIcon;
  const isDisabled = templateData.disabled as boolean;
  const isReadonly = templateData.readonly as boolean;
  const isRequired = (templateData.validator as Validator)?.required;

  return (
    <div className="gui-tags gui-field">
      <GuiTagsReact
        uid={uid}
        idPrefix={formName}
        label={label}
        hint={hint}
        errors={errors}
        touched={touched}
        required={isRequired}
        disabled={isDisabled}
        readOnly={isReadonly}
        value={value}
        placeholder={placeholder ?? undefined}
        icon={icon}
        separators={separators}
        allowDuplicates={allowDuplicates}
        trim={trim}
        removeAriaLabel={removeAriaLabel}
        removeIcon={removeIcon}
        onGuiInput={handleChange}
        onGuiBlur={onBlur}
      ></GuiTagsReact>
    </div>
  );
}
