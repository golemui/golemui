import { html, nothing } from 'lit';
import { property, query, state } from 'lit/decorators.js';
import { booleanAttribute } from '../utils/converters.js';
import { safeDefine } from '@golemui/lit-utils';
import { classMap } from 'lit/directives/class-map.js';
import './multi-range-date-time-input.js';
import './multi-range-date-time-calendar.js';
import type { GuiMultiRangeDateTimeInput } from './multi-range-date-time-input.js';
import { GUIFocusLeaveController } from '../controllers/focus-leave.controller.js';
import { fieldPanel, GUIPopupController } from '../controllers/popup.controller.js';
import { type HourFormat } from '../utils/time.js';
import { addErrors, addIcon, addLabel, addPickerPanel } from '../utils/templates.js';
import type { DateTimeRange } from '../types.js';
import { GuiFormControl, type GuiValidity } from '../gui-form-control.js';
import { dateTimeRangesValidity } from '../utils/range-validity.js';
import {
  dispatchBlur,
  dispatchChange,
  dispatchInputError,
  dispatchValue,
  stopPropagation,
  fires,
  valueEvents,
  type GuiInputErrorEventDetail,
} from '../utils/events.js';
import { requiredName } from '../utils/messages.js';

/** The four pieces of an in-progress range, each absent until chosen. */
interface WorkingRange {
  start?: string;
  end?: string;
  startTime?: string;
  endTime?: string;
}

/**
 * A date-time range field with a calendar and time popup.
 *
 * @fires gui-input - The user changed the value. `detail.value` is the new value.
 * @fires gui-change - The user added, removed or finished editing a range. `detail.value` is the
 *   list of ranges.
 * @fires gui-blur - Focus left the control.
 * @fires gui-input-error - The element rejected what the user entered, such as an impossible date
 *   or a value out of bounds. `detail.message` is the error; show it through `errors`.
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
 * @cssprop --gui-range-bg - Background of the days inside a selected range.
 * @cssprop --gui-range-error-bg - Background of the days inside a rejected range.
 * @cssprop --gui-pill-height - Height of each pill.
 * @cssprop --gui-pill-font-size - Font size of the pill text.
 * @cssprop --gui-pill-action-size - Size of the icons inside a pill.
 * @cssprop --gui-pill-action-hit - Clickable area of the buttons inside a pill.
 */
export class GuiMultiRangeDateTimePicker extends GuiFormControl {
  /** Icon class name shown inside the control, for example from an icon font. */
  @property({ type: String }) icon: string | undefined = '';
  /**
   * Whether the element renders its own error list. Elements that embed it turn it off and show the
   * errors themselves.
   */
  @property({ attribute: 'show-errors', converter: booleanAttribute }) showErrors:
    | boolean
    | undefined = true;
  /** BCP 47 locale for formatting and parsing, such as `en-US` or `es`. */
  @property({ type: String, attribute: 'locale-id' }) localeId: string | undefined = undefined;
  /** The date-time ranges, as `{ start, end }` ISO date-times. */
  @property({ type: Array }) value: DateTimeRange[] | undefined = [];

