import type { Form } from '@golemui/core';
import { resolveChunkRefsSync } from '../utils/resolve-chunk-refs-sync';
import { type Example } from './types';
import kitchenSinkJson from './kitchen-sink.form.json';
import alertChunk from './tabs/alert.form-chunk.json';
import badgeChunk from './tabs/badge.form-chunk.json';
import progressChunk from './tabs/progress.form-chunk.json';
import spinnerChunk from './tabs/spinner.form-chunk.json';
import typographyChunk from './tabs/typography.form-chunk.json';
import imageChunk from './tabs/image.form-chunk.json';
import tableChunk from './tabs/table.form-chunk.json';
import buttonChunk from './tabs/button.form-chunk.json';
import linkChunk from './tabs/link.form-chunk.json';
import menuButtonChunk from './tabs/menubutton.form-chunk.json';
import breadcrumbChunk from './tabs/breadcrumb.form-chunk.json';
import menuChunk from './tabs/menu.form-chunk.json';
import markdownTextChunk from './tabs/markdown-text.form-chunk.json';
import accordionChunk from './tabs/accordion.form-chunk.json';
import cardChunk from './tabs/card.form-chunk.json';
import chartChunk from './tabs/chart.form-chunk.json';
import gridChunk from './tabs/grid.form-chunk.json';
import sidebarChunk from './tabs/sidebar.form-chunk.json';
import textinputChunk from './tabs/textinput.form-chunk.json';
import passwordChunk from './tabs/password.form-chunk.json';
import numberChunk from './tabs/number.form-chunk.json';
import currencyChunk from './tabs/currency.form-chunk.json';
import dateinputChunk from './tabs/dateinput.form-chunk.json';
import calendarChunk from './tabs/calendar.form-chunk.json';
import datepickerChunk from './tabs/datepicker.form-chunk.json';
import multirangedateinputChunk from './tabs/multirangedateinput.form-chunk.json';
import multirangetimeinputChunk from './tabs/multirangetimeinput.form-chunk.json';
import multirangedatetimeinputChunk from './tabs/multirangedatetimeinput.form-chunk.json';
import multirangedatetimecalendarChunk from './tabs/multirangedatetimecalendar.form-chunk.json';
import multirangedatetimepickerChunk from './tabs/multirangedatetimepicker.form-chunk.json';
import multirangetimepickerChunk from './tabs/multirangetimepicker.form-chunk.json';
import rangecalendarChunk from './tabs/rangecalendar.form-chunk.json';
import rangedateinputChunk from './tabs/rangedateinput.form-chunk.json';
import rangedatepickerChunk from './tabs/rangedatepicker.form-chunk.json';
import rangetimeinputChunk from './tabs/rangetimeinput.form-chunk.json';
import rangetimepickerChunk from './tabs/rangetimepicker.form-chunk.json';
import rangedatetimecalendarChunk from './tabs/rangedatetimecalendar.form-chunk.json';
import rangedatetimeinputChunk from './tabs/rangedatetimeinput.form-chunk.json';
import rangedatetimepickerChunk from './tabs/rangedatetimepicker.form-chunk.json';
import multirangecalendarChunk from './tabs/multirangecalendar.form-chunk.json';
import multirangedatepickerChunk from './tabs/multirangedatepicker.form-chunk.json';
import timeinputChunk from './tabs/timeinput.form-chunk.json';
import timepickerChunk from './tabs/timepicker.form-chunk.json';
import datetimeinputChunk from './tabs/datetimeinput.form-chunk.json';
import datetimecalendarChunk from './tabs/datetimecalendar.form-chunk.json';
import datetimepickerChunk from './tabs/datetimepicker.form-chunk.json';
import markdownChunk from './tabs/markdown.form-chunk.json';
import textareaChunk from './tabs/textarea.form-chunk.json';
import checkboxChunk from './tabs/checkbox.form-chunk.json';
import toggleChunk from './tabs/toggle.form-chunk.json';
import radiogroupChunk from './tabs/radiogroup.form-chunk.json';
import selectChunk from './tabs/select.form-chunk.json';
import sliderChunk from './tabs/slider.form-chunk.json';
import rangesliderChunk from './tabs/rangeslider.form-chunk.json';
import checkboxgroupChunk from './tabs/checkboxgroup.form-chunk.json';
import ratingChunk from './tabs/rating.form-chunk.json';
import otpChunk from './tabs/otp.form-chunk.json';
import dropdownChunk from './tabs/dropdown.form-chunk.json';
import listChunk from './tabs/list.form-chunk.json';
import repeaterChunk from './tabs/repeater.form-chunk.json';
import tagsChunk from './tabs/tags.form-chunk.json';
import fileuploadChunk from './tabs/fileupload.form-chunk.json';
import multidropdownChunk from './tabs/multidropdown.form-chunk.json';
import multilistChunk from './tabs/multilist.form-chunk.json';
import customWidgetChunk from './tabs/custom-widget.form-chunk.json';

