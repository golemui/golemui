import { html, nothing, type PropertyValues, type TemplateResult } from 'lit';
import { property, state } from 'lit/decorators.js';
import { booleanAttribute } from '../utils/converters.js';
import { safeDefine } from '@golemui/lit-utils';
import { classMap } from 'lit/directives/class-map.js';
import './time-picker.js';
import type { GuiTime } from './time-input.js';
import type { GuiTimePicker } from './time-picker.js';
import { GUIAriaController } from '../controllers/aria.controller.js';
import { GUICalendarKeyboardController } from '../controllers/calendar-keyboard.controller.js';
import { GUIFocusLeaveController } from '../controllers/focus-leave.controller.js';
import { GUIMonthNavigationController } from '../controllers/month-navigation.controller.js';
import {
  renderCalendarChrome,
  renderCalendarMonthPanel,
  renderCalendarPanelBody,
} from '../utils/calendar-templates.js';
import {
  getDayLabel,
  getFullDateLabel,
  isDateInVisibleMonths,
  isToday,
  parseISODateString,
  toISODateString,
} from '../utils/date.js';
import { buildMonthDays, computeDayStatus, focusTargetISO } from '../utils/day-status.js';
import { timeBoundsError } from '../utils/parts.js';
import {
  isTimeDisabled,
  parseISODateTimeString,
  resolveDisabledTimeRangesForDate,
  toISOTimeString,
  type HourFormat,
  type TimeRange,
} from '../utils/time.js';
import type { DateRange, DisabledTimeRange } from '../types.js';
import { boundsValidity, GuiFormControl, type GuiValidity } from '../gui-form-control.js';
import {
  dispatch,
  dispatchBlur,
  dispatchChange,
  dispatchInputError,
  dispatchValue,
  fires,
  stopPropagation,
  valueEvents,
  type GuiInputErrorEventDetail,
} from '../utils/events.js';
import { dateTimeValueBoundsError } from '../utils/date-time-bounds.js';
import { requiredName } from '../utils/messages.js';

export interface DateTimeCalendarDay {
  date: Date;
  dayLabel: string;
  isCurrentMonth: boolean;
  isToday: boolean;
  isSelected: boolean;
  isFocusable: boolean;
  isDisabled: boolean;
}

/**
 * A calendar with a time picker, to pick a date and a time.
 *
 * @fires gui-input - The user changed the value. `detail.value` is the new value.
 * @fires gui-change - The user picked a time for the chosen day. `detail.value` is the date-time.
 * @fires gui-blur - Focus left the control.
 * @fires gui-input-error - The element rejected what the user entered, such as an impossible date
 *   or a value out of bounds. `detail.message` is the error; show it through `errors`.
 * @fires gui-parts-change - The typed parts changed before they form a complete value, for a host
 *   that mirrors them.
 * @cssprop --gui-calendar-width - Width of one month.
 * @cssprop --gui-calendar-day-button-size - Size of each day.
 * @cssprop --gui-calendar-change-month-button-width - Width of the previous- and next-month
 *   buttons.
 * @cssprop --gui-calendar-change-month-button-height - Height of the previous- and next-month
 *   buttons.
 * @cssprop --gui-calendar-year-button-width - Width of each year in the year grid.
 * @cssprop --gui-calendar-year-button-height - Height of each year in the year grid.
 * @cssprop --gui-calendar-year-grid-height - Height of the year grid.
 * @cssprop --gui-calendar-time-grid-height - Height of the time grid.
 * @cssprop --gui-calendar-time-button-height - Height of each time in the grid.
 */
export class GuiDateTimeCalendar extends GuiFormControl {
  /**
   * Whether the element renders its hint. Elements that embed it turn it off and show the hint
   * themselves: `aria-describedby` still points at the hint by its id.
   */
  @property({ attribute: 'show-hint', converter: booleanAttribute }) showHint: boolean | undefined =
    true;
  /** BCP 47 locale for formatting and parsing, such as `en-US` or `es`. */
  @property({ type: String, attribute: 'locale-id' }) localeId: string | undefined = undefined;