  // Trigger (input) chrome
  /** Accessible name of the button that opens the popup. An empty value keeps the default. */
  @property({ type: String, attribute: 'toggle-aria-label' }) toggleAriaLabel: string | undefined =
    undefined;
  /** Accessible name of the day part. An empty value keeps the default. */
  @property({ type: String, attribute: 'day-aria-label' }) dayAriaLabel: string | undefined =
    undefined;
  /** Accessible name of the month part. An empty value keeps the default. */
  @property({ type: String, attribute: 'month-aria-label' }) monthAriaLabel: string | undefined =
    undefined;
  /** Accessible name of the year part. An empty value keeps the default. */
  @property({ type: String, attribute: 'year-aria-label' }) yearAriaLabel: string | undefined =
    undefined;
  /** Accessible name of the hour part. An empty value keeps the default. */
  @property({ type: String, attribute: 'hour-aria-label' }) hourAriaLabel: string | undefined =
    undefined;
  /** Accessible name of the minute part. An empty value keeps the default. */
  @property({ type: String, attribute: 'minute-aria-label' }) minuteAriaLabel: string | undefined =
    undefined;
  /** Accessible name of the AM/PM part. An empty value keeps the default. */
  @property({ type: String, attribute: 'day-period-aria-label' }) dayPeriodAriaLabel:
    | string
    | undefined = undefined;
  /** Text shown between the start and end of a range. */
  @property({ type: String }) separator: string | undefined = undefined;
  /** Accessible name of the remove button of each range pill. An empty value keeps the default. */
  @property({ type: String, attribute: 'remove-pill-aria-label' }) removePillAriaLabel:
    | string
    | undefined = undefined;
  /** Accessible name of the start date-time field. An empty value removes it. */
  @property({ type: String, attribute: 'start-date-time-aria-label' }) startDateTimeAriaLabel:
    | string
    | undefined = undefined;
  /** Accessible name of the end date-time field. An empty value removes it. */
  @property({ type: String, attribute: 'end-date-time-aria-label' }) endDateTimeAriaLabel:
    | string
    | undefined = undefined;
  /** Error for a complete but impossible date, such as February 31. */
  @property({ type: String, attribute: 'invalid-date-message' }) invalidDateMessage:
    | string
    | undefined = undefined;

  // Calendar chrome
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
    | undefined = undefined;
  /** How weekday names are written in the header. */
  @property({ type: String, attribute: 'weekday-format' }) weekdayFormat:
    | 'short'
    | 'long'
    | 'narrow'
    | undefined = undefined;
  /** How the month is written in the header. */
  @property({ type: String, attribute: 'month-format' }) monthFormat:
    | 'numeric'
    | '2-digit'
    | 'long'
    | 'short'
    | 'narrow'
    | undefined = undefined;
  /** Number of months shown side by side. */
  @property({ type: Number, attribute: 'number-of-months' }) numberOfMonths: number | undefined =
    undefined;

  // Time
  /** 12- or 24-hour clock. Defaults to the locale's. */
  @property({ type: String, attribute: 'hour-format' }) hourFormat: HourFormat | undefined =
    undefined;
  /** Minutes between the times offered in the list. */
  @property({ type: Number, attribute: 'minute-step' }) minuteStep: number | undefined = undefined;
  /** Allows typing any time, not only picking one from the list. */
  @property({ attribute: 'allow-custom-time', converter: booleanAttribute }) allowCustomTime:
    | boolean
    | undefined = false;
  /** Label of the start time. An empty value keeps the default. */
  @property({ type: String, attribute: 'start-time-label' }) startTimeLabel: string | undefined =
    undefined;
  /** Label of the end time. An empty value keeps the default. */
  @property({ type: String, attribute: 'end-time-label' }) endTimeLabel: string | undefined =
    undefined;