// Chunk modules keyed by the exact $ref strings used in kitchen-sink.form.json.
// The resolver throws on a ref with no entry here, and kitchen-sink.spec.ts
// imports this file, so a new tab chunk without a map entry fails that spec.
const chunks: Record<string, unknown> = {
  './tabs/alert.form-chunk.json': alertChunk,
  './tabs/badge.form-chunk.json': badgeChunk,
  './tabs/progress.form-chunk.json': progressChunk,
  './tabs/spinner.form-chunk.json': spinnerChunk,
  './tabs/typography.form-chunk.json': typographyChunk,
  './tabs/image.form-chunk.json': imageChunk,
  './tabs/table.form-chunk.json': tableChunk,
  './tabs/button.form-chunk.json': buttonChunk,
  './tabs/link.form-chunk.json': linkChunk,
  './tabs/menubutton.form-chunk.json': menuButtonChunk,
  './tabs/breadcrumb.form-chunk.json': breadcrumbChunk,
  './tabs/menu.form-chunk.json': menuChunk,
  './tabs/markdown-text.form-chunk.json': markdownTextChunk,
  './tabs/accordion.form-chunk.json': accordionChunk,
  './tabs/card.form-chunk.json': cardChunk,
  './tabs/chart.form-chunk.json': chartChunk,
  './tabs/grid.form-chunk.json': gridChunk,
  './tabs/sidebar.form-chunk.json': sidebarChunk,
  './tabs/textinput.form-chunk.json': textinputChunk,
  './tabs/password.form-chunk.json': passwordChunk,
  './tabs/number.form-chunk.json': numberChunk,
  './tabs/currency.form-chunk.json': currencyChunk,
  './tabs/dateinput.form-chunk.json': dateinputChunk,
  './tabs/calendar.form-chunk.json': calendarChunk,
  './tabs/datepicker.form-chunk.json': datepickerChunk,
  './tabs/multirangedateinput.form-chunk.json': multirangedateinputChunk,
  './tabs/multirangetimeinput.form-chunk.json': multirangetimeinputChunk,
  './tabs/multirangedatetimeinput.form-chunk.json': multirangedatetimeinputChunk,
  './tabs/multirangedatetimecalendar.form-chunk.json': multirangedatetimecalendarChunk,
  './tabs/multirangedatetimepicker.form-chunk.json': multirangedatetimepickerChunk,
  './tabs/multirangetimepicker.form-chunk.json': multirangetimepickerChunk,
  './tabs/rangecalendar.form-chunk.json': rangecalendarChunk,
  './tabs/rangedateinput.form-chunk.json': rangedateinputChunk,
  './tabs/rangedatepicker.form-chunk.json': rangedatepickerChunk,
  './tabs/rangetimeinput.form-chunk.json': rangetimeinputChunk,
  './tabs/rangetimepicker.form-chunk.json': rangetimepickerChunk,
  './tabs/rangedatetimecalendar.form-chunk.json': rangedatetimecalendarChunk,
  './tabs/rangedatetimeinput.form-chunk.json': rangedatetimeinputChunk,
  './tabs/rangedatetimepicker.form-chunk.json': rangedatetimepickerChunk,
  './tabs/multirangecalendar.form-chunk.json': multirangecalendarChunk,
  './tabs/multirangedatepicker.form-chunk.json': multirangedatepickerChunk,
  './tabs/timeinput.form-chunk.json': timeinputChunk,
  './tabs/timepicker.form-chunk.json': timepickerChunk,
  './tabs/datetimeinput.form-chunk.json': datetimeinputChunk,
  './tabs/datetimecalendar.form-chunk.json': datetimecalendarChunk,
  './tabs/datetimepicker.form-chunk.json': datetimepickerChunk,
  './tabs/markdown.form-chunk.json': markdownChunk,
  './tabs/textarea.form-chunk.json': textareaChunk,
  './tabs/checkbox.form-chunk.json': checkboxChunk,
  './tabs/toggle.form-chunk.json': toggleChunk,
  './tabs/radiogroup.form-chunk.json': radiogroupChunk,
  './tabs/select.form-chunk.json': selectChunk,
  './tabs/slider.form-chunk.json': sliderChunk,
  './tabs/rangeslider.form-chunk.json': rangesliderChunk,
  './tabs/checkboxgroup.form-chunk.json': checkboxgroupChunk,
  './tabs/rating.form-chunk.json': ratingChunk,
  './tabs/otp.form-chunk.json': otpChunk,
  './tabs/dropdown.form-chunk.json': dropdownChunk,
  './tabs/list.form-chunk.json': listChunk,
  './tabs/repeater.form-chunk.json': repeaterChunk,
  './tabs/fileupload.form-chunk.json': fileuploadChunk,
  './tabs/tags.form-chunk.json': tagsChunk,
  './tabs/multidropdown.form-chunk.json': multidropdownChunk,
  './tabs/multilist.form-chunk.json': multilistChunk,
  './tabs/custom-widget.form-chunk.json': customWidgetChunk,
};