  /** Icon class name of the previous-month button. */
  @property({ type: String, attribute: 'prev-month-icon' }) prevMonthIcon: string | undefined = '';
  /** Icon class name of the next-month button. */
  @property({ type: String, attribute: 'next-month-icon' }) nextMonthIcon: string | undefined = '';
  /** Accessible name of the previous-month button. An empty value keeps the default. */
  @property({ type: String, attribute: 'prev-month-aria-label' }) prevMonthAriaLabel:
    | string
    | undefined = undefined;
  /** Accessible name of the next-month button. An empty value keeps the default. */
  @property({ type: String, attribute: 'next-month-aria-label' }) nextMonthAriaLabel:
    | string
    | undefined = undefined;
  /** Accessible name of the button that opens the year grid. An empty value keeps the default. */
  @property({ type: String, attribute: 'select-year-aria-label' }) selectYearAriaLabel:
    | string
    | undefined = undefined;
  /** Accessible name of the year grid. An empty value keeps the default. */
  @property({ type: String, attribute: 'year-grid-aria-label' }) yearGridAriaLabel:
    | string
    | undefined = undefined;
  /** How day numbers are written. */
  @property({ type: String, attribute: 'day-format' }) dayFormat:
    | 'numeric'
    | '2-digit'
    | undefined = 'numeric';
  /** How weekday names are written in the header. */
  @property({ type: String, attribute: 'weekday-format' }) weekdayFormat:
    | 'short'
    | 'long'
    | 'narrow'
    | undefined = 'narrow';
  /** How the month is written in the header. */
  @property({ type: String, attribute: 'month-format' }) monthFormat:
    | 'numeric'
    | '2-digit'
    | 'long'
    | 'short'
    | 'narrow'
    | undefined = 'long';
  /** Earliest selectable date, as an ISO date (`YYYY-MM-DD`). */
  @property({ type: String, attribute: 'min-date' }) minDate: string | undefined = undefined;
  /** Latest selectable date, as an ISO date (`YYYY-MM-DD`). */
  @property({ type: String, attribute: 'max-date' }) maxDate: string | undefined = undefined;
  /** Dates that cannot be picked, as `{ start, end }` ISO date ranges. */
  @property({ type: Array, attribute: 'disabled-ranges' }) disabledRanges: DateRange[] | undefined =
    undefined;
  /** Number of months shown side by side. */
  @property({ type: Number, attribute: 'number-of-months' }) numberOfMonths: number | undefined = 1;

  /** The date and time, as an ISO date-time (`YYYY-MM-DDTHH:mm:ss`). */
  @property({ type: String }) value: string | undefined = undefined;

