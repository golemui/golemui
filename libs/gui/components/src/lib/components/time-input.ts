import { html, nothing, type PropertyValues } from 'lit';
import { property } from 'lit/decorators.js';
import { booleanAttribute } from '../utils/converters.js';
import { safeDefine } from '@golemui/lit-utils';
import { classMap } from 'lit/directives/class-map.js';
import { GUIAriaController } from '../controllers/aria.controller.js';
import { GUIFocusLeaveController } from '../controllers/focus-leave.controller.js';
import { GUIPartsController } from '../controllers/parts.controller.js';
import { renderGroupParts, type GUIPartsTemplateData } from '../utils/part-templates.js';
import {
  getTimeLocaleData,
  parseTimeGroup,
  timeBoundsError,
  type DateTimePartDescriptor,
  type DateTimePartType,
  type GroupCompleteness,
  type GroupParseResult,
  type TimeLocaleData,
} from '../utils/parts.js';

const TIME_PART_TYPES: readonly DateTimePartType[] = ['hour', 'minute'];
import { addErrors, addLabel, type ControlTemplateData } from '../utils/templates.js';
import { getTimeFormatParts, type HourFormat } from '../utils/time.js';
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

/** What <gui-time-input> renders besides the control state: its presentation props. */
export type GuiTimeProps = {
  icon?: string;
  hint?: string;
};

/**
 * A time field typed part by part (hour, minute, AM/PM).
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
export class GuiTime extends GuiFormControl {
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

  /** The time, as an ISO time (`HH:mm:ss`). */
  @property({ type: String }) value: string | undefined = undefined;
  /** 12- or 24-hour clock. Defaults to the locale's. */
  @property({ type: String, attribute: 'hour-format' }) hourFormat: HourFormat | undefined =
    undefined;
  /** Minutes between the times offered in the list. */
  @property({ type: Number, attribute: 'minute-step' }) minuteStep: number | undefined = 1;
  /** Earliest selectable time, as an ISO time (`HH:mm:ss`). */
  @property({ type: String, attribute: 'min-time' }) minTime: string | undefined = undefined;
  /** Latest selectable time, as an ISO time (`HH:mm:ss`). */
  @property({ type: String, attribute: 'max-time' }) maxTime: string | undefined = undefined;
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
   * moving focus from this input into the picker's popup must not count as
   * leaving, so the embedded input skips its incomplete-on-leave handling.
   *
   * @internal
   */
  @property({ attribute: 'defer-focus-leave', converter: booleanAttribute }) deferFocusLeave:
    | boolean
    | undefined = false;

  private readonly inputBlockClass = 'gui-time-input';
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
    getHourFormat: () => this.timeLocaleData.effectiveHourFormat,
    getDayPeriodLabels: () => this.timeLocaleData.dayPeriodLabels,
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

  private get timeLocaleData(): TimeLocaleData {
    return getTimeLocaleData(this.localeId, this.hourFormat, this.minuteStep);
  }

  private getPartDescriptor(type: string): DateTimePartDescriptor | undefined {
    return this.timeLocaleData.descriptors[type as DateTimePartType];
  }

  override willUpdate(changedProperties: PropertyValues): void {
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
      'time',
      this.timeLocaleData.effectiveHourFormat,
    );
  }

  override render() {
    const templateData: ControlTemplateData<string> & GuiTimeProps = {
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
      formatParts: getTimeFormatParts(this.localeId, this.timeLocaleData.effectiveHourFormat),
      getDescriptor: (type) => this.getPartDescriptor(type),
      getDisplayValue: this._parts.getPartDisplay,
      getPartAriaLabel: (_group: string, type: DateTimePartType) => {
        const overrides: Partial<Record<DateTimePartType, string | undefined>> = {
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
          class="gui-widget-input gui-parts gui-parts-ring gui-time-input ${this.icon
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
    const { effectiveHourFormat, descriptors } = this.timeLocaleData;
    const { result, writeBacks } = parseTimeGroup(this._parts.values[group] ?? {}, {
      hourFormat: effectiveHourFormat,
      descriptors,
    });
    this._parts.applyWriteBacks(group, writeBacks);

    dispatch(this, 'gui-parts-change', { time: result.kind === 'valid' ? result.iso : null });

    if (result.kind !== 'valid') {
      this.requestUpdate();
      return;
    }

    const boundsError = timeBoundsError(result.iso, {
      minTime: this.minTime,
      maxTime: this.maxTime,
      minTimeMessage: this.minTimeMessage,
      maxTimeMessage: this.maxTimeMessage,
    });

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

  /** An out-of-bounds time, then a typed time the element rejected, then `required`. */
  protected override validate(): GuiValidity | null {
    const boundsError = this.value
      ? timeBoundsError(this.value, {
          minTime: this.minTime,
          maxTime: this.maxTime,
          minTimeMessage: this.minTimeMessage,
          maxTimeMessage: this.maxTimeMessage,
        })
      : null;
    const badInput = this.partsBadInput();
    return (
      boundsValidity(boundsError, this.value, this.minTime, this.maxTime) ??
      (badInput ? { flags: { badInput: true }, message: badInput } : null) ??
      super.validate()
    );
  }

  /**
   * The group's fill state, for host pickers' own focus-leave checks.
   *
   * @internal
   */
  groupCompleteness(): GroupCompleteness {
    if (this.parseParts().kind !== 'incomplete') return 'complete';
    return this._parts.isGroupEmpty('default', TIME_PART_TYPES) ? 'empty' : 'partial';
  }

  /** The parts as they are now, parsed. */
  private parseParts(): GroupParseResult {
    const { effectiveHourFormat, descriptors } = this.timeLocaleData;
    return parseTimeGroup(this._parts.values['default'] ?? {}, {
      hourFormat: effectiveHourFormat,
      descriptors,
    }).result;
  }

  /**
   * The bad input the parts hold now: a partly typed time, or a complete one that is no time.
   * Read when the validity is written, so it never lags behind the error last shown, and by the
   * picker that embeds the element.
   *
   * @internal
   */
  partsBadInput(): string | null {
    const result = this.parseParts();
    if (result.kind === 'invalid') return result.message;
    return this.groupCompleteness() === 'partial'
      ? requiredName('incompleteTime', this.incompleteMessage)
      : null;
  }

  /** Also refills the parts, which the reset emptied, and drops the error they showed. */
  override formResetCallback(): void {
    super.formResetCallback();
    this._parts.setGroupFromISO(
      'default',
      this.value ?? '',
      'time',
      this.timeLocaleData.effectiveHourFormat,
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

  /**
   * Called before a submit by the date-time calendar, which reports an incomplete entry itself.
   *
   * @internal
   */
  settleFocusedPart(): void {
    this._parts.settleFocusedPart();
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
    this._parts.surfaceInputError(requiredName('incompleteTime', this.incompleteMessage));
  }
}

/** The events `gui-time` fires, with their types. */
export const GuiTimeEvents = {
  ...valueEvents<GuiTime['value']>(),
  'gui-focus': fires<CustomEvent<FocusEvent>>(),
  'gui-input-error': fires<CustomEvent<GuiInputErrorEventDetail>>(),
  'gui-parts-change': fires<CustomEvent<{ time: string | null }>>(),
};

declare global {
  interface HTMLElementTagNameMap {
    'gui-time': GuiTime;
  }
}

safeDefine('gui-time', GuiTime);
