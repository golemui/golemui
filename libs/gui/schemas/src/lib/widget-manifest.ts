import type { ImplementationSchemaConfig, WidgetManifestEntry } from '@golemui/schemas';

/**
 * The gui widget manifest, the single source of truth for the generated gui
 * schema files. A spec keeps it in sync with the widget arrays in
 * `libs/gui/shared/src/lib/widgets.ts`.
 */
export const guiWidgetManifest: readonly WidgetManifestEntry[] = [
  { type: 'calendar', schemaFile: 'calendar.schema.json', kind: 'input' },
  { type: 'dateTimeCalendar', schemaFile: 'datetimecalendar.schema.json', kind: 'input' },
  { type: 'checkbox', schemaFile: 'checkbox.schema.json', kind: 'input' },
  { type: 'checkboxGroup', schemaFile: 'checkboxgroup.schema.json', kind: 'input' },
  { type: 'currency', schemaFile: 'currency.schema.json', kind: 'input' },
  { type: 'dateInput', schemaFile: 'dateinput.schema.json', kind: 'input' },
  { type: 'datePicker', schemaFile: 'datepicker.schema.json', kind: 'input' },
  { type: 'dateTimeInput', schemaFile: 'datetimeinput.schema.json', kind: 'input' },
  { type: 'dateTimePicker', schemaFile: 'datetimepicker.schema.json', kind: 'input' },
  { type: 'dropdown', schemaFile: 'dropdown.schema.json', kind: 'input' },
  { type: 'fileUpload', schemaFile: 'fileupload.schema.json', kind: 'input' },
  { type: 'list', schemaFile: 'list.schema.json', kind: 'input' },
  { type: 'markdown', schemaFile: 'markdown.schema.json', kind: 'input' },
  { type: 'multiDropdown', schemaFile: 'multidropdown.schema.json', kind: 'input' },
  { type: 'multiFileUpload', schemaFile: 'multifileupload.schema.json', kind: 'input' },
  { type: 'multiList', schemaFile: 'multilist.schema.json', kind: 'input' },
  { type: 'number', schemaFile: 'number.schema.json', kind: 'input' },
  { type: 'otp', schemaFile: 'otp.schema.json', kind: 'input' },
  { type: 'password', schemaFile: 'password.schema.json', kind: 'input' },
  { type: 'radiogroup', schemaFile: 'radiogroup.schema.json', kind: 'input' },
  { type: 'multiRangeCalendar', schemaFile: 'multirangecalendar.schema.json', kind: 'input' },
  { type: 'multiRangeDateInput', schemaFile: 'multirangedateinput.schema.json', kind: 'input' },
  { type: 'multiRangeDatePicker', schemaFile: 'multirangedatepicker.schema.json', kind: 'input' },
  {
    type: 'multiRangeDateTimeInput',
    schemaFile: 'multirangedatetimeinput.schema.json',
    kind: 'input',
  },
  {
    type: 'multiRangeDateTimeCalendar',
    schemaFile: 'multirangedatetimecalendar.schema.json',
    kind: 'input',
  },
  {
    type: 'multiRangeDateTimePicker',
    schemaFile: 'multirangedatetimepicker.schema.json',
    kind: 'input',
  },
  { type: 'rangeCalendar', schemaFile: 'rangecalendar.schema.json', kind: 'input' },
  { type: 'rangeDateInput', schemaFile: 'rangedateinput.schema.json', kind: 'input' },
  { type: 'rangeDatePicker', schemaFile: 'rangedatepicker.schema.json', kind: 'input' },
  { type: 'rangeDateTimeInput', schemaFile: 'rangedatetimeinput.schema.json', kind: 'input' },
  { type: 'rangeDateTimeCalendar', schemaFile: 'rangedatetimecalendar.schema.json', kind: 'input' },
  { type: 'rangeDateTimePicker', schemaFile: 'rangedatetimepicker.schema.json', kind: 'input' },
  { type: 'rangeSlider', schemaFile: 'rangeslider.schema.json', kind: 'input' },
  { type: 'rangeTimeInput', schemaFile: 'rangetimeinput.schema.json', kind: 'input' },
  { type: 'rangeTimePicker', schemaFile: 'rangetimepicker.schema.json', kind: 'input' },
  { type: 'multiRangeTimeInput', schemaFile: 'multirangetimeinput.schema.json', kind: 'input' },
  { type: 'multiRangeTimePicker', schemaFile: 'multirangetimepicker.schema.json', kind: 'input' },
  { type: 'rating', schemaFile: 'rating.schema.json', kind: 'input' },
  { type: 'repeater', schemaFile: 'repeater.schema.json', kind: 'input' },
  { type: 'select', schemaFile: 'select.schema.json', kind: 'input' },
  { type: 'slider', schemaFile: 'slider.schema.json', kind: 'input' },
  { type: 'tags', schemaFile: 'tags.schema.json', kind: 'input' },
  { type: 'textarea', schemaFile: 'textarea.schema.json', kind: 'input' },
  { type: 'textinput', schemaFile: 'textinput.schema.json', kind: 'input' },
  { type: 'timeInput', schemaFile: 'timeinput.schema.json', kind: 'input' },
  { type: 'timePicker', schemaFile: 'timepicker.schema.json', kind: 'input' },
  { type: 'toggle', schemaFile: 'toggle.schema.json', kind: 'input' },
  { type: 'accordion', schemaFile: 'accordion.schema.json', kind: 'layout' },
  { type: 'card', schemaFile: 'card.schema.json', kind: 'layout' },
  { type: 'grid', schemaFile: 'grid.schema.json', kind: 'layout' },
  { type: 'sidebar', schemaFile: 'sidebar.schema.json', kind: 'layout' },
  { type: 'tabs', schemaFile: 'tabs.schema.json', kind: 'layout' },
  { type: 'alert', schemaFile: 'alert.schema.json', kind: 'display' },
  { type: 'badge', schemaFile: 'badge.schema.json', kind: 'display' },
  { type: 'chart', schemaFile: 'chart.schema.json', kind: 'display' },
  { type: 'image', schemaFile: 'image.schema.json', kind: 'display' },
  { type: 'markdownText', schemaFile: 'markdowntext.schema.json', kind: 'display' },
  { type: 'progress', schemaFile: 'progress.schema.json', kind: 'display' },
  { type: 'spinner', schemaFile: 'spinner.schema.json', kind: 'display' },
  { type: 'table', schemaFile: 'table.schema.json', kind: 'display' },
  { type: 'typography', schemaFile: 'typography.schema.json', kind: 'display' },
  { type: 'button', schemaFile: 'button.schema.json', kind: 'action' },
  { type: 'link', schemaFile: 'link.schema.json', kind: 'action' },
  { type: 'menuButton', schemaFile: 'menubutton.schema.json', kind: 'action' },
  { type: 'breadcrumb', schemaFile: 'breadcrumb.schema.json', kind: 'action' },
  { type: 'menu', schemaFile: 'menu.schema.json', kind: 'action' },
];