  // Instant-space bounds and holes
  /** Earliest allowed date-time, as an ISO date-time (`YYYY-MM-DDTHH:mm:ss`). */
  @property({ type: String, attribute: 'min-date-time' }) minDateTime: string | undefined =
    undefined;
  /** Latest allowed date-time, as an ISO date-time (`YYYY-MM-DDTHH:mm:ss`). */
  @property({ type: String, attribute: 'max-date-time' }) maxDateTime: string | undefined =
    undefined;
  /** Error for a date-time before `minDateTime`. */
  @property({ type: String, attribute: 'min-date-time-message' }) minDateTimeMessage:
    | string
    | undefined = undefined;
  /** Error for a date-time after `maxDateTime`. */
  @property({ type: String, attribute: 'max-date-time-message' }) maxDateTimeMessage:
    | string
    | undefined = undefined;
  /** Date-times that cannot be picked, as `{ start, end }` ISO date-time ranges. */
  @property({ type: Array, attribute: 'disabled-ranges' }) disabledRanges:
    | DateTimeRange[]
    | undefined = undefined;
  /** Error for a time inside `disabledRanges`. */
  @property({ type: String, attribute: 'disabled-range-message' }) disabledRangeMessage:
    | string
    | undefined = undefined;
  /** Text shown when no time can be picked. */
  @property({ type: String, attribute: 'no-available-times-message' }) noAvailableTimesMessage:
    | string
    | undefined = undefined;
  /** Error when focus leaves a partly filled value. */
  @property({ type: String, attribute: 'incomplete-message' }) incompleteMessage:
    | string
    | undefined = undefined;
  /**
   * Read with a day that has several ranges, before the ranges themselves. `{count}` is the number
   * of ranges.
   */
  @property({ type: String, attribute: 'day-count-aria-label' }) dayCountAriaLabel:
    | string
    | undefined = undefined;
  /**
   * Read with a day that has disabled times, before the times themselves. `{count}` is the number
   * of disabled ranges.
   */
  @property({ type: String, attribute: 'disabled-day-count-aria-label' })
  disabledDayCountAriaLabel: string | undefined = undefined;
  /** Lets the user edit a range in place from its pill. */
  @property({ attribute: 'allow-edit', converter: booleanAttribute }) allowEdit:
    | boolean
    | undefined = false;
  /** Tooltip of the edit button of a range pill. */
  @property({ type: String, attribute: 'edit-label' }) editLabel: string | undefined = undefined;
  /** Hint that a range pill can be edited. `{label}` is the range. */
  @property({ type: String, attribute: 'edit-aria-label' }) editAriaLabel: string | undefined =
    undefined;
  /** Tooltip of the confirm button of a range being edited. */
  @property({ type: String, attribute: 'confirm-edit-label' }) confirmEditLabel:
    | string
    | undefined = undefined;
  /** Tooltip of the cancel button of a range being edited. */
  @property({ type: String, attribute: 'cancel-edit-label' }) cancelEditLabel: string | undefined =
    undefined;
  /** Announcement when editing a range starts. `{label}` is the range. */
  @property({ type: String, attribute: 'edit-started-message' }) editStartedMessage:
    | string
    | undefined = undefined;
  /** Announcement when an edited range is saved. `{label}` is the new range. */
  @property({ type: String, attribute: 'edit-committed-message' }) editCommittedMessage:
    | string
    | undefined = undefined;
  /** Announcement when editing a range is cancelled. */
  @property({ type: String, attribute: 'edit-cancelled-message' }) editCancelledMessage:
    | string
    | undefined = undefined;

  @query('gui-multi-range-date-time') private _dateRef?: GuiMultiRangeDateTimeInput;

  /**
   * Mirror of the embedded input's edit session, fed by its
   * `gui-edit-state-change`: while a session is open the calendar defers commits to
   * the session's Confirm, and the selected range's days are marked.
   */
  @state() private _editing = false;
  @state() private _selectedEditRange: DateTimeRange | null = null;

  @state() private _focusDate: string | undefined = undefined;
  /**
   * The in-progress range, from either half of the widget: days and times
   * picked in the calendar, or endpoints typed into the input. It lives here —
   * the picker stays mounted — so a half-finished range survives closing and
   * reopening the popover, and it is what the calendar and the input each
   * render.
   */
  @state() private _workingStart: string | undefined = undefined;
  @state() private _workingEnd: string | undefined = undefined;
  @state() private _workingStartTime: string | undefined = undefined;
  @state() private _workingEndTime: string | undefined = undefined;

  private _popup = new GUIPopupController(this, {
    floating: fieldPanel(this),
    focusRestoreSelector: 'gui-multi-range-date-time input',
    focusPopupSelector: '.gui-calendar__day-button[tabindex="0"]',
    isDisabled: () => !!this.disabled,
    clickIntent: (target) => {
      if (target.closest('.gui-calendar__day-button')) return 'ignore';
      if (target.closest('.gui-time-list__option')) return 'ignore';
      if (target.closest('gui-time-picker')) return 'ignore';
      return target.closest('.gui-multi-range-date-time-input__field') ||
        target.closest('.gui-picker__panel')
        ? 'open'
        : 'toggle';
    },
    keyToggleMode: 'openClose',
    beforeOpen: (popup) => {
      const dropdownWasOpen = !!this.querySelector('.gui-pills__dropdown');
      if (dropdownWasOpen) popup.suppressNextFocusOut();
      this.closePillsDropdown();
    },
    onOpenChanged: (open) => {
      // The working selection deliberately survives a close: only the
      // transient focus target is dropped.
      if (!open) this._focusDate = undefined;
    },
  });

