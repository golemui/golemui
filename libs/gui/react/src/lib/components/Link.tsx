import type { ActionWidget, WithWidget } from '@golemui/core';
import { useActionWidget } from '@golemui/react';
import { safeHref } from '@golemui/gui-components/internals';
import { GuiLinkReact, GuiTooltipReact } from '../web-components.js';
import '../styles.scss';
import { widgetTooltip, type LinkProps } from '@golemui/gui-shared/internals';

export function Link(widgetInstance: WithWidget) {
  const widget = widgetInstance.widget as ActionWidget;
  const { uid, domId, formName, templateData, emitClick } = useActionWidget<LinkProps>(widget);
  const { label, ariaLabel, disabled, href } = templateData;
  const tooltip = widgetTooltip(domId, templateData.tooltip, label, ariaLabel);

  // The href the link follows, or none when it renders as text.
  const onClick = () => {
    if (disabled === true) return;
    emitClick({ href: safeHref(href) });
  };

  return (
    <div className="gui-link gui-field">
      <GuiLinkReact
        uid={uid}
        idPrefix={formName}
        label={label as string}
        href={disabled === true ? undefined : href}
        target={templateData.target}
        variant={templateData.variant}
        icon={templateData.icon}
        iconPosition={templateData.iconPosition}
        linkAriaLabel={(tooltip?.type === 'label' ? tooltip.text : ariaLabel) as string}
        aria-describedby={tooltip?.type === 'description' ? tooltip.id : undefined}
        onClick={onClick}
      />
      {tooltip ? (
        <GuiTooltipReact
          id={tooltip.id}
          role="tooltip"
          popover="manual"
          htmlFor={domId}
          type={tooltip.type}
        >
          {tooltip.text}
        </GuiTooltipReact>
      ) : null}
    </div>
  );
}
