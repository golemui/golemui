import { unit } from 'skillunit/vitest';
import { expect } from 'vitest';
import {
  actionWidgets,
  displayWidgets,
  inputWidgets,
  layoutWidgets,
  type GolemWidget,
} from '@golemui/gui-shared/internals';

const TARGET = './skills/golemui/references/widgets-index.md';
const REFERENCE = 'https://golemui.com/json/widgets-reference';

const PAGE = {
  calendar: 'calendar',
  checkbox: 'checkbox',
  checkboxGroup: 'checkbox-group',
  currency: 'currency',
  dateInput: 'dateinput',
  datePicker: 'date-picker',
  dateTimeCalendar: 'datetimecalendar',
  dateTimeInput: 'datetimeinput',
  dateTimePicker: 'datetimepicker',
  dropdown: 'dropdown',
  fileUpload: 'file-upload',
  list: 'list',
  markdown: 'markdown',
  multiDropdown: 'multi-dropdown',
  multiFileUpload: 'multi-file-upload',
  multiList: 'multi-list',
  multiRangeCalendar: 'range-calendar',
  multiRangeDateInput: 'range-date-input',
  multiRangeDatePicker: 'range-date-picker',
  multiRangeDateTimeCalendar: 'range-datetime-calendar',
  multiRangeDateTimeInput: 'range-datetime-input',
  multiRangeDateTimePicker: 'range-datetime-picker',
  multiRangeTimeInput: 'range-time-input',
  multiRangeTimePicker: 'range-time-picker',
  number: 'number',
  otp: 'otp',
  password: 'password',
  radiogroup: 'radiogroup',
  rangeCalendar: 'range-calendar',
  rangeDateInput: 'range-date-input',
  rangeDatePicker: 'range-date-picker',
  rangeDateTimeCalendar: 'range-datetime-calendar',
  rangeDateTimeInput: 'range-datetime-input',
  rangeDateTimePicker: 'range-datetime-picker',
  rangeSlider: 'range-slider',
  rangeTimeInput: 'range-time-input',
  rangeTimePicker: 'range-time-picker',
  rating: 'rating',
  repeater: 'repeater',
  select: 'select',
  slider: 'slider',
  tags: 'tags',
  textarea: 'textarea',
  textinput: 'textinput',
  timeInput: 'timeinput',
  timePicker: 'timepicker',
  toggle: 'toggle',
  button: 'button',
  link: 'link',
  menuButton: 'menu-button',
  breadcrumb: 'breadcrumb',
  menu: 'menu',
  alert: 'alert',
  badge: 'badge',
  chart: 'chart',
  image: 'image',
  markdownText: 'markdown-text',
  progress: 'progress',
  spinner: 'spinner',
  table: 'table',
  typography: 'typography',
  accordion: 'accordion',
  card: 'card',
  grid: 'grid',
  sidebar: 'sidebar',
  tabs: 'tabs',
} satisfies Record<GolemWidget, string>;

function sectionItems(types: readonly GolemWidget[], folder: string): string[] {
  const sorted = [...types].sort((a, b) => a.localeCompare(b));
  return [
    ...sorted.map((type) => `\`${type}\` - ${REFERENCE}/${folder}/${PAGE[type]}.md`),
    `Category overview - ${REFERENCE}/${folder}/overview.md`,
  ];
}

function checkSection(types: readonly GolemWidget[], others: readonly GolemWidget[][]) {
  expect(types.length).toBeGreaterThan(0);
  for (const type of types) {
    expect(PAGE[type]).toMatch(/^[a-z-]+$/);
    for (const other of others) expect(other).not.toContain(type);
  }
}

unit('widgets-index-input', { target: `${TARGET}#input-widgets` }, (u) => {
  checkSection(inputWidgets, [[...actionWidgets], [...displayWidgets], [...layoutWidgets]]);
  u.syncList(sectionItems(inputWidgets, 'input-fields'));
});

unit('widgets-index-action', { target: `${TARGET}#action-widgets` }, (u) => {
  checkSection(actionWidgets, [[...inputWidgets], [...displayWidgets], [...layoutWidgets]]);
  u.syncList(sectionItems(actionWidgets, 'interactive-fields'));
});

unit('widgets-index-display', { target: `${TARGET}#display-widgets` }, (u) => {
  checkSection(displayWidgets, [[...inputWidgets], [...actionWidgets], [...layoutWidgets]]);
  u.syncList(sectionItems(displayWidgets, 'display-fields'));
});

unit('widgets-index-layout', { target: `${TARGET}#layout-widgets` }, (u) => {
  checkSection(layoutWidgets, [[...inputWidgets], [...actionWidgets], [...displayWidgets]]);
  u.syncList(sectionItems(layoutWidgets, 'layout-fields'));
});