  /**
   * The single point where the picker reports focus leaving the control: the
   * input settles what is in its fields — committing a complete range,
   * surfacing a half-typed one — and only then does the picker blur, which the
   * form layer reads as "validate now". Blurring first would validate the
   * value the commit is about to replace.
   */
  private _focusLeave = new GUIFocusLeaveController(this, {
    resolveSyncOnRelatedTarget: true,
    onLeave: () => {
      this._dateRef?.finalizeOnLeave();
      dispatchBlur(this);
    },
  });

  // Pills dropdown and the calendar are mutually exclusive; opening one closes the other.
  /** @internal */
  onDropdownToggle = (event: Event) => {
    // The range input's count bubble: the picker closes its popup, the event goes no further.
    event.stopPropagation();
    const detail = (event as CustomEvent<{ open: boolean }>).detail;
    if (detail?.open && this._popup.open) {
      this._popup.close();
    }
  };

  override createRenderRoot() {
    return this;
  }

  override connectedCallback() {
    super.connectedCallback();
    this.classList.add('gui-field');
    this.addEventListener('gui-dropdown-toggle', this.onDropdownToggle);
  }

  override disconnectedCallback() {
    super.disconnectedCallback();
    this.removeEventListener('gui-dropdown-toggle', this.onDropdownToggle);
  }

  /** A range outside `minDateTime`/`maxDateTime` or over a disabled range, then `required`. */
  protected override validate(): GuiValidity | null {
    // A typed entry the inner field cannot turn into a value: it keeps the previous one.
    const badInput = this._dateRef?.partsBadInput() ?? null;
    return (
      dateTimeRangesValidity(this.value, this) ??
      (badInput ? { flags: { badInput: true }, message: badInput } : null) ??
      super.validate()
    );
  }

  /** The first field of the start, which the user types in: the pills come before it. */
  protected override validationAnchor(): HTMLElement | undefined {
    return this.querySelector<HTMLElement>('input[data-group="start"]') ?? undefined;
  }