  /** 12- or 24-hour clock. Defaults to the locale's. */
  @property({ type: String, attribute: 'hour-format' }) hourFormat: HourFormat | undefined =
    undefined;
  /** Minutes between the times offered in the list. */
  @property({ type: Number, attribute: 'minute-step' }) minuteStep: number | undefined = undefined;
  /** Earliest selectable time, as an ISO time (`HH:mm:ss`). */
  @property({ type: String, attribute: 'min-time' }) minTime: string | undefined = undefined;
  /** Latest selectable time, as an ISO time (`HH:mm:ss`). */
  @property({ type: String, attribute: 'max-time' }) maxTime: string | undefined = undefined;
  /** Times that cannot be picked, optionally only on a date or on some weekdays. */
  @property({ type: Array, attribute: 'disabled-time-ranges' }) disabledTimeRanges:
    | DisabledTimeRange[]
    | undefined = undefined;
  /** Error for a time before `minTime`. */
  @property({ type: String, attribute: 'min-time-message' }) minTimeMessage: string | undefined =
    undefined;
  /** Error for a time after `maxTime`. */
  @property({ type: String, attribute: 'max-time-message' }) maxTimeMessage: string | undefined =
    undefined;
  /** Error for a time inside `disabledTimeRanges`. */
  @property({ type: String, attribute: 'disabled-time-range-message' }) disabledTimeRangeMessage:
    | string
    | undefined = undefined;
  /** Text shown when no time can be picked. */
  @property({ type: String, attribute: 'no-available-times-message' }) noAvailableTimesMessage:
    | string
    | undefined = undefined;
  /** Allows typing any time, not only picking one from the list. */
  @property({ attribute: 'allow-custom-time', converter: booleanAttribute }) allowCustomTime:
    | boolean
    | undefined = false;
  /** Label of the time. An empty value keeps the default. */
  @property({ type: String, attribute: 'time-label' }) timeLabel: string | undefined = undefined;
  /** Error when focus leaves a partly filled value. */
  @property({ type: String, attribute: 'incomplete-message' }) incompleteMessage:
    | string
    | undefined = undefined;
  /**
   * Host picker's working (uncommitted) date/time halves. They seed the
   * internal selection whenever no committed value exists, so a partial
   * selection survives the popover unmount/remount cycle. A committed `value`
   * always takes precedence.
   *
   * @internal
   */
  @property({ type: String, attribute: 'working-date' }) workingDate: string | undefined =
    undefined;
  /** @internal */
  @property({ type: String, attribute: 'working-time' }) workingTime: string | undefined =
    undefined;
  /**
   * Set by host pickers that run their own whole-widget focus-leave check:
   * moving focus from this calendar into the picker's input must not count as
   * leaving, so the embedded calendar skips its incomplete-on-leave handling
   * (the `gui-blur` re-dispatch still fires — hosts close the popover with it).
   *
   * @internal
   */
  @property({ attribute: 'defer-focus-leave', converter: booleanAttribute }) deferFocusLeave:
    | boolean
    | undefined = false;

  @state() private _selectedDate: string | undefined = undefined;
  @state() private _selectedTime: string | undefined = undefined;
  @state() private _timeGridOpen = false;

  private _internalValueChange = false;

  /**
   * Month/year navigation state and guards, shared with the other calendars.
   * The controller requests host updates on every state change.
   */
  private _nav = new GUIMonthNavigationController(this, {
    getMinDate: () => this.minDate,
    getMaxDate: () => this.maxDate,
    getNumberOfMonths: () => this.numberOfMonths,
    getDisabledRanges: () => this.disabledRanges,
    onYearSelectorToggled: () => this._keyboard.onYearGridToggled(),
  });

  protected ariaController: GUIAriaController<unknown, any> = new GUIAriaController(this, {
    getTargets: () => this.querySelectorAll(`.gui-calendar-input`),
    getState: () => ({
      domId: this.domId,
      templateData: {
        hint: this.hint,
        errors: this.errors,
        readonly: this.readOnly,
        disabled: this.disabled,
        touched: this.touched,
        required: this.required,
      },
    }),
  });

  private _keyboard = new GUICalendarKeyboardController(this, {
    canGoPrev: () => this._nav.canGoPrev(),
    canGoNext: () => this._nav.canGoNext(),
    goPrev: () => this._nav.prevMonth(),
    goNext: () => this._nav.nextMonth(),
    onActivateDay: (isoDate) => {
      const date = parseISODateString(isoDate);
      this.selectDate({
        date,
        dayLabel: getDayLabel(this.localeId, date),
        isCurrentMonth: true,
        isToday: isToday(date),
        isSelected: false,
        isFocusable: true,
        isDisabled: this.isDisabled(date),
      });
    },
    onSelectYear: (year) => this._nav.selectYear(year),
    onCloseYearGrid: () => this._nav.closeYearSelector(),
    isYearGridOpen: () => this._nav.yearSelectorOpen,
  });

  private _focusLeave = new GUIFocusLeaveController(this, {
    onLeave: () => {
      dispatchBlur(this);
      if (this.deferFocusLeave) return;
      this.reportIncompleteOnLeave();
    },
    settleBeforeSubmit: () => {
      if (!this.deferFocusLeave) {
        // An emptied part of the time clears the value, so it comes before the check of the value.
        this.querySelector<GuiTime>('gui-time')?.settleFocusedPart();
        this.reportIncompleteOnLeave();
      }
    },
  });

