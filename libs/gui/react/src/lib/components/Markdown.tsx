import type { InputWidget, WithWidget } from '@golemui/core';
import type { StringValidator } from '@golemui/gui-validators';
import { useInputWidget } from '@golemui/react';
import type { MarkdownProps } from '@golemui/gui-shared/internals';
import { useCallback } from 'react';
import { GuiMarkdownReact } from '../web-components.js';
import '../styles.scss';

export function Markdown(widgetInstance: WithWidget) {
  const widget = widgetInstance.widget as InputWidget<string>;
  const { uid, formName, templateData, onValueChanged, onBlur } = useInputWidget<
    string,
    MarkdownProps,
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
  const autocomplete = templateData.autocomplete;
  const maxLength = templateData.validator?.maxLength;
  const counterMode = templateData.counterMode;
  const autoGrow = templateData.autoGrow;
  const minimumHeight = templateData.minimumHeight;
  const tools = templateData.tools;
  const defaultOpenPreview = templateData.defaultOpenPreview;
  const headingTitle = templateData.headingTitle;
  const boldTitle = templateData.boldTitle;
  const italicTitle = templateData.italicTitle;
  const strikethroughTitle = templateData.strikethroughTitle;
  const quoteTitle = templateData.quoteTitle;
  const linkTitle = templateData.linkTitle;
  const orderedListTitle = templateData.orderedListTitle;
  const unorderedListTitle = templateData.unorderedListTitle;
  const splitViewTitle = templateData.splitViewTitle;
  const toolbarAriaLabel = templateData.toolbarAriaLabel;
  const isDisabled = templateData.disabled as boolean;
  const isReadonly = templateData.readonly as boolean;
  const isRequired = templateData.validator?.required;

  return (
    <div className="gui-markdown gui-field">
      <GuiMarkdownReact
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
        tools={tools}
        defaultOpenPreview={defaultOpenPreview}
        headingTitle={headingTitle}
        boldTitle={boldTitle}
        italicTitle={italicTitle}
        strikethroughTitle={strikethroughTitle}
        quoteTitle={quoteTitle}
        linkTitle={linkTitle}
        orderedListTitle={orderedListTitle}
        unorderedListTitle={unorderedListTitle}
        splitViewTitle={splitViewTitle}
        toolbarAriaLabel={toolbarAriaLabel}
        dependencies={templateData.deps}
        onGuiInput={handleChange}
        onGuiBlur={onBlur}
      ></GuiMarkdownReact>
    </div>
  );
}
