// ─── Web components ───

export { GuiAccordion, GuiAccordionEvents } from './lib/components/accordion.js';
export { GuiAccordionItem, GuiAccordionItemEvents } from './lib/components/accordion-item.js';
export { GuiAlert, type GuiAlertVariant } from './lib/components/alert.js';
export { GuiBadge, type GuiBadgeVariant } from './lib/components/badge.js';
export { GuiBreadcrumb, GuiBreadcrumbEvents } from './lib/components/breadcrumb.js';
export { GuiButton } from './lib/components/button.js';
export { GuiCalendar, GuiCalendarEvents } from './lib/components/calendar.js';
export type { CalendarDay } from './lib/components/calendar.js';
export { GuiChart, GuiChartEvents, type GuiChartRatio } from './lib/components/chart.js';
export { GuiCheckbox, GuiCheckboxEvents } from './lib/components/checkbox.js';
export { GuiCheckboxGroup, GuiCheckboxGroupEvents } from './lib/components/checkbox-group.js';
export type { GuiCheckboxGroupProps } from './lib/components/checkbox-group.js';
export type { GuiCheckboxProps } from './lib/components/checkbox.js';
export { GuiCurrency, GuiCurrencyEvents } from './lib/components/currency.js';
export type { GuiCurrencyProps } from './lib/components/currency.js';
export { GuiDate, GuiDateEvents } from './lib/components/date-input.js';
export type { GuiDateProps } from './lib/components/date-input.js';
export { GuiDatePicker, GuiDatePickerEvents } from './lib/components/date-picker.js';
export { GuiDateTime, GuiDateTimeEvents } from './lib/components/date-time-input.js';
export type { GuiDateTimeProps } from './lib/components/date-time-input.js';
export {
  GuiDateTimeCalendar,
  GuiDateTimeCalendarEvents,
} from './lib/components/date-time-calendar.js';
export { GuiDateTimePicker, GuiDateTimePickerEvents } from './lib/components/date-time-picker.js';
export { GuiDialog, GuiDialogEvents, type GuiDialogPlacement } from './lib/components/dialog.js';
export { GuiDropdown, GuiDropdownEvents } from './lib/components/dropdown.js';
export type { GuiFilterEventDetail } from './lib/components/dropdown.js';
export { GuiErrors } from './lib/components/errors.js';
export { GuiLabel } from './lib/components/label.js';
export { GuiLink } from './lib/components/link.js';
export type { GuiLinkTarget, GuiLinkVariant } from './lib/components/link.js';
export { GuiList, GuiListEvents } from './lib/components/list.js';
export {
  createListItemMapper,
  isListItem,
  isListItemValue,
  isProtoListItem,
  updateListItems,
} from './lib/components/list-items.js';
export type { ListItemValue } from './lib/components/list-items.js';
export { GuiFileUpload, GuiFileUploadEvents } from './lib/components/file-upload.js';
export type { GuiFileUploadProps } from './lib/components/file-upload.js';
export { matchesAccept } from './lib/utils/file-upload.js';
export { GuiMarkdown, GuiMarkdownEvents } from './lib/components/markdown.js';
export type { GuiMarkdownProps } from './lib/components/markdown.js';
export { GuiMarkdownText } from './lib/components/markdown-text.js';
export { GuiMenu, GuiMenuEvents } from './lib/components/menu.js';
export { GuiSidebar, GuiSidebarEvents } from './lib/components/sidebar.js';
export type {
  GuiCollapseEventDetail,
  GuiSidebarSide,
  GuiSidebarSideSize,
} from './lib/components/sidebar.js';
export type { GuiMenuOrientation, GuiMenuToggleEventDetail } from './lib/components/menu.js';
export { GuiMenuButton, GuiMenuButtonEvents } from './lib/components/menu-button.js';
export { GuiMultiDropdown, GuiMultiDropdownEvents } from './lib/components/multi-dropdown.js';
export {
  GuiMultiFileUpload,
  GuiMultiFileUploadEvents,
} from './lib/components/multi-file-upload.js';
export { GuiMultiList, GuiMultiListEvents } from './lib/components/multi-list.js';
export {
  GuiMultiSelectTrigger,
  GuiMultiSelectTriggerEvents,
} from './lib/components/multi-select-trigger.js';
export { GuiNumber, GuiNumberEvents } from './lib/components/number.js';
export type { GuiNumberProps } from './lib/components/number.js';
export {
  createOptionMapper,
  inferOptionValue,
  isOptionValue,
  isProtoOption,
  updateOptions,
} from './lib/components/one-of.js';
export { GuiOtp, GuiOtpEvents } from './lib/components/otp.js';
export { GuiPassword, GuiPasswordEvents } from './lib/components/password.js';
export type { GuiPasswordProps } from './lib/components/password.js';
export { GuiPills, GuiPillsEvents } from './lib/components/pills.js';
export type {
  GuiPillItem,
  GuiPillEventDetail,
  GuiPillExitEventDetail,
  GuiPillKeydownEventDetail,
  GuiPillsDropdownEventDetail,
} from './lib/components/pills.js';
export { GuiPopover, GuiPopoverEvents, type GuiPlacement } from './lib/components/popover.js';
export { GuiProgress } from './lib/components/progress.js';
export { GuiRadiogroup, GuiRadiogroupEvents } from './lib/components/radiogroup.js';
export type { GuiRadiogroupAppearance, GuiRadiogroupProps } from './lib/components/radiogroup.js';
export { GuiRangeSlider, GuiRangeSliderEvents } from './lib/components/range-slider.js';
export { GuiRating, GuiRatingEvents } from './lib/components/rating.js';
export { GuiSlider, GuiSliderEvents } from './lib/components/slider.js';
export type { GuiSliderMark, GuiSliderRange, GuiSliderValuePlacement } from './lib/utils/slider.js';
export { GuiSpinner } from './lib/components/spinner.js';
export { GuiTable, GuiTableEvents } from './lib/components/table.js';
export {
  GuiMultiRangeCalendar,
  GuiMultiRangeCalendarEvents,
} from './lib/components/multi-range-calendar.js';
export type { MultiRangeCalendarDay } from './lib/components/multi-range-calendar.js';

