import { html, nothing, type PropertyValues } from 'lit';
import { property } from 'lit/decorators.js';
import { booleanAttribute } from '../utils/converters.js';
import { safeDefine } from '@golemui/lit-utils';
import { classMap } from 'lit/directives/class-map.js';
import { GUIAriaController } from '../controllers/aria.controller.js';
import { GUIFocusLeaveController } from '../controllers/focus-leave.controller.js';
import { GUIPartsController } from '../controllers/parts.controller.js';
import { dateBoundsError } from '../utils/date.js';
import { renderGroupParts, type GUIPartsTemplateData } from '../utils/part-templates.js';
import {
  getTimeLocaleData,
  parseDateTimeGroup,
  parseDateTimeSubGroups,
  timeBoundsError,
  type DateTimePartDescriptor,
  type DateTimePartType,
  type GroupCompleteness,
  type GroupParseResult,
  type TimeLocaleData,
} from '../utils/parts.js';

const DATE_TIME_PART_TYPES: readonly DateTimePartType[] = [
  'day',
  'month',
  'year',
  'hour',
  'minute',
];
import {
  getDateTimeFormatParts,
  parseISODateTimeString,
  toISOTimeString,
  type HourFormat,
} from '../utils/time.js';
import { addErrors, addLabel, type ControlTemplateData } from '../utils/templates.js';
import { boundsValidity, GuiFormControl, type GuiValidity } from '../gui-form-control.js';
import {
  dispatch,
  dispatchBlur,
  dispatchInputError,
  dispatchValue,
  fires,
  valueEvents,
  type GuiInputErrorEventDetail,
} from '../utils/events.js';
import { message, requiredName } from '../utils/messages.js';

/** What <gui-date-time-input> renders besides the control state: its presentation props. */
export type GuiDateTimeProps = {
  icon?: string;
  hint?: string;
};

/**
 * A date and time field typed part by part.
 *
 * @fires gui-input - The user changed the value. `detail.value` is the new value.
 * @fires gui-change - The user committed the value. `detail.value` is the committed value.
 * @fires gui-blur - Focus left the control.
 * @fires gui-focus - One of the parts of the field received focus.
 * @fires gui-input-error - The element rejected what the user entered, such as an impossible date
 *   or a value out of bounds. `detail.message` is the error; show it through `errors`.
 * @fires gui-parts-change - The typed parts changed before they form a complete value, for a host
 *   that mirrors them.
 */
export class GuiDateTime extends GuiFormControl {
  /** BCP 47 locale for formatting and parsing, such as `en-US` or `es`. */
  @property({ type: String, attribute: 'locale-id' }) localeId: string | undefined = undefined;
  /**
   * Whether the element renders its own error list. Elements that embed it turn it off and show the
   * errors themselves.
   */
  @property({ attribute: 'show-errors', converter: booleanAttribute }) showErrors:
    | boolean
    | undefined = true;
  /**
   * Whether the element renders its hint. Elements that embed it turn it off and show the hint
   * themselves: `aria-describedby` still points at the hint by its id.
   */
  @property({ attribute: 'show-hint', converter: booleanAttribute }) showHint: boolean | undefined =
    true;

  /** Icon class name shown inside the control, for example from an icon font. */
  @property({ type: String }) icon: string | undefined = '';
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

  /** 12- or 24-hour clock. Defaults to the locale's. */
  @property({ type: String, attribute: 'hour-format' }) hourFormat: HourFormat | undefined =
    undefined;
  /** Minutes between the times offered in the list. */
  @property({ type: Number, attribute: 'minute-step' }) minuteStep: number | undefined = 1;
  /** Error for a complete but impossible date, such as February 31. */
  @property({ type: String, attribute: 'invalid-date-message' }) invalidDateMessage:
    | string
    | undefined = undefined;