  override render() {
    const datePickerIcon = addIcon('datePicker', { icon: this.icon });

    const calendar = this._popup.open
      ? addPickerPanel(
          this,
          { errors: this.errors, touched: this.touched, showErrors: this.showErrors },
          html`<gui-multi-range-date-time-calendar
            id=${`${this.domId}_popup`}
            role="dialog"
            aria-labelledby=${this.label ? `${this.domId}_label` : nothing}
            aria-label=${this.label ? nothing : requiredName('calendar')}
            .uid=${this.uid}
            .idPrefix=${this.idPrefix}
            .hint=${this.hint}
            .showHint=${false}
            .touched=${this.touched}
            ?required=${this.required}
            ?disabled=${this.disabled}
            ?readonly=${this.readOnly}
            .value=${this.value}
            .focusDate=${this._focusDate}
            .hidePills=${true}
            .localeId=${this.localeId}
            .prevMonthIcon=${this.prevMonthIcon}
            .nextMonthIcon=${this.nextMonthIcon}
            .prevMonthAriaLabel=${this.prevMonthAriaLabel}
            .nextMonthAriaLabel=${this.nextMonthAriaLabel}
            .selectYearAriaLabel=${this.selectYearAriaLabel}
            .yearGridAriaLabel=${this.yearGridAriaLabel}
            .dayFormat=${this.dayFormat}
            .weekdayFormat=${this.weekdayFormat}
            .monthFormat=${this.monthFormat}
            .numberOfMonths=${this.numberOfMonths}
            .hourFormat=${this.hourFormat}
            .minuteStep=${this.minuteStep}
            .allowCustomTime=${this.allowCustomTime}
            .startTimeLabel=${this.startTimeLabel}
            .endTimeLabel=${this.endTimeLabel}
            .minDateTime=${this.minDateTime}
            .maxDateTime=${this.maxDateTime}
            .minDateTimeMessage=${this.minDateTimeMessage}
            .maxDateTimeMessage=${this.maxDateTimeMessage}
            .disabledRanges=${this.disabledRanges}
            .disabledRangeMessage=${this.disabledRangeMessage}
            .noAvailableTimesMessage=${this.noAvailableTimesMessage}
            .dayCountAriaLabel=${this.dayCountAriaLabel}
            .disabledDayCountAriaLabel=${this.disabledDayCountAriaLabel}
            .workingStart=${this._workingStart}
            .workingEnd=${this._workingEnd}
            .workingStartTime=${this._workingStartTime}
            .workingEndTime=${this._workingEndTime}
            .deferFocusLeave=${true}
            .selectedRange=${this._selectedEditRange}
            .deferCommit=${this._editing}
            @gui-blur=${this.onCalendarBlur}
            @gui-input=${stopPropagation}
            @gui-change=${this.onCalendarChange}
            @gui-parts-change=${this.onCalendarPartsChange}
            @gui-input-error=${this.onInputError}
          ></gui-multi-range-date-time-calendar>`,
        )
      : nothing;

    return html`
      ${addLabel(
        this,
        {
          label: this.label,
          hint: this.hint,
          required: this.required,
        },
        false,
        undefined,
        false,
      )}

      <div
        class="gui-widget"
        @keydown=${this.onWidgetKeyDown}
        @click=${this._popup.onAnchorClick}
        @focusout=${this._focusLeave.onFocusOut}
      >
        <gui-multi-range-date-time
          .deferFocusLeave=${true}
          id=${`${this.domId}_date`}
          class=${classMap(datePickerIcon.widgetClasses)}
          .uid=${this.uid}
          .idPrefix=${this.idPrefix}
          .hint=${this.hint}
          .showHint=${false}
          .showErrors=${false}
          .errors=${this.errors}
          .touched=${this.touched}
          ?required=${this.required}
          ?disabled=${this.disabled}
          ?readonly=${this.readOnly}
          .value=${this.value}
          .icon=${this.icon}
          .localeId=${this.localeId}
          .hourFormat=${this.hourFormat}
          .minuteStep=${this.minuteStep}
          .separator=${this.separator}
          .removePillAriaLabel=${this.removePillAriaLabel}
          .startDateTimeAriaLabel=${this.startDateTimeAriaLabel}
          .endDateTimeAriaLabel=${this.endDateTimeAriaLabel}
          .dayAriaLabel=${this.dayAriaLabel}
          .monthAriaLabel=${this.monthAriaLabel}
          .yearAriaLabel=${this.yearAriaLabel}
          .hourAriaLabel=${this.hourAriaLabel}
          .minuteAriaLabel=${this.minuteAriaLabel}
          .dayPeriodAriaLabel=${this.dayPeriodAriaLabel}
          .invalidDateMessage=${this.invalidDateMessage}
          .minDateTime=${this.minDateTime}
          .maxDateTime=${this.maxDateTime}
          .minDateTimeMessage=${this.minDateTimeMessage}
          .maxDateTimeMessage=${this.maxDateTimeMessage}
          .disabledRanges=${this.disabledRanges}
          .disabledRangeMessage=${this.disabledRangeMessage}
          .incompleteMessage=${this.incompleteMessage}
          .allowEdit=${this.allowEdit ?? false}
          .editLabel=${this.editLabel}
          .editAriaLabel=${this.editAriaLabel}
          .confirmEditLabel=${this.confirmEditLabel}
          .cancelEditLabel=${this.cancelEditLabel}
          .editStartedMessage=${this.editStartedMessage}
          .editCommittedMessage=${this.editCommittedMessage}
          .editCancelledMessage=${this.editCancelledMessage}
          @gui-blur=${this.onDateBlur}
          @gui-focus=${stopPropagation}
          @gui-input=${this.onDateInput}
          @gui-change=${this.onDateChange}
          @gui-input-error=${this.onInputError}
          @gui-parts-change=${this.onInputPartsChange}
          @gui-range-click=${this.onPillClick}
          @gui-edit-state-change=${this.onEditStateChange}
        ></gui-multi-range-date-time>
        <button
          type="button"
          class="gui-multi-range-date-time-picker__arrow"
          aria-label=${requiredName('showCalendar', this.toggleAriaLabel)}
          aria-haspopup="dialog"
          aria-expanded=${this._popup.open ? 'true' : 'false'}
          aria-controls=${`${this.domId}_popup`}
          ?disabled=${this.disabled}
          @click=${this.onToggleClick}
        >
          <span class="gui-caret" aria-hidden="true"></span>
        </button>

        ${calendar}
      </div>

      ${this.showErrors !== false
        ? addErrors(this, { errors: this.errors, touched: this.touched })
        : ''}
    `;
  }