export {
  GuiMultiRangeDateInput,
  GuiMultiRangeDateInputEvents,
} from './lib/components/multi-range-date-input.js';
export type { GuiMultiRangeDateInputProps } from './lib/components/multi-range-date-input.js';
export {
  GuiMultiRangeDateTimeInput,
  GuiMultiRangeDateTimeInputEvents,
} from './lib/components/multi-range-date-time-input.js';
export type { GuiMultiRangeDateTimeInputProps } from './lib/components/multi-range-date-time-input.js';
export {
  GuiMultiRangeDateTimeCalendar,
  GuiMultiRangeDateTimeCalendarEvents,
} from './lib/components/multi-range-date-time-calendar.js';
export {
  GuiMultiRangeDateTimePicker,
  GuiMultiRangeDateTimePickerEvents,
} from './lib/components/multi-range-date-time-picker.js';
export {
  GuiMultiRangeTimeInput,
  GuiMultiRangeTimeInputEvents,
} from './lib/components/multi-range-time-input.js';
export type { GuiMultiRangeTimeInputProps } from './lib/components/multi-range-time-input.js';
export {
  GuiMultiRangeDatePicker,
  GuiMultiRangeDatePickerEvents,
} from './lib/components/multi-range-date-picker.js';
export {
  GuiMultiRangeTimePicker,
  GuiMultiRangeTimePickerEvents,
} from './lib/components/multi-range-time-picker.js';
export { GuiRangeCalendar, GuiRangeCalendarEvents } from './lib/components/range-calendar.js';
export { GuiRangeDateInput, GuiRangeDateInputEvents } from './lib/components/range-date-input.js';
export type { GuiRangeDateInputProps } from './lib/components/range-date-input.js';
export {
  GuiRangeDatePicker,
  GuiRangeDatePickerEvents,
} from './lib/components/range-date-picker.js';
export { GuiRangeTimeInput, GuiRangeTimeInputEvents } from './lib/components/range-time-input.js';
export type { GuiRangeTimeInputProps } from './lib/components/range-time-input.js';
export {
  GuiRangeTimePicker,
  GuiRangeTimePickerEvents,
} from './lib/components/range-time-picker.js';
export {
  GuiRangeDateTimeCalendar,
  GuiRangeDateTimeCalendarEvents,
} from './lib/components/range-date-time-calendar.js';
export {
  GuiRangeDateTimeInput,
  GuiRangeDateTimeInputEvents,
} from './lib/components/range-date-time-input.js';
export type { GuiRangeDateTimeInputProps } from './lib/components/range-date-time-input.js';
export {
  GuiRangeDateTimePicker,
  GuiRangeDateTimePickerEvents,
} from './lib/components/range-date-time-picker.js';
export { GuiSelect, GuiSelectEvents } from './lib/components/select.js';
export type { GuiSelectProps } from './lib/components/select.js';
export { GuiTab } from './lib/components/tab.js';
export { GuiTabList } from './lib/components/tab-list.js';
export { GuiTabPanel } from './lib/components/tab-panel.js';
export { GuiTabs, GuiTabsEvents, type GuiTabChangeEventDetail } from './lib/components/tabs.js';
export { GuiTags, GuiTagsEvents } from './lib/components/tags.js';
export type { GuiTagsProps } from './lib/components/tags.js';
export { GuiTextarea, GuiTextareaEvents } from './lib/components/textarea.js';
export type { GuiTextareaProps } from './lib/components/textarea.js';
export { GuiTextinput, GuiTextinputEvents } from './lib/components/textinput.js';
export type { GuiTextinputProps } from './lib/components/textinput.js';
export { GuiTime, GuiTimeEvents } from './lib/components/time-input.js';
export type { GuiTimeProps } from './lib/components/time-input.js';
export { GuiTimeList, GuiTimeListEvents } from './lib/components/time-list.js';
export { GuiTimePicker, GuiTimePickerEvents } from './lib/components/time-picker.js';
export { GuiToggle, GuiToggleEvents } from './lib/components/toggle.js';
export {
  GuiToaster,
  GuiToasterEvents,
  toast,
  type GuiDismissEventDetail,
  type GuiDismissReason,
  type GuiToasterPlacement,
  type GuiToastHandle,
  type GuiToastOptions,
  type GuiToastVariant,
} from './lib/components/toast.js';
export { GuiTooltip, GuiTooltipEvents, type GuiTooltipType } from './lib/components/tooltip.js';
export type { GuiToggleProps } from './lib/components/toggle.js';
export { weekInfoData } from './lib/utils/week-info.js';
export type { WeekInfo } from './lib/utils/week-info.js';

