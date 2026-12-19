import type { DisplayWidget, WithWidget } from '@golemui/core';
import { useDisplayWidget } from '@golemui/react';
import type { ChartSelectDetail } from '@golemui/gui-components';
import type { ChartProps } from '@golemui/gui-shared/internals';
import { GuiChartReact } from '../web-components.js';

export function Chart(widgetInstance: WithWidget) {
  const widget = widgetInstance.widget as DisplayWidget;
  const { uid, formName, templateData, emitClick } = useDisplayWidget<ChartProps>(widget);

  // Emits `click` with the point that the user picked.
  const onSelect = (event: CustomEvent<ChartSelectDetail>) => emitClick(event.detail);

  return (
    <div className="gui-chart-field gui-field">
      <GuiChartReact
        uid={uid}
        idPrefix={formName}
        chartType={templateData.chartType}
        caption={templateData.caption as string}
        rows={templateData.rows}
        x={templateData.x}
        series={templateData.series as { key: string; name: string }[]}
        ratio={templateData.ratio ?? '16/9'}
        localeId={templateData.lang}
        dependencies={templateData.deps}
        onGuiSelect={onSelect}
      />
    </div>
  );
}