  /** The date and time, as an ISO date-time (`YYYY-MM-DDTHH:mm:ss`). */
  @property({ type: String }) value: string | undefined = undefined;
  /** Earliest selectable date, as an ISO date (`YYYY-MM-DD`). */
  @property({ type: String, attribute: 'min-date' }) minDate: string | undefined = undefined;
  /** Latest selectable date, as an ISO date (`YYYY-MM-DD`). */
  @property({ type: String, attribute: 'max-date' }) maxDate: string | undefined = undefined;
  /** Earliest selectable time, as an ISO time (`HH:mm:ss`). */
  @property({ type: String, attribute: 'min-time' }) minTime: string | undefined = undefined;
  /** Latest selectable time, as an ISO time (`HH:mm:ss`). */
  @property({ type: String, attribute: 'max-time' }) maxTime: string | undefined = undefined;
  /** Error for a date before `minDate`. */
  @property({ type: String, attribute: 'min-date-message' }) minDateMessage: string | undefined =
    undefined;
  /** Error for a date after `maxDate`. */
  @property({ type: String, attribute: 'max-date-message' }) maxDateMessage: string | undefined =
    undefined;
  /** Error for a time before `minTime`. */
  @property({ type: String, attribute: 'min-time-message' }) minTimeMessage: string | undefined =
    undefined;
  /** Error for a time after `maxTime`. */
  @property({ type: String, attribute: 'max-time-message' }) maxTimeMessage: string | undefined =
    undefined;
  /** Error when focus leaves a partly filled value. */
  @property({ type: String, attribute: 'incomplete-message' }) incompleteMessage:
    | string
    | undefined = undefined;
  /**
   * Set by host pickers that run their own whole-widget focus-leave check:
   * moving focus from this input into the picker's popover must not count as
   * leaving, so the embedded input skips its incomplete-on-leave handling.
   *
   * @internal
   */
  @property({ attribute: 'defer-focus-leave', converter: booleanAttribute }) deferFocusLeave:
    | boolean
    | undefined = false;

  private readonly inputBlockClass = 'gui-date-time-input';
  private readonly groups = ['default'] as const;

  private _parts = new GUIPartsController(this, {
    blockClass: this.inputBlockClass,
    groups: this.groups,
    getDescriptor: (type) => this.getPartDescriptor(type),
    commitGroup: (group) => this.validateAndEmit(group),
    isReadonly: () => !!this.readOnly,
    isDisabled: () => !!this.disabled,
    onEmptyPartBlur: (group, type) => {
      // A raw 0 counts as emptying the part, so clear it in state (the clamp
      // write-back would otherwise leave a phantom value behind).
      this._parts.setPart(group, type, '');

      if (!this.value) return;

      this._internalNullReport = true;
      this.value = undefined;
      // Before the event, because an app that submits at each change gets a new error in it.
      this._parts.resetSurfacedInputError();
      dispatchValue(this, null);
    },
    onInputErrorSurfaced: (message) => dispatchInputError(this, message),
    onSurfacedErrorCleared: (value) => dispatchValue(this, value),
    getHourFormat: () => this.localeData.effectiveHourFormat,
    getDayPeriodLabels: () => this.localeData.dayPeriodLabels,
  });

  private _focusLeave = new GUIFocusLeaveController(this, {
    onLeave: () => this.onFocusLeave(),
    settleBeforeSubmit: () => {
      if (!this.deferFocusLeave) {
        this.settleOnFocusLeave();
      }
    },
  });

  /**
   * Marks a value clear that the widget itself reported (an emptied part or
   * an abandoned partial). The surviving segments must not be wiped when the
   * clear — or its null echo from the form — lands back on the value prop.
   */
  private _internalNullReport = false;