  /** The disabled time ranges in effect on the selected day. */
  private get resolvedTimeRanges(): TimeRange[] {
    return this._selectedDate
      ? resolveDisabledTimeRangesForDate(this.disabledTimeRanges, this._selectedDate)
      : [];
  }

  private get timePicker(): GuiTimePicker | null {
    return this.querySelector('gui-time-picker');
  }

  override createRenderRoot() {
    return this;
  }

  override connectedCallback() {
    super.connectedCallback();
    this.classList.add('gui-field');
  }

  /**
   * Derives the internal selection with a strict precedence: a committed
   * `value` wins, else the host's working halves, else cleared. Running the
   * same rule on every external change (value or working props) keeps a
   * remounted popover consistent and prevents a stale day surviving an
   * external value clear.
   */
  override willUpdate(changedProperties: PropertyValues): void {
    const valueChanged = changedProperties.has('value');
    const workingChanged =
      changedProperties.has('workingDate') || changedProperties.has('workingTime');
    if (!valueChanged && !workingChanged) return;
    if (this._internalValueChange) {
      this._internalValueChange = false;
      return;
    }

    if (this.value) {
      const date = parseISODateTimeString(this.value);
      if (!isNaN(date.getTime())) {
        this._selectedDate = toISODateString(date);
        this._selectedTime = toISOTimeString(date);
        this.navigateToDate(date);
      }
      return;
    }

    const prev = changedProperties.get('value') as string | null | undefined;
    const clearedFromCommitted = valueChanged && !!prev;
    if (!clearedFromCommitted && !workingChanged) return;

    this._selectedDate = this.workingDate || undefined;
    this._selectedTime = this.workingTime || undefined;
    if (this._selectedDate) {
      const date = parseISODateString(this._selectedDate);
      if (!isNaN(date.getTime())) this.navigateToDate(date);
    }
  }

  /**
   * Also drops a day or a time picked with no value yet, and closes the time list: the selection
   * follows the restored value, like a value set from outside.
   */
  override formResetCallback(): void {
    super.formResetCallback();
    const date = this.value ? parseISODateTimeString(this.value) : undefined;
    const valid = !!date && !isNaN(date.getTime());
    this._selectedDate = valid ? toISODateString(date) : undefined;
    this._selectedTime = valid ? toISOTimeString(date) : undefined;
    this.timePicker?.closeList();
  }

  private navigateToDate(date: Date): void {
    if (!isDateInVisibleMonths(date, this._nav.currentDate, this.numberOfMonths ?? 1)) {
      this._nav.currentDate = date;
    }
  }

  private setValueInternal(value: string | undefined) {
    this._internalValueChange = true;
    this.value = value;
  }

  /**
   * Reports a new value without committing it: only a deliberate time pick commits, see
   * {@link onTimePickerChange}, so a host picker keeps its popover open while the day changes.
   */
  private emitValue(value: string | null) {
    this._surfacedError = false;
    this._timeErrorRelayed = false;
    dispatchValue(this, value, { commit: false });
  }

  /**
   * A value outside the bounds, then a time typed in the time field that it cannot take yet, such
   * as an hour with no minutes, then `required`. A picked day keeps the time already chosen, even
   * when that time is not allowed on that day, and a typed custom time can be outside the bounds:
   * both are reported here, not only as `gui-input-error`.
   */
  protected override validate(): GuiValidity | null {
    // The date bounds are days: a time outside its bounds reports as a custom error.
    return (
      boundsValidity(
        dateTimeValueBoundsError(this.value, this),
        this.value?.slice(0, 10),
        this.minDate,
        this.maxDate,
      ) ??
      this.timeBadInput() ??
      super.validate()
    );
  }

  private timeBadInput(): GuiValidity | null {
    const badInput = this.timePicker?.querySelector<GuiTime>('gui-time')?.partsBadInput();
    return badInput ? { flags: { badInput: true }, message: badInput } : null;
  }

  /**
   * The parts of the time field changed, and with them {@link timeBadInput}. Caught on the way
   * down: the time picker stops the event at its field.
   */
  private onTimePartsChange = { handleEvent: () => this.requestUpdate(), capture: true };