// ─── Value and service types ───

export type {
  CompleteDateRange,
  DateRange,
  DateTimeRange,
  DisabledTimeRange,
  FileItem,
  FileStatus,
  GuiVisibleItem,
  ListItem,
  ListItemInput,
  MarkdownParser,
  Option,
  OptionInput,
  OptionValue,
  SanitizedHtml,
  TimeRange,
  UploadService,
} from './lib/types.js';
export type {
  GuiItemRenderContext,
  GuiItemRenderer,
  GuiItemState,
} from './lib/utils/item-content.js';

// ─── Charts: the contract of the renderer the host writes ───

export type {
  ChartCell,
  ChartContext,
  ChartHandle,
  ChartPick,
  ChartRenderer,
  ChartRendererSource,
  ChartRow,
  ChartSelectDetail,
  ChartSeries,
  ChartSpec,
  ChartType,
} from './lib/chart/types.js';

// ─── Messages ───

export { configureMessages, DEFAULT_MESSAGES } from './lib/utils/messages.js';
export type { GuiMessageKey, GuiMessageParams, GuiTranslate } from './lib/utils/messages.js';

// ─── Server rendering ───
//
// The browser side. The server side, renderTemplate, is in @golemui/gui-components/ssr.

export { resumeServerRendered } from '@golemui/lit-utils';

// ─── Events ───

export type {
  GuiActionEventDetail,
  GuiEventMap,
  GuiEventType,
  GuiInputErrorEventDetail,
  GuiToggleEventDetail,
  GuiValueEvent,
  GuiValueEventDetail,
  RowPickDetail,
} from './lib/utils/events.js';

// ─── Controllers ───

export { GUIAriaController } from './lib/controllers/aria.controller.js';
