<script setup lang="ts">
import { computed, toRaw } from 'vue';
import type { DisplayWidget, WithWidget } from '@golemui/core';
import { useDisplayWidget } from '@golemui/vue';
import type { RowPickDetail } from '@golemui/gui-components';
import {
  isFormattedColumn,
  pickableRows,
  tableCellClass,
  tableCellText,
  type TableColumn,
  type TableProps,
} from '@golemui/gui-shared/internals';
import '@golemui/gui-components/table';

const props = defineProps<WithWidget>();
const widget = props.widget as DisplayWidget;
const { domId, templateData, emitClick } = useDisplayWidget<TableProps>(widget);
const columns = computed(() => templateData.value.columns ?? []);
// The rows of the host, and not Vue's proxies of them: the event carries one of these objects.
const pickable = computed(() =>
  pickableRows((props.widget as DisplayWidget).on, toRaw(templateData.value.rows)),
);

// Emits `click` with the row that the user picked.
const onSelect = (event: Event) => emitClick((event as CustomEvent<RowPickDetail>).detail);

// A server can write another text into a formatted cell. Vue replaces it with the text of the
// browser, and with this attribute it reports no mismatch.
const allowedMismatch = (column: TableColumn) => (isFormattedColumn(column) ? 'text' : undefined);
</script>

<template>
  <div class="gui-table gui-field">
    <gui-table :id="domId" :rows.prop="pickable" @gui-select="onSelect">
      <table>
        <caption>
          {{
            templateData.caption
          }}
        </caption>
        <thead>
          <tr>
            <th
              v-for="(column, columnIndex) in columns"
              :key="columnIndex"
              scope="col"
              :class="tableCellClass(column)"
            >
              {{ column.label }}
            </th>
          </tr>
        </thead>
        <tbody>
          <template v-if="templateData.rows?.length">
            <tr v-for="(row, index) in templateData.rows" :key="index">
              <td
                v-for="(column, columnIndex) in columns"
                :key="columnIndex"
                :class="tableCellClass(column)"
                :data-allow-mismatch="allowedMismatch(column)"
              >
                {{ tableCellText(row[column.key], column, templateData.lang) }}
              </td>
            </tr>
          </template>
          <tr v-else-if="templateData.emptyMessage">
            <td class="gui-table__empty" :colspan="columns.length">
              {{ templateData.emptyMessage }}
            </td>
          </tr>
        </tbody>
      </table>
    </gui-table>
  </div>
</template>
