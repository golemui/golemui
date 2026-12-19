import type { DisplayWidget, WithWidget } from '@golemui/core';
import { useDisplayWidget } from '@golemui/react';
import type { MarkdownTextProps } from '@golemui/gui-shared/internals';
import { GuiMarkdownTextReact } from '../web-components.js';

export function MarkdownText(widgetInstance: WithWidget) {
  const widget = widgetInstance.widget as DisplayWidget;
  const { domId, templateData } = useDisplayWidget<MarkdownTextProps>(widget);

  return (
    <div className="gui-markdown-text gui-field">
      <div className="gui-widget" id={domId}>
        <GuiMarkdownTextReact md={templateData.md} dependencies={templateData.deps} />
      </div>
    </div>
  );
}