  /** @internal */
  selectDate(day: DateTimeCalendarDay) {
    if (!day.isCurrentMonth || day.isDisabled || this.disabled || this.readOnly) return;

    const isoDate = toISODateString(day.date);
    if (isoDate === this._selectedDate) return;

    this._selectedDate = isoDate;

    if (this._selectedTime) {
      const isoTime = this._selectedTime;
      this.setValueInternal(`${isoDate}T${isoTime}`);
      this.emitValue(this.value as string);
      const error = this.timeErrorForDay(isoTime, isoDate);
      if (error) this.emitInputError(error);
      return;
    }

    this.emitPartsChange();
  }

  private commitTime(isoTime: string) {
    this._selectedTime = isoTime;
    this.setValueInternal(`${this._selectedDate}T${isoTime}`);
    this.emitValue(this.value as string);
  }

  private onTimePickerInput(event: CustomEvent) {
    event.stopPropagation();
    // The time picker took the time: an error it reported earlier no longer holds.
    this.clearTimeError();

    const time = event.detail.value as string | null;
    if (!time) {
      this._selectedTime = undefined;
      if (this.value) {
        this.setValueInternal(undefined);
        this.emitValue(null);
      }
      this.emitPartsChange();
      return;
    }

    // No day chosen yet: park the time as working state and live-sync it —
    // the pick is kept, not lost, and commits once a day arrives.
    if (!this._selectedDate) {
      this._selectedTime = time;
      this.emitPartsChange();
      return;
    }

    this.commitTime(time);
  }

  /**
   * A deliberate time pick (list pick or Enter) commits the date-time once a day is chosen. The
   * pick's value already arrived through {@link onTimePickerInput}.
   */
  private onTimePickerChange(event: CustomEvent) {
    event.stopPropagation();
    if (event.detail.value && this._selectedDate) {
      dispatchChange(this, this.value ?? null);
    }
  }

  /** The time picker's error is reported as the calendar's own. */
  private onTimePickerInputError(event: CustomEvent<GuiInputErrorEventDetail>) {
    stopPropagation(event);
    if (!event.detail.message) {
      this.clearTimeError();
      return;
    }
    this._timeErrorRelayed = true;
    this.emitInputError(event.detail.message);
  }

  /** Whether this calendar reports an error of the time picker, until it takes a time again. */
  private _timeErrorRelayed = false;

  private clearTimeError() {
    if (!this._timeErrorRelayed) return;
    this._timeErrorRelayed = false;
    this._surfacedError = false;
    dispatchInputError(this, '');
  }

  /** Live-syncs the working halves to a host picker (never wired by forms). */
  private emitPartsChange(): void {
    dispatch(this, 'gui-parts-change', {
      date: this._selectedDate ?? null,
      time: this._selectedTime ?? null,
    });
  }

  /** Whether a `gui-input-error` has been emitted and not yet cleared by a change. */
  private _surfacedError = false;

  private emitInputError(message: string): void {
    this._surfacedError = true;
    dispatchInputError(this, message);
  }

  /** The kept time checked against a day's bounds and disabled ranges. */
  private timeErrorForDay(isoTime: string, isoDate: string): string | null {
    const boundsError = timeBoundsError(isoTime, {
      minTime: this.minTime,
      maxTime: this.maxTime,
      minTimeMessage: this.minTimeMessage,
      maxTimeMessage: this.maxTimeMessage,
    });
    if (boundsError) return boundsError;

    const ranges = resolveDisabledTimeRangesForDate(this.disabledTimeRanges, isoDate);
    if (isTimeDisabled(isoTime, ranges)) {
      return requiredName('disabledTimeRange', this.disabledTimeRangeMessage);
    }
    return null;
  }

