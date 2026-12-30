import type { LayoutWidget, WithWidget } from '@golemui/core';
import { useLayoutWidget, WidgetRenderer } from '@golemui/react';
import type { GuiTabChangeEventDetail } from '@golemui/gui-components';
import {
  addTabsParts,
  repeaterIndexSuffix,
  tabButtonCy,
  tabButtonId,
  tabPanelCy,
  tabPanelId,
  type TabsProps,
} from '@golemui/gui-shared/internals';
import { useState } from 'react';
import { GuiTabsReact } from '../web-components.js';
import { useLayoutParts } from './shared/use-layout-parts.js';

export function Tabs(widgetInstance: WithWidget) {
  const widget = widgetInstance.widget as LayoutWidget;
  const { domId, templateData, onChange } = useLayoutWidget<TabsProps>(widget);
  const layoutRef = useLayoutParts(addTabsParts, domId);
  const tabs = templateData.tabs ?? [];
  const [activeTab, setActiveTab] = useState(templateData.defaultOpen ?? tabs[0]?.uid);
  // Tab uids come from the props without row indexes, the panel children come from the store with
  // them, so the lookup adds this layout's own suffix.
  const rowIndexSuffix = repeaterIndexSuffix(widget.uid);

  // Not in an effect. After the mount, it would undo the tab that a refused submit just opened.
  const [lastDefaultOpen, setLastDefaultOpen] = useState(templateData.defaultOpen);
  if (templateData.defaultOpen !== lastDefaultOpen) {
    setLastDefaultOpen(templateData.defaultOpen);
    if (templateData.defaultOpen) {
      setActiveTab(templateData.defaultOpen);
    }
  }

  const onTabChange = (event: CustomEvent<GuiTabChangeEventDetail>) => {
    // A tab set nested in a panel fires its own.
    if (event.target !== event.currentTarget) return;
    setActiveTab(event.detail.value);
    onChange(event.detail.value);
  };

  return (
    <div ref={layoutRef} className="gui-tabs gui-field">
      {/* The parts are plain tags, not React wrappers: a server render then has their attributes,
          such as the inactive panels' hidden. Nothing holds them, so they upgrade before React
          hydrates and add their role (and a panel its tabindex): the markup has them too, or
          React reports a mismatch. */}
      <GuiTabsReact id={domId} active={activeTab} onGuiTabChange={onTabChange}>
        <gui-tab-list role="tablist">
          {tabs.map((tab) => (
            <gui-tab
              key={tab.uid}
              role="tab"
              panel={tab.uid}
              id={tabButtonId(domId, tab.uid)}
              data-cy={tabButtonCy(widget.uid, tab.uid)}
            >
              {tab.label as string}
            </gui-tab>
          ))}
        </gui-tab-list>
        {/* Panels come from the tab list, so a tab and its panel always carry the same uid. A tab
            whose child is hidden by a `when` keeps its header and gets no panel. */}
        {tabs.map((tab) => {
          const child = templateData.children.find(
            (section) => section.uid === `${tab.uid}${rowIndexSuffix}`,
          );
          const isActive = tab.uid === (activeTab ?? tabs[0]?.uid);
          if (!child || (!isActive && templateData.renderMode === 'activeOnly')) return null;

          return (
            <gui-tab-panel
              key={tab.uid}
              role="tabpanel"
              tabIndex={0}
              name={tab.uid}
              id={tabPanelId(domId, tab.uid)}
              data-cy={tabPanelCy(widget.uid, tab.uid)}
              hidden={isActive ? undefined : true}
            >
              <WidgetRenderer widget={child} />
            </gui-tab-panel>
          );
        })}
      </GuiTabsReact>
    </div>
  );
}
