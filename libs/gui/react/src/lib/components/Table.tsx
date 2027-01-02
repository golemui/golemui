import type { DisplayWidget, WithWidget } from '@golemui/core';
import { useDisplayWidget } from '@golemui/react';
import type { RowPickDetail } from '@golemui/gui-components';
import {
  isFormattedColumn,
  pickableRows,
  tableCellClass,
  tableCellText,
  type TableProps,
} from '@golemui/gui-shared/internals';
import { GuiTableReact } from '../web-components.js';

/**
 * Writes the text of the browser into a cell after the hydration. React keeps the text of the
 * server in a cell with `suppressHydrationWarning`.
 */
const showTextOfBrowser = (text: string) => (cell: HTMLTableCellElement | null) => {
  if (cell && cell.textContent !== text) {
    cell.textContent = text;
  }
};

export function Table(widgetInstance: WithWidget) {
  const widget = widgetInstance.widget as DisplayWidget;
  const { domId, templateData, emitClick } = useDisplayWidget<TableProps>(widget);
  const { caption, rows, emptyMessage, lang } = templateData;
  const columns = templateData.columns ?? [];

  // Emits `click` with the row that the user picked.
  const onSelect = (event: CustomEvent<RowPickDetail>) => emitClick(event.detail);

  return (
    <div className="gui-table gui-field">
      <GuiTableReact id={domId} rows={pickableRows(widget.on, rows)} onGuiSelect={onSelect}>
        <table>
          <caption>{caption as string}</caption>
          <thead>
            <tr>
              {columns.map((column, columnIndex) => (
                <th key={columnIndex} scope="col" className={tableCellClass(column)}>
                  {column.label as string}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows?.length ? (
              rows.map((row, index) => (
                <tr key={index}>
                  {columns.map((column, columnIndex) => {
                    const text = tableCellText(row[column.key], column, lang);
                    const isFormatted = isFormattedColumn(column);
                    return (
                      <td
                        key={columnIndex}
                        ref={isFormatted ? showTextOfBrowser(text) : undefined}
                        className={tableCellClass(column)}
                        suppressHydrationWarning={isFormatted}
                      >
                        {text}
                      </td>
                    );
                  })}
                </tr>
              ))
            ) : emptyMessage ? (
              <tr>
                <td className="gui-table__empty" colSpan={columns.length}>
                  {emptyMessage as string}
                </td>
              </tr>
            ) : null}
          </tbody>
        </table>
      </GuiTableReact>
    </div>
  );
}