  /**
   * With no committed value, ANY selection state left behind — a day without
   * a time, a time without a day, or a half-typed time — is incomplete: the
   * value flips to null and the incomplete message
   * surfaces. A widget emptied again instead clears a message surfaced
   * earlier; a committed value reports nothing new.
   *
   * A half-typed time never reaches `_selectedTime` (partials never emit),
   * so the embedded input's parts are consulted directly — otherwise an
   * hour typed with no day picked would read as an empty widget.
   */
  private reportIncompleteOnLeave(): void {
    if (this.value) return;
    const leftBehind =
      !!this._selectedDate ||
      !!this._selectedTime ||
      this.querySelector<GuiTime>('gui-time')?.groupCompleteness() === 'partial';

    if (!leftBehind) {
      if (this._surfacedError) this.emitValue(null);
      return;
    }

    // An entry that shows its error has no value already, so a next submit changes nothing.
    if (!this._surfacedError) {
      this.emitValue(null);
    }
    this.emitInputError(requiredName('incompleteDateTime', this.incompleteMessage));
  }

  private onListToggle(event: CustomEvent<{ open: boolean }>) {
    event.stopPropagation();

    const { open } = event.detail;
    if (open && this.readOnly) {
      this.timePicker?.closeList();
      return;
    }

    this._timeGridOpen = open;
    if (open) this._nav.yearSelectorOpen = false;
  }

  /** Closes the embedded time picker before flipping the year grid. */
  private toggleYearSelector() {
    this.timePicker?.closeList();
    this._nav.toggleYearSelector();
  }

  override render() {
    return renderCalendarChrome({
      ids: this,
      label: this.label,
      hint: this.hint,
      showHint: this.showHint,
      errors: this.errors,
      touched: this.touched,
      required: this.required,
      disabled: this.disabled,
      numberOfMonths: this.numberOfMonths,
      localeId: this.localeId,
      currentDate: this._nav.currentDate,
      prevMonthIcon: this.prevMonthIcon,
      nextMonthIcon: this.nextMonthIcon,
      prevMonthAriaLabel: this.prevMonthAriaLabel,
      nextMonthAriaLabel: this.nextMonthAriaLabel,
      canGoPrev: this._nav.canGoPrev(),
      canGoNext: this._nav.canGoNext(),
      onPrevMonthClick: this._keyboard.onPrevMonthClick,
      onNextMonthClick: this._keyboard.onNextMonthClick,
      onFocusOut: this._focusLeave.onFocusOut,
      renderAboveCalendar: () => nothing,
      renderMonthPanel: (offset) =>
        renderCalendarMonthPanel({
          currentDate: this._nav.currentDate,
          offset,
          localeId: this.localeId,
          monthFormat: this.monthFormat,
          yearSelectorOpen: this._nav.yearSelectorOpen,
          selectYearAriaLabel: this.selectYearAriaLabel,
          disabled: this.disabled,
          onToggleYearSelector: () => this.toggleYearSelector(),
          renderBelowHeader: (o) => this.renderBelowHeader(o),
          renderPanelBody: (o) => this.renderPanelBody(o),
        }),
    });
  }

  /** The embedded time-picker row under the first panel's header. */
  private renderBelowHeader(offset: number): TemplateResult | typeof nothing {
    if (offset !== 0) return nothing;

    return html`
      <div class="gui-calendar__time-input-row">
        <gui-time-picker
          class="gui-time-picker gui-field"
          .uid=${`${this.uid}-time`}
          .idPrefix=${this.idPrefix}
          .label=${requiredName('time', this.timeLabel)}
          .showErrors=${false}
          .deferFocusLeave=${true}
          ?required=${this.required}
          ?disabled=${this.disabled}
          ?readonly=${this.readOnly}
          .allowCustomTime=${this.allowCustomTime}
          .value=${this._selectedTime}
          .localeId=${this.localeId}
          .hourFormat=${this.hourFormat}
          .minuteStep=${this.minuteStep}
          .minTime=${this.minTime}
          .maxTime=${this.maxTime}
          .disabledRanges=${this.resolvedTimeRanges}
          .columns=${4}
          .minTimeMessage=${this.minTimeMessage}
          .maxTimeMessage=${this.maxTimeMessage}
          .disabledRangeMessage=${this.disabledTimeRangeMessage}
          .noAvailableTimesMessage=${this.noAvailableTimesMessage}
          @gui-input=${this.onTimePickerInput}
          @gui-change=${this.onTimePickerChange}
          @gui-blur=${stopPropagation}
          @gui-input-error=${this.onTimePickerInputError}
          @gui-parts-change=${this.onTimePartsChange}
          @gui-list-toggle=${this.onListToggle}
        ></gui-time-picker>
      </div>
    `;
  }