const data = {
  listName: 'Development Team',
  currency: 1000000,
  dropdowns: {
    defaultListRenderer: 0,
    disabledList: 0,
    customItemRenderer: 'two',
  },
  lists: {
    defaultListRenderer: 0,
    disabledList: 0,
    customItemRenderer: 'one',
  },
  multiDropdowns: {
    withIcon: ['React', 'Vue'],
    objectItems: [1, 3],
    disabled: ['React', 'Vue'],
  },
  multiLists: {
    frameworks: ['Vue'],
    disabled: ['React'],
  },
  fileUploads: {
    title: '',
    preloaded: {
      id: 'srv-contract',
      name: 'contract.pdf',
      size: 204800,
      type: 'application/pdf',
      status: 'uploaded',
      data: { url: 'https://cdn.example.com/uploads/contract.pdf' },
    },
    multiPreloaded: [
      {
        id: 'srv-photo-1',
        name: 'front.jpg',
        size: 512000,
        type: 'image/jpeg',
        status: 'uploaded',
        data: { url: 'https://cdn.example.com/uploads/front.jpg' },
      },
      {
        id: 'srv-photo-2',
        name: 'back.jpg',
        size: 498000,
        type: 'image/jpeg',
        status: 'uploaded',
        data: { url: 'https://cdn.example.com/uploads/back.jpg' },
      },
    ],
    readonly: [
      {
        id: 'srv-frozen',
        name: 'frozen.txt',
        size: 12,
        type: 'text/plain',
        status: 'uploaded',
        data: { url: 'https://cdn.example.com/uploads/frozen.txt' },
      },
    ],
  },
  selects: {
    greeting: 'bye',
    wrongGreeting: 'aaaaaa',
    greetingIndex: 2,
  },
  radiogroups: {
    greeting: 'bye',
    wrongGreeting: 'aaaaaa',
    greetingIndex: 2,
    range: 'week',
  },
  repeaters: {
    users: [
      {
        firstName: 'Alice',
        lastName: 'Johnson',
      },
      {
        firstName: '',
        lastName: 'Smith',
      },
      {
        firstName: 'Charlie',
      },
      {
        firstName: 'Diana',
        lastName: 'Rodriguez',
      },
    ],
  },
  charts: {
    march: 210,
    visits: [
      { day: 'Mon', web: 1200, ios: 640, android: 520 },
      { day: 'Tue', web: 1350, ios: 700, android: 610 },
      { day: 'Wed', web: 1280, ios: 720, android: 590 },
      { day: 'Thu', web: 1500, ios: 810, android: 690 },
      { day: 'Fri', web: 1620, ios: 900, android: 760 },
      { day: 'Sat', web: 980, ios: 1100, android: 940 },
      { day: 'Sun', web: 870, ios: 1050, android: 900 },
    ],
  },
  cards: {
    showFooter: true,
    products: [
      {
        name: 'Hiking boots',
        price: '\u20ac129',
        description: 'Waterproof leather boots with a grippy sole.',
        image:
          'data:image/svg+xml,%3Csvg%20xmlns%3D%22http%3A%2F%2Fwww.w3.org%2F2000%2Fsvg%22%20width%3D%22300%22%20height%3D%22200%22%20viewBox%3D%220%200%20300%20200%22%20preserveAspectRatio%3D%22none%22%3E%3Crect%20width%3D%22300%22%20height%3D%22200%22%20fill%3D%22%239fd3f5%22%2F%3E%3Ccircle%20cx%3D%22150%22%20cy%3D%2280%22%20r%3D%2228%22%20fill%3D%22%23ffd54a%22%2F%3E%3Cpath%20d%3D%22M0%20140%20L65%2090%20L118%20135%20L175%2075%20L250%20140%20L300%20105%20L300%20200%20L0%20200%20Z%22%20fill%3D%22%234f7d5c%22%2F%3E%3C%2Fsvg%3E',
      },
      {
        name: 'Trail tent',
        price: '\u20ac249',
        description: 'A two-person tent that packs to the size of a loaf of bread.',
        image:
          'data:image/svg+xml,%3Csvg%20xmlns%3D%22http%3A%2F%2Fwww.w3.org%2F2000%2Fsvg%22%20width%3D%22300%22%20height%3D%22200%22%20viewBox%3D%220%200%20300%20200%22%20preserveAspectRatio%3D%22none%22%3E%3Crect%20width%3D%22300%22%20height%3D%22200%22%20fill%3D%22%23f5d29f%22%2F%3E%3Ccircle%20cx%3D%22150%22%20cy%3D%2280%22%20r%3D%2228%22%20fill%3D%22%23ffd54a%22%2F%3E%3Cpath%20d%3D%22M0%20140%20L65%2090%20L118%20135%20L175%2075%20L250%20140%20L300%20105%20L300%20200%20L0%20200%20Z%22%20fill%3D%22%237d5c4f%22%2F%3E%3C%2Fsvg%3E',
      },
      {
        name: 'Water filter',
        price: '\u20ac39',
        description: 'Filters a litre in a minute.',
        image:
          'data:image/svg+xml,%3Csvg%20xmlns%3D%22http%3A%2F%2Fwww.w3.org%2F2000%2Fsvg%22%20width%3D%22300%22%20height%3D%22200%22%20viewBox%3D%220%200%20300%20200%22%20preserveAspectRatio%3D%22none%22%3E%3Crect%20width%3D%22300%22%20height%3D%22200%22%20fill%3D%22%23c7f0e8%22%2F%3E%3Ccircle%20cx%3D%22150%22%20cy%3D%2280%22%20r%3D%2228%22%20fill%3D%22%23ffd54a%22%2F%3E%3Cpath%20d%3D%22M0%20140%20L65%2090%20L118%20135%20L175%2075%20L250%20140%20L300%20105%20L300%20200%20L0%20200%20Z%22%20fill%3D%22%232f6f62%22%2F%3E%3C%2Fsvg%3E',
      },
    ],
  },
  tags: {
    basic: ['hello', 'world'],
    withIcon: [],
    duplicates: ['vip', 'vip'],
    limited: [],
    scrollable: [
      'design',
      'product',
      'engineering',
      'research',
      'marketing',
      'analytics',
      'operations',
      'support',
      'finance',
      'legal',
      'people',
    ],
    validated: ['design', 'product'],
    disabled: ['read', 'only'],
    readonly: ['frozen'],
  },
};

/**
 * i18next Resource Bundle
 */
const resources = {};

export const kitchenSink: Example = {
  data,
  form: resolveChunkRefsSync(kitchenSinkJson, chunks) as unknown as Form<string>,
  resources,
};