  private onToggleClick = (event: Event) => {
    // The wrapper's clickIntent handler must not double-handle the toggle.
    event.stopPropagation();
    if (this._popup.open) {
      this._popup.close();
    } else {
      this._popup.openAndFocus();
    }
  };

  private onDateInput(event: CustomEvent) {
    event.stopPropagation();
    this.commitValue(event.detail.value, false);
  }

  /** The input committed a typed range (Enter) or removed a pill: the working selection is done. */
  private onDateChange(event: CustomEvent) {
    event.stopPropagation();
    this.setWorking({});
    dispatchChange(this, this.value ?? null);
  }

  /**
   * The input's per-part blur stays inside the widget: moving from a segment
   * into the popover is not leaving the control, so it must not be reported
   * as a blur (which the form layer reads as "validate now"). The picker
   * reports blur from its own focus-leave check instead.
   */
  private onDateBlur(event: Event) {
    event.stopPropagation();
  }

  /**
   * Applies a new working range, repainting only the pieces that actually
   * changed. Repainting every reported piece would wipe half-typed segments
   * the other half of the widget never saw — a `11:3` in the start time is
   * lost the moment the calendar reports it has no start time at all.
   */
  private setWorking(next: WorkingRange, paint = false): void {
    const changed = {
      start: next.start !== this._workingStart,
      end: next.end !== this._workingEnd,
      startTime: next.startTime !== this._workingStartTime,
      endTime: next.endTime !== this._workingEndTime,
    };
    this._workingStart = next.start;
    this._workingEnd = next.end;
    this._workingStartTime = next.startTime;
    this._workingEndTime = next.endTime;

    const input = this._dateRef;
    if (!paint || !input) return;
    if (changed.start) input.fillDate('start', next.start ?? null);
    if (changed.end) input.fillDate('end', next.end ?? null);
    if (changed.startTime) input.fillTime('start', next.startTime ?? null);
    if (changed.endTime) input.fillTime('end', next.endTime ?? null);
  }

  /** Typed endpoints feed the working range; the calendar follows them. */
  private onInputPartsChange(
    event: CustomEvent<{
      start: { date: string | null; time: string | null };
      end: { date: string | null; time: string | null };
    }>,
  ) {
    event.stopPropagation();
    const { start, end } = event.detail;
    this.setWorking({
      start: start.date ?? undefined,
      end: end.date ?? undefined,
      startTime: start.time ?? undefined,
      endTime: end.time ?? undefined,
    });
    // The inner field's bad input is part of this picker's validity.
    this.requestUpdate();
  }