  private renderPanelBody(offset: number): TemplateResult {
    // The picker's contained list occupies the panel body space while open
    if (this._timeGridOpen && !this._nav.yearSelectorOpen && offset === 0) {
      return html``;
    }
    return renderCalendarPanelBody({
      offset,
      yearSelectorOpen: this._nav.yearSelectorOpen,
      years: this._nav.yearList,
      currentYear: this._nav.currentDate.getFullYear(),
      onSelectYear: (year) => this._keyboard.selectYear(year),
      onYearKeydown: this._keyboard.handleYearKeydown,
      localeId: this.localeId,
      currentDate: this._nav.currentDate,
      yearGridAriaLabel: this.yearGridAriaLabel,
      weekdayFormat: this.weekdayFormat,
      disabled: this.disabled,
      getDays: (o) => this.getDaysInMonth(o),
      renderDay: (day) => this.renderDay(day),
    });
  }

  /** @internal */
  renderDay(day: DateTimeCalendarDay) {
    const classes = {
      'gui-calendar__day-button': true,
      today: day.isToday,
      selected: day.isSelected,
      disabled: day.isDisabled,
      'other-month': !day.isCurrentMonth,
    };

    return html`
      <button
        type="button"
        role="gridcell"
        class=${classMap(classes)}
        tabindex=${day.isFocusable && !this.disabled ? 0 : -1}
        ?disabled=${!day.isCurrentMonth || this.disabled}
        aria-disabled=${day.isCurrentMonth && day.isDisabled ? 'true' : nothing}
        aria-label=${getFullDateLabel(this.localeId, day.date)}
        aria-current=${day.isToday ? 'date' : nothing}
        data-date=${toISODateString(day.date)}
        @click=${() => this.selectDate(day)}
        @keydown=${(e: KeyboardEvent) => this._keyboard.handleDayKeydown(e)}
        aria-selected=${day.isSelected}
      >
        ${day.dayLabel}
      </button>
    `;
  }

  /** @internal */
  getDaysInMonth(offset: number): DateTimeCalendarDay[] {
    const selectedDate = this._selectedDate;

    // The selected day, else today: one tab stop.
    const focusDates = [...(selectedDate ? [parseISODateString(selectedDate)] : []), new Date()];
    const focusTarget = focusTargetISO(focusDates, this._nav.currentDate, this.numberOfMonths ?? 1);

    return buildMonthDays<DateTimeCalendarDay>({
      currentDate: this._nav.currentDate,
      offset,
      localeId: this.localeId,
      numberOfMonths: this.numberOfMonths ?? 1,
      isDisabled: (date) => this.isDisabled(date),
      toDay: (base) => {
        const isSelected = computeDayStatus(base.date, { selectedISO: selectedDate }).isSelected;

        return {
          date: base.date,
          dayLabel: getDayLabel(this.localeId, base.date, this.dayFormat),
          isCurrentMonth: base.isCurrentMonth,
          isToday: base.isToday,
          isDisabled: base.isDisabled,
          isSelected,
          isFocusable: base.isCurrentMonth && toISODateString(base.date) === focusTarget,
        };
      },
      focusFallbackDates: focusDates,
    });
  }

  private isDisabled(date: Date): boolean {
    return this._nav.isDisabled(date);
  }
}

/** The events `gui-date-time-calendar` fires, with their types. */
export const GuiDateTimeCalendarEvents = {
  ...valueEvents<GuiDateTimeCalendar['value']>(),
  'gui-input-error': fires<CustomEvent<GuiInputErrorEventDetail>>(),
  'gui-parts-change': fires<CustomEvent<{ date: string | null; time: string | null }>>(),
};

declare global {
  interface HTMLElementTagNameMap {
    'gui-date-time-calendar': GuiDateTimeCalendar;
  }
}

safeDefine('gui-date-time-calendar', GuiDateTimeCalendar);