  protected ariaController: GUIAriaController<unknown, any> = new GUIAriaController(this, {
    requiresLabel: true,
    getTargets: () => this.querySelectorAll(`.${this.inputBlockClass}`),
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

  override createRenderRoot() {
    return this;
  }

  override connectedCallback() {
    super.connectedCallback();
    this.classList.add('gui-field');
  }

  private get localeData(): TimeLocaleData {
    return getTimeLocaleData(this.localeId, this.hourFormat, this.minuteStep, true);
  }

  private getPartDescriptor(type: string): DateTimePartDescriptor | undefined {
    return this.localeData.descriptors[type as DateTimePartType];
  }

  /**
   * Constrains the date and time axes independently: `minDate`/`maxDate` bound
   * the day, `minTime`/`maxTime` bound the time-of-day on every allowed day.
   */
  /**
   * An out-of-bounds date-time, then a typed one the element rejected, then `required`. The
   * bounds are days: a time outside the allowed times reports as a custom error.
   */
  protected override validate(): GuiValidity | null {
    const boundsError = this.value
      ? this.boundsError(this.value, parseISODateTimeString(this.value))
      : null;
    const badInput = this.partsBadInput();
    return (
      boundsValidity(boundsError, this.value?.slice(0, 10), this.minDate, this.maxDate) ??
      (badInput ? { flags: { badInput: true }, message: badInput } : null) ??
      super.validate()
    );
  }

  private boundsError(iso: string, instant: Date): string | null {
    return (
      dateBoundsError(iso, this.minDate, this.maxDate, undefined, {
        minDateMessage: this.minDateMessage,
        maxDateMessage: this.maxDateMessage,
      }) ??
      timeBoundsError(toISOTimeString(instant), {
        minTime: this.minTime,
        maxTime: this.maxTime,
        minTimeMessage: this.minTimeMessage,
        maxTimeMessage: this.maxTimeMessage,
      })
    );
  }

  override willUpdate(changedProperties: PropertyValues): void {
    // !hasUpdated: parse on first render even when no value was ever set,
    const localeChanged =
      !this.hasUpdated || changedProperties.has('hourFormat') || changedProperties.has('localeId');
    if (!localeChanged && !changedProperties.has('value')) return;

    const internalNull = this._internalNullReport;
    this._internalNullReport = false;
    const prev = changedProperties.get('value') as string | null | undefined;

    if (!localeChanged && !this.value && (internalNull || !prev)) return;

    this._parts.setGroupFromISO(
      'default',
      this.value ?? '',
      'dateTime',
      this.localeData.effectiveHourFormat,
    );
  }

  override render() {
    const templateData: ControlTemplateData<string> & GuiDateTimeProps = {
      label: this.label,
      errors: this.errors,
      touched: this.touched,
      required: this.required,
      disabled: this.disabled,
      readonly: this.readOnly,
      value: this.value,
      icon: this.icon,
      hint: this.hint,
    };

    const partsData: GUIPartsTemplateData = {
      blockClass: this.inputBlockClass,
      groups: this.groups,
      formatParts: getDateTimeFormatParts(this.localeId, this.localeData.effectiveHourFormat),
      getDescriptor: (type) => this.getPartDescriptor(type),
      getDisplayValue: this._parts.getPartDisplay,
      getPartAriaLabel: (_group: string, type: DateTimePartType) => {
        const overrides: Partial<Record<DateTimePartType, string | undefined>> = {
          day: this.dayAriaLabel,
          month: this.monthAriaLabel,
          year: this.yearAriaLabel,
          hour: this.hourAriaLabel,
          minute: this.minuteAriaLabel,
        };
        return message(type, overrides[type]);
      },
      dayPeriodAriaLabel: this.dayPeriodAriaLabel,
      disabled: this.disabled,
      partsReadonly: !!this.readOnly,
    };

    const iconClassMap = {
      'gui-widget-icon': true,
      [this.icon as string]: true,
    };

    return html`
      ${addLabel(
        this,
        this.showHint !== false ? templateData : { ...templateData, hint: undefined },
        false,
        undefined,
        false,
      )}

      <div class="gui-widget" @focusout=${this.onWidgetFocusOut}>
        <div
          id=${this.domId}
          class="gui-widget-input gui-parts gui-parts-ring gui-date-time-input ${this.icon
            ? 'gui-calendar--icon'
            : ''}"
          role="group"
          aria-labelledby=${`${this.domId}_label`}
        >
          ${renderGroupParts('default', partsData, this._parts)}
        </div>
        ${this.icon
          ? html`<span
              class=${classMap(iconClassMap)}
              data-icon=${this.icon}
              aria-hidden="true"
            ></span>`
          : nothing}
      </div>

      ${this.showErrors !== false && this.errors?.length ? addErrors(this, templateData) : nothing}
    `;
  }

  private validateAndEmit(group: string): void {
    // Clamp out-of-range values and write them back so the user sees the
    // corrected part immediately
    const { effectiveHourFormat, descriptors } = this.localeData;
    const { result, writeBacks } = parseDateTimeGroup(this._parts.values[group] ?? {}, {
      hourFormat: effectiveHourFormat,
      descriptors,
      invalidDateMessage: this.invalidDateMessage,
    });
    this._parts.applyWriteBacks(group, writeBacks);

    this.emitPartsChange();

    if (result.kind === 'incomplete') {
      this.requestUpdate();
      return;
    }

    // Impossible date (e.g. Feb 31): surface the error, nothing to advance to.
    if (result.kind === 'invalid') {
      this._parts.surfaceInputError(result.message);
      this.requestUpdate();
      return;
    }

    const boundsError = this.boundsError(result.iso, result.instant as Date);

    // Out of bounds: advance the value (so a host popover reflects it) then error.
    if (boundsError) {
      this.value = result.iso;
      dispatchValue(this, this.value);
      this._parts.surfaceInputError(boundsError);
      this.requestUpdate();
      return;
    }

    this.value = result.iso;
    this._parts.resetSurfacedInputError();
    dispatchValue(this, this.value);
    this.requestUpdate();
  }

  /**
   * Live-syncs the date and time halves to a host picker: each half carries
   * its ISO value once structurally complete, else null.
   */
  private emitPartsChange(): void {
    const { effectiveHourFormat, descriptors } = this.localeData;
    const { date, time } = parseDateTimeSubGroups(this._parts.values['default'] ?? {}, {
      hourFormat: effectiveHourFormat,
      descriptors,
      invalidDateMessage: this.invalidDateMessage,
    });
    dispatch(this, 'gui-parts-change', {
      date: date.kind === 'valid' ? date.iso : null,
      time: time.kind === 'valid' ? time.iso : null,
    });
  }

  /**
   * Paints only the date parts from an ISO date (null clears them), leaving
   * the time parts untouched. Host pickers call this when their calendar's
   * working date changes, so a picked day lands in the visible segments
   * without committing anything.
   *
   * @internal
   */
  fillDate(iso: string | null): void {
    this._parts.setGroupFromISO('default', iso, 'date');
    this.requestUpdate();
  }

  /**
   * Paints only the time parts from an ISO time (null clears them), leaving
   * the date parts untouched. The counterpart of {@link fillDate} for the
   * picker's working time.
   *
   * @internal
   */
  fillTime(iso: string | null): void {
    this._parts.setGroupFromISO('default', iso, 'time', this.localeData.effectiveHourFormat);
    this.requestUpdate();
  }

  /**
   * Drops the value and the time parts, and leaves the date parts. A host picker calls it when the
   * time in its calendar is emptied: the day is still selected there, so the entry is incomplete and
   * not empty.
   *
   * @internal
   */
  clearTime(): void {
    if (this.value) {
      this._internalNullReport = true;
      this.value = undefined;
    }
    this.fillTime(null);
  }

  /**
   * The group's fill state, for host pickers' own focus-leave checks.
   *
   * @internal
   */
  groupCompleteness(): GroupCompleteness {
    if (this.parseParts().kind !== 'incomplete') return 'complete';
    return this._parts.isGroupEmpty('default', DATE_TIME_PART_TYPES) ? 'empty' : 'partial';
  }

  /** The parts as they are now, parsed. */
  private parseParts(): GroupParseResult {
    const { effectiveHourFormat, descriptors } = this.localeData;
    return parseDateTimeGroup(this._parts.values['default'] ?? {}, {
      hourFormat: effectiveHourFormat,
      descriptors,
      invalidDateMessage: this.invalidDateMessage,
    }).result;
  }

  /**
   * The bad input the parts hold now: a partly typed date and time, or a complete one that is not
   * valid. Read when the validity is written, so it never lags behind the error last shown, and by the
   * picker that embeds the element.
   *
   * @internal
   */
  partsBadInput(): string | null {
    const result = this.parseParts();
    if (result.kind === 'invalid') return result.message;
    return this.groupCompleteness() === 'partial'
      ? requiredName('incompleteDateTime', this.incompleteMessage)
      : null;
  }

  /** Also refills the parts, which the reset emptied, and drops the error they showed. */
  override formResetCallback(): void {
    super.formResetCallback();
    this._parts.setGroupFromISO(
      'default',
      this.value ?? '',
      'dateTime',
      this.localeData.effectiveHourFormat,
    );
    this._parts.resetSurfacedInputError();
  }

  private onWidgetFocusOut = (event: FocusEvent): void => {
    if (this.deferFocusLeave) return;
    this._focusLeave.handleFocusOut(event);
  };

  /**
   * The single point where the input reports focus leaving the control: it
   * blurs (which the form layer reads as "validate now"), so hopping between
   * segments never validates a half-typed entry.
   */
  private onFocusLeave(): void {
    dispatchBlur(this);
    this.settleOnFocusLeave();
  }

  /** @internal */
  settleOnFocusLeave(): void {
    this._parts.settleFocusedPart();

    const completeness = this.groupCompleteness();
    if (completeness === 'complete') return;

    if (completeness === 'empty') {
      this._parts.clearSurfacedInputError(null);
      return;
    }

    // Each submit asks again. An entry that shows its error has no value already.
    const isReported = !this.value && this._parts.hasSurfacedInputError;
    if (this.value) {
      this._internalNullReport = true;
      this.value = undefined;
    }
    if (!isReported) {
      dispatchValue(this, null);
    }
    this._parts.surfaceInputError(requiredName('incompleteDateTime', this.incompleteMessage));
  }
}

/** The events `gui-date-time` fires, with their types. */
export const GuiDateTimeEvents = {
  ...valueEvents<GuiDateTime['value']>(),
  'gui-focus': fires<CustomEvent<FocusEvent>>(),
  'gui-input-error': fires<CustomEvent<GuiInputErrorEventDetail>>(),
  'gui-parts-change': fires<CustomEvent<{ date: string | null; time: string | null }>>(),
};

declare global {
  interface HTMLElementTagNameMap {
    'gui-date-time': GuiDateTime;
  }
}

safeDefine('gui-date-time', GuiDateTime);