/**
 * The gui schema generation config, consumed by `tools/generate-schemas.ts`
 * (run with `npm run generate:schemas`).
 */
export const guiSchemaConfig: ImplementationSchemaConfig = {
  implementation: 'gui',
  idBase: 'https://golemui.com/schemas/gui/',
  generatorPath: 'libs/gui/schemas/tools/generate-schemas.ts',
  formTitle: 'Golem Form DSL',
  statesDescription:
    'Named boolean conditions keyed by state name, each mapping to a reactive expression. States serve two purposes: (1) gating widget visibility via `include.in` / `exclude.from`; (2) overriding individual widget properties when a state is active by appending `".<stateName>"` to any property key - e.g. `"label.myState": "Active label"`, or `"hint.myState": "Active hint"` inside `props`. Root-level suffixable props: `label`, `disabled`, `readonly`, `validator`, `size`. Any key inside `props` can also be suffixed. When two states with the same key are active, the state with more `:` parts wins, and then the state declared later. The validators of both check the value, but the validator of a child state (`a:b`) replaces the one of its parent state (`a`).',
  manifest: guiWidgetManifest,
  libRootSchemaFiles: ['ranges.schema.json', 'validators.schema.json'],
  includeSchemalessTypesInKnownWidgetTypes: true,
  includeCustomWidgetFallback: true,
};
