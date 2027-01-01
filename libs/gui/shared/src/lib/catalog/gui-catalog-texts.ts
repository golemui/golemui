import type { AppFormatTexts, AppWidgetText } from '@golemui/apps/agent';
import type { GolemWidget } from '../widgets.js';
import { guiExampleApp } from './gui-example-app.js';
import { guiMinorProps } from './gui-minor-props.js';
import { guiValidatorTexts } from './gui-validator-texts.js';

// Each sentence says when to use the type, or a fact that the shapes of its props do not say. The
// spec checks the form of the sentences and the values in them. No spec can check the other facts,
// so check a new sentence in the code of the widget, and in its schema when the schema has the fact.
const widgetTexts: { readonly [widgetType in GolemWidget]: AppWidgetText } = {
  calendar: {
    description: 'One date, from months on the page: `"2027-03-01"`. `minDate` has the same form.',
    minorProps: guiMinorProps.calendar,
  },
  dateTimeCalendar: {
    description:
      'One date and time, from months on the page: `"2027-03-01T09:30:00"`. `minDate` is a day, such as `"2027-03-01"`, and `minTime` holds for each day. `minuteStep` is 30 by default. In `disabledTimeRanges`, day 0 of `weekdays` is Sunday.',
    minorProps: guiMinorProps.dateTimeCalendar,
  },
  checkbox: {
    description: 'One question with yes or no. It is empty before the first click.',
  },
  checkboxGroup: {
    description:
      'Several choices from a few, all visible. An object in `options` is `{"label":"Open","value":"open"}`.',
  },
  currency: {
    description:
      'An amount of money: `12.5`. `change` comes at each character. Write the code in `currency`, such as `EUR` (default `USD`).',
  },
  dateInput: {
    description:
      'One date that the user types, such as a birthday: `"1990-05-31"`. `minDate` has the same form.',
    minorProps: guiMinorProps.dateInput,
  },
  datePicker: {
    description:
      'One date, typed or from a popup: `"2027-03-01"`. The usual input for a date. `minDate` has the same form.',
    minorProps: guiMinorProps.datePicker,
  },
  dateTimeInput: {
    description:
      'One date and time that the user types: `"2027-03-01T09:30:00"`. `minDate` is a day, such as `"2027-03-01"`, and `minTime` holds for each day.',
    minorProps: guiMinorProps.dateTimeInput,
  },
  dateTimePicker: {
    description:
      'One date and time, typed or from a popup: `"2027-03-01T09:30:00"`. `minDate` is a day, such as `"2027-03-01"`, and `minTime` holds for each day. `minuteStep` is 30 by default in the popup. In `disabledTimeRanges`, day 0 of `weekdays` is Sunday.',
    minorProps: guiMinorProps.dateTimePicker,
  },
  dropdown: {
    description:
      'One choice from many, with a search. The user can empty it. A value that no item has shows with no label. An object in `items` is `{"label":"Ada","value":"c1"}`, or `labelField` and `valueField` name its keys.',
    events: {
      filter:
        '`$event.detail` is the text that the user typed. It is empty after a pick, and when the user leaves. With a handler for it, the widget does not search, so `items` must have only the items that match. No event comes when the page opens, so a saved value that is not in `items` shows with no label.',
    },
    minorProps: guiMinorProps.dropdown,
  },
  fileUpload: {
    description:
      'One file. `maxSize` is in bytes. `accept` is `[".pdf","image/*"]`. Without a `validator` of type `file`, the user can submit while the file uploads.',
    minorProps: guiMinorProps.fileUpload,
  },
  list: {
    description:
      'One choice from many, in a box that scrolls. Empty at first, and the user cannot empty it again. An object in `items` is `{"label":"Ada","value":"c1"}`.',
  },
  markdown: {
    description:
      'A long text with headings, lists and links. The value is Markdown. `change` comes at each character.',
    minorProps: guiMinorProps.markdown,
  },
  multiDropdown: {
    description:
      'Several choices from many, with a search. An object in `items` is `{"label":"Ada","value":"c1"}`.',
    events: {
      filter:
        '`$event.detail` is the text that the user typed. With a handler for this event, the widget does not search, so `items` must have the items that match the text, and the items of the selected values, or these show with no label. No `filter` event comes when the page opens.',
    },
    minorProps: guiMinorProps.multiDropdown,
  },
  multiFileUpload: {
    description:
      'Several files. `maxSize` is in bytes, for each file. Without a `validator` of type `files`, the user can submit while the files upload.',
    minorProps: guiMinorProps.multiFileUpload,
  },
  multiList: {
    description:
      'Several choices from many, in a box that scrolls. An object in `items` is `{"label":"Ada","value":"c1"}`.',
  },
  number: {
    description:
      'An amount that the user types. `change` comes at each character. The props `minimum` and `maximum` do not check it, so write the limits into `validator` too.',
  },
  otp: {
    description:
      'A code with digits from a message: `"123456"`. `change` comes at each digit. `exactLength` in `validator` is the number of boxes. Without it, there are 6, and a code with too few digits passes. The `groups` must add up to the number of boxes.',
  },
  password: {
    description:
      'A secret text, for example for a login. A button shows and hides it. `change` comes at each character.',
    minorProps: guiMinorProps.password,
  },
  radiogroup: {
    description:
      'One choice from a few, all visible. Empty at first, and the user cannot empty it again. An object in `options` is `{"label":"Open","value":"open"}`.',
  },
  multiRangeCalendar: {
    description:
      'Several date ranges, from months on the page: `[{"start":"2027-03-01","end":"2027-03-05"}]`. A range of one day has no `end`. Touching ranges become one.',
    minorProps: guiMinorProps.multiRangeCalendar,
  },
  multiRangeDateInput: {
    description:
      'Several date ranges that the user types: `[{"start":"2027-03-01","end":"2027-03-05"}]`. A range of one day has no `end`. Touching ranges become one.',
    minorProps: guiMinorProps.multiRangeDateInput,
  },
  multiRangeDatePicker: {
    description:
      'Several date ranges, typed or from a popup: `[{"start":"2027-03-01","end":"2027-03-05"}]`. A range of one day has no `end`. Touching ranges become one.',
    minorProps: guiMinorProps.multiRangeDatePicker,
  },
  multiRangeDateTimeInput: {
    description:
      'Several date and time ranges that the user types: `[{"start":"2027-03-01T09:00:00","end":"2027-03-02T17:30:00"}]`. Touching ranges become one.',
    minorProps: guiMinorProps.multiRangeDateTimeInput,
  },
  multiRangeDateTimeCalendar: {
    description:
      'Several date and time ranges, from months on the page: `[{"start":"2027-03-01T09:00:00","end":"2027-03-02T17:30:00"}]`. `minuteStep` is 30 by default. Touching ranges become one.',
    minorProps: guiMinorProps.multiRangeDateTimeCalendar,
  },
  multiRangeDateTimePicker: {
    description:
      'Several date and time ranges, typed or from a popup: `[{"start":"2027-03-01T09:00:00","end":"2027-03-02T17:30:00"}]`. `minuteStep` is 30 by default in the popup. Touching ranges become one.',
    minorProps: guiMinorProps.multiRangeDateTimePicker,
  },
  rangeCalendar: {
    description:
      'One date range, from months on the page: `{"start":"2027-03-01","end":"2027-03-05"}`.',
    minorProps: guiMinorProps.rangeCalendar,
  },
  rangeDateInput: {
    description: 'One date range that the user types: `{"start":"2027-03-01","end":"2027-03-05"}`.',
    minorProps: guiMinorProps.rangeDateInput,
  },
  rangeDatePicker: {
    description:
      'One date range, typed or from a popup, such as a holiday: `{"start":"2027-03-01","end":"2027-03-05"}`.',
    minorProps: guiMinorProps.rangeDatePicker,
  },
  rangeDateTimeInput: {
    description:
      'One date and time range that the user types: `{"start":"2027-03-01T09:00:00","end":"2027-03-02T17:30:00"}`.',
    minorProps: guiMinorProps.rangeDateTimeInput,
  },
  rangeDateTimeCalendar: {
    description:
      'One date and time range, from months on the page: `{"start":"2027-03-01T09:00:00","end":"2027-03-02T17:30:00"}`. `minuteStep` is 30 by default.',
    minorProps: guiMinorProps.rangeDateTimeCalendar,
  },
  rangeDateTimePicker: {
    description:
      'One date and time range, typed or from a popup: `{"start":"2027-03-01T09:00:00","end":"2027-03-02T17:30:00"}`. `minuteStep` is 30 by default in the popup.',
    minorProps: guiMinorProps.rangeDateTimePicker,
  },
  rangeSlider: {
    description:
      'A lowest and a highest value, such as prices: `{"start":10,"end":50}`. Empty at first. Give `minimum` and `maximum` together. With neither, the line is 0 to 100.',
    minorProps: guiMinorProps.rangeSlider,
  },
  rangeTimeInput: {
    description:
      'One time range of a day that the user types: `{"start":"09:00:00","end":"17:30:00"}`. It cannot go over midnight.',
    minorProps: guiMinorProps.rangeTimeInput,
  },
  rangeTimePicker: {
    description:
      'One time range of a day from a popup: `{"start":"09:00:00","end":"17:30:00"}`. It cannot go over midnight. `minuteStep` is 30 by default.',
    minorProps: guiMinorProps.rangeTimePicker,
  },
  multiRangeTimeInput: {
    description:
      'Several time ranges of a day that the user types: `[{"start":"09:00:00","end":"17:30:00"}]`. None goes over midnight. Touching ranges become one.',
    minorProps: guiMinorProps.multiRangeTimeInput,
  },
  multiRangeTimePicker: {
    description:
      'Several time ranges of a day from a popup: `[{"start":"09:00:00","end":"17:30:00"}]`. None goes over midnight. `minuteStep` is 30 by default. Touching ranges become one.',
    minorProps: guiMinorProps.multiRangeTimePicker,
  },
  rating: {
    description: 'A score with stars. `maximum` of `validator` is the number of stars (default 5).',
  },
  repeater: {
    description:
      'A list that the user edits row by row. `title` shows above each row with its number. With `readonly` or `disabled`, the user cannot add or remove a row, but can still edit the rows.',
    example: {
      kind: 'input',
      type: 'repeater',
      path: 'contacts',
      label: 'Contacts',
      props: {
        addLabel: 'Add contact',
        template: {
          kind: 'layout',
          type: 'grid',
          uid: 'contact',
          children: [
            { kind: 'input', type: 'textinput', path: 'contacts.items.name', label: 'Name' },
          ],
        },
      },
    },
  },
  select: {
    description:
      'One choice from a few in a list that opens. Empty at first, and the user cannot empty it again. When `options` has items, a value that is not in it stops the submit. An object in `options` is `{"label":"Open","value":"open"}`.',
    minorProps: guiMinorProps.select,
  },
  slider: {
    description:
      'An amount on a line, when the exact value is not important. It is empty at first. Give `minimum` and `maximum` together. With neither, the line is 0 to 100.',
  },
  tags: {
    description:
      'Several short texts that the user types: `["red","blue"]`. The default of `separators` is `["Enter",",","Tab","blur"]`, and your list replaces it.',
    minorProps: guiMinorProps.tags,
  },
  textarea: {
    description:
      'A text with several lines. It counts the characters when `validator` has `maxLength`. `change` comes at each character.',
  },
  textinput: {
    description:
      'One line of text, such as a name or an email. `change` comes at each character. `autocomplete` is a word of HTML, such as `email`.',
  },
  timeInput: {
    description: 'One time of a day that the user types: `"09:30:00"`.',
    minorProps: guiMinorProps.timeInput,
  },
  timePicker: {
    description:
      'One time of a day from a popup: `"09:30:00"`. `minuteStep` is 30 by default. With `allowCustomTime`, the user can also type it.',
    minorProps: guiMinorProps.timePicker,
  },
  toggle: {
    description: 'One setting that is on or off. It is empty before the first click.',
  },
  accordion: {
    description:
      'Parts that open and close. A section shows the child with the same `uid`. A child with no section never shows, and no check finds it. `defaultOpen` is `{"address":true}` to open `address` at first. Inputs of a closed section are checked and sent too.',
    events: {
      change:
        '`$event.detail` is an object with the `uid` of sections as keys: `true` for an open one, `false` for a closed one. A section that the user did not touch has a key only when `defaultOpen` names it.',
    },
  },
  card: {
    description:
      'A box for one thing, such as a product. `media`, `body` and `footer` are each the `uid` of one child. A child that none of them names never shows, and no check finds it.',
  },
  grid: {
    description:
      'Its children stand below each other, or side by side in `columns`. With `"direction":"row"`, they share one line by `size`, or keep their own width with `"justify":"end"`. In a narrow place, such as a phone, they always stand below each other.',
  },
  sidebar: {
    description:
      'The first child is the side, such as a navigation, and the second one is the main part. On a small screen, a button opens the side.',
    events: {
      change:
        '`$event.detail.open` is `true` when the side opens, and `false` when it closes. The side opens only while the widget is narrower than 768 pixels. In a wider widget, the side is always visible.',
    },
  },
  tabs: {
    description:
      'Parts of a page, one visible at a time. A tab shows the child with the same `uid`. A child with no tab never shows, and no check finds it. `defaultOpen` is the `uid` of the tab to open at first. Inputs of a closed tab are checked and sent too.',
    events: { change: '`$event.detail` is the `uid` of the tab that the user opened.' },
  },
  alert: {
    description:
      'A message in a box. It is always visible, so the message of a failed load needs an `include`.',
  },
  badge: {
    description:
      'A short text with a color, such as a status. A screen reader does not read the color, so the text must say the meaning.',
  },
  chart: {
    description:
      'Numbers as a picture. `x` and each `key` must be keys of the rows, and no check finds a wrong one. The values of a series are numbers. A `pie` draws one series.',
    events: {
      click:
        '`$event.detail.row` is the data of the row, `$event.detail.index` is its number from 0, and `$event.detail.key` is the `key` of the series.',
    },
  },
  image: {
    description:
      'A picture, as wide as its place. `alt` says what it shows, and it is an empty text for a decoration.',
  },
  markdownText: {
    description: 'A text to read with headings, lists and links, in Markdown.',
  },
  progress: {
    description:
      'How much of a task is done. `max` is 100 by default. With no `value`, it only says that the task runs.',
  },
  spinner: {
    description:
      'A sign that data loads. It is always visible, so give it an `include`. Only a screen reader reads `label`.',
  },
  table: {
    description:
      'Records, one in each row. The `key` of a column must be a key of the rows, not a path such as `customer.name`. No check finds a wrong one. A cell shows only text. `date` shows no time, `dateTime` does. `emptyMessage` also shows while the rows load.',
    events: {
      click:
        '`$event.detail.row` is the data of the row, and `$event.detail.index` is its number from 0. `$event.row` is another thing: the place of a row in a repeater, and not its data.',
    },
  },
  typography: {
    description:
      'A heading or a text to read, with no Markdown. The main heading of a page has the `variant` `h1` (default `body`).',
  },
  button: {
    description:
      'Runs what `on.click` names, and checks no input. With `"actionType":"submit"`, it submits the page. Without a `label`, give it an `ariaLabel`. `icon` is a name of Material Icons, such as `delete`.',
  },
  link: {
    description:
      'Goes to an address. A page of the app is `"href":"/customers/42"`. Another server needs the full address, such as `https://example.com`.',
    events: {
      click:
        '`$event.detail.href` is the address. The app can add a part in front of it, so read `$event.widget.uid` to know which link it was. The address opens by itself, and a handler cannot stop it.',
    },
  },
  menuButton: {
    description:
      'One button for several commands, such as the ones for a record. Each command needs its own `value`.',
    events: {
      click: '`$event.detail.value` is the `value` of the item. Nothing else names the item.',
    },
  },
  breadcrumb: {
    description:
      'The way to the open page, which is the last item. The user can pick the other ones, and what `on.click` names must open their page.',
    events: {
      click: '`$event.detail.value` is the `value` of the item.',
    },
  },
  menu: {
    description:
      'The pages of an app. `current` is the `value` of the open page. An item with `items` is only a group. For each other item, what `on.click` names must open the page.',
    events: {
      click:
        '`$event.detail.value` is the `value` of the item. An item with `items` sends nothing.',
    },
  },
};

/**
 * What `guiCatalog` does not say about the gui widgets, in words for a language model: when to use
 * each widget type, what `$event.detail` holds, the rules of each validator type, and an example
 * app. An example of a widget type is there only where the shapes of the props are not enough.
 *
 * @example
 * const { description, events } = guiCatalogTexts.widgets?.['table'] ?? {};
 */
export const guiCatalogTexts: AppFormatTexts = {
  widgets: widgetTexts,
  validators: guiValidatorTexts,
  exampleApp: guiExampleApp,
};