  /**
   * The calendar's in-progress selection, held here so it survives the
   * popover, and painted into the fields so every piece picked in the calendar
   * reads back as a date-time — the reverse of typed parts moving the
   * calendar. Until the span completes its anchor stands in for the start day;
   * once the range commits every piece arrives null and the fields empty.
   */
  private onCalendarPartsChange(event: CustomEvent) {
    event.stopPropagation();
    const anchor = (event.detail.anchor as string | null) ?? undefined;
    const start = (event.detail.start as string | null) ?? undefined;
    const end = (event.detail.end as string | null) ?? undefined;
    const times = {
      startTime: (event.detail.startTime as string | null) ?? undefined,
      endTime: (event.detail.endTime as string | null) ?? undefined,
    };

    if (start || end) {
      this.setWorking({ start, end, ...times }, true);
      return;
    }

    const keepEnd = !!anchor && !this._workingStart && this._workingEnd === anchor;
    this.setWorking(
      keepEnd
        ? { start: undefined, end: anchor, ...times }
        : { start: anchor, end: undefined, ...times },
      true,
    );
  }

  private onCalendarChange(event: CustomEvent) {
    if (!this._popup.open) {
      event.stopPropagation();
      return;
    }
    event.stopPropagation();
    this.commitValue(event.detail.value);
    this._popup.suppressNextFocusOut();
    requestAnimationFrame(() => {
      if (!this._popup.open) return;
      const day = this.querySelector<HTMLElement>(
        'gui-multi-range-date-time-calendar .gui-calendar__day-button[tabindex="0"]',
      );
      day?.focus();
    });
  }

  /** The input's and the calendar's errors are reported as the picker's own. */
  private onInputError(event: CustomEvent<GuiInputErrorEventDetail>) {
    stopPropagation(event);
    dispatchInputError(this, event.detail.message);
    // The inner field's bad input is part of this picker's validity.
    this.requestUpdate();
  }

  /**
   * The single funnel every commit passes through — a calendar pick, a typed
   * Enter — so the working selection is torn down once, and the calendar
   * (which follows the cleared props, down to its two time pickers) with it.
   * `committed` is false for typed values until the input commits them (see
   * {@link onDateChange}), and for the input's error-clearing echo, which
   * carries no new pill and must leave a half-entered range alone.
   */
  private commitValue(value: DateTimeRange[] | null | undefined, committed = true) {
    this.value = value ?? undefined;
    if (committed) this.setWorking({});
    dispatchValue(this, value ?? null, { commit: committed });
  }

  /**
   * Focus leaving the calendar closes the popover, but it is not necessarily
   * leaving the picker (focus often returns to the fields), so the calendar's
   * bubbling blur is stopped here and never reaches the form layer.
   */
  private onCalendarBlur(event: Event) {
    event.stopPropagation();
    this._popup.closeOnFocusLeave();
  }

  private onPillClick(event: CustomEvent) {
    stopPropagation(event);
    this._focusDate = event.detail.range.start;
    this._popup.show();
  }

  private onEditStateChange = (
    event: CustomEvent<{ selected: DateTimeRange | null; editing: boolean }>,
  ) => {
    stopPropagation(event);
    this._selectedEditRange = event.detail.selected;
    this._editing = event.detail.editing;
  };

  /**
   * Escape layering: an open popup consumes the key first (closing the
   * popover), then the embedded input's edit session gets its turn — cancel
   * an open session, then clear the selection.
   */
  private onWidgetKeyDown = (e: KeyboardEvent) => {
    if (this._popup.onAnchorKeyDown(e)) return;
    this._dateRef?.handleSessionEscape(e);
  };

  private closePillsDropdown() {
    const pills = this.querySelector('gui-pills') as
      | (HTMLElement & { closeDropdown?: () => void })
      | null;
    pills?.closeDropdown?.();
  }
}

/** The events `gui-multi-range-date-time-picker` fires, with their types. */
export const GuiMultiRangeDateTimePickerEvents = {
  ...valueEvents<GuiMultiRangeDateTimePicker['value']>(),
  'gui-input-error': fires<CustomEvent<GuiInputErrorEventDetail>>(),
};

declare global {
  interface HTMLElementTagNameMap {
    'gui-multi-range-date-time-picker': GuiMultiRangeDateTimePicker;
  }
}

safeDefine('gui-multi-range-date-time-picker', GuiMultiRangeDateTimePicker);
