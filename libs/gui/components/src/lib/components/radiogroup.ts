import { html, nothing } from 'lit';
import { repeat } from 'lit/directives/repeat.js';
import { property } from 'lit/decorators.js';
import { live } from 'lit/directives/live.js';
import { safeDefine } from '@golemui/lit-utils';
import { GUIAriaController } from '../controllers/aria.controller.js';
import { addErrors, addLabel, type ControlTemplateData, showsErrors } from '../utils/templates.js';
import { createOptionMatcher, updateOptions } from './one-of.js';
import type { Option, OptionInput, OptionValue } from '../types.js';
import { GuiFormControl } from '../gui-form-control.js';
import { dispatchBlur, dispatchValue, valueEvents } from '../utils/events.js';

/** What <gui-radiogroup> renders besides the control state: its presentation props. */
export type GuiRadiogroupProps = {
  hint?: string;
  options?: Option[];
  labelField?: string;
  valueField?: string;
  direction?: 'row' | 'column';
  appearance?: GuiRadiogroupAppearance;
};

/**
 * How a radio group looks: `default` radio buttons, or `segmented`, a row of joined buttons with
 * the selected one filled. Both are the same native radios, with the same keyboard and semantics.
 */
export type GuiRadiogroupAppearance = 'default' | 'segmented';

/**
 * A group of radio buttons to pick one option. With `appearance="segmented"` it shows as a
 * segmented control: a row of joined buttons for a few short options, such as Day, Week, Month.
 *
 * @fires gui-input - The user changed the value. `detail.value` is the new value.
 * @fires gui-change - The user committed the value. `detail.value` is the committed value.
 * @fires gui-blur - Focus left the control.
 */
export class GuiRadiogroup extends GuiFormControl {
  /** BCP 47 locale for formatting and parsing, such as `en-US` or `es`. */
  @property({ type: String, attribute: 'locale-id' }) localeId = 'en';
  /** The value of the selected option. */
  @property({ type: String }) value: OptionValue | undefined = undefined;

  /**
   * The options: values, which are both the text and the value, `{ label, value }` objects, or
   * any objects read through `label-field` and `value-field`.
   */
  @property({ type: Array }) options: OptionInput[] = [];
  /** For options given as objects, the key of the text to show. */
  @property({ type: String, attribute: 'label-field' }) labelField: string | undefined = undefined;
  /** For options given as objects, the key of the value. */
  @property({ type: String, attribute: 'value-field' }) valueField: string | undefined = undefined;
  /** Lays the options out in a row or a column. A segmented group is always a row. */
  @property({ type: String }) direction: 'row' | 'column' | undefined = 'column';
  /**
   * `segmented` shows the options as a row of joined buttons, which stack in a narrow form. Keep
   * it to a few short options: past about five, a default group or a dropdown reads better.
   */
  @property({ type: String }) appearance: GuiRadiogroupAppearance | undefined = 'default';

  protected optionsLoading = false;
  protected hasMatchingValue = false;
  /** `options` as `{ label, value }` objects, refreshed on every render. */
  protected normalizedOptions: Option[] = [];

  private ariaController = new GUIAriaController(this, {
    getTargets: () => this.querySelectorAll(`input[name="${this.domId}"]`),
    getState: () => ({
      domId: this.domId,
      templateData: {
        hint: this.hint,
        errors: this.errors,
        touched: this.touched,
        // Radios can't carry aria-readonly: the group does
        readonly: false,
        disabled: false,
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

  override render() {
    super.render();

    const templateData: ControlTemplateData<OptionValue> & GuiRadiogroupProps = {
      label: this.label,
      errors: this.errors,
      touched: this.touched,
      required: this.required,
      disabled: this.disabled,
      readonly: this.readOnly,
      value: this.value,
      hint: this.hint,
      labelField: this.labelField,
      valueField: this.valueField,
      direction: this.direction,
      appearance: this.appearance,
    };

    this.normalizedOptions = updateOptions(this.options ?? [], {
      labelField: this.labelField,
      valueField: this.valueField,
    });
    templateData.options = this.normalizedOptions;
    const selection = this.value;
    const isValueOf = createOptionMatcher(this.normalizedOptions);
    this.hasMatchingValue = this.normalizedOptions.some(({ value }) => isValueOf(value, selection));

    const options = this.optionsLoading
      ? html`<span>Loading...</span>`
      : html`
          ${repeat(
            this.normalizedOptions,
            (opt: any) => opt?.value,
            (opt: any, index) => {
              const isChecked = isValueOf(opt.value, selection);
              const isFirstUnchecked = !this.hasMatchingValue && index === 0;
              const focusable = isChecked || isFirstUnchecked;
              // The radios share a name to form one group, and point at a form that does not
              // exist to stay out of the page's form: the element submits the value itself.
              return html`<label for=${`${this.domId}_${index}`}>
                <input
                  type="radio"
                  tabindex=${focusable ? '0' : '-1'}
                  id=${`${this.domId}_${index}`}
                  data-cy=${`${this.uid}_radiogroup_${index}`}
                  name=${this.domId}
                  form=${`${this.domId}_none`}
                  value=${String(opt.value)}
                  .checked=${live(isChecked)}
                  ?disabled=${templateData.disabled}
                  @click=${this.onClick}
                  @keydown=${this.onKeydown}
                  @change=${(event: Event) => this.valueChanged(event, index)}
                />
                ${opt.label}
              </label>`;
            },
          )}
        `;

    return html`
      ${addLabel(this, templateData, false, undefined, false)}

      <div
        class=${this.widgetClass}
        role="radiogroup"
        id=${this.domId}
        aria-labelledby=${templateData.label ? `${this.domId}_label` : nothing}
        aria-describedby=${templateData.hint ? `${this.domId}_hint` : nothing}
        aria-required=${this.required ? 'true' : nothing}
        aria-readonly=${this.readOnly ? 'true' : nothing}
        aria-invalid=${showsErrors(this.touched, this.errors) ? 'true' : nothing}
        aria-errormessage=${showsErrors(this.touched, this.errors)
          ? `${this.domId}_errors`
          : nothing}
        @focusout=${this.onFocusOut}
      >
        ${options}
      </div>

      ${addErrors(this, templateData)}
    `;
  }

  private get widgetClass(): string {
    if (this.appearance === 'segmented') return 'gui-widget gui-widget--segmented';
    return `gui-widget${this.direction === 'row' ? ' gui-widget--horizontal' : ''}`;
  }

  /**
   * The user picked the option at `index`. The text of the radio does not say which option it is,
   * because two options can have the same text as value.
   *
   * @internal
   */
  valueChanged(event: Event, index: number) {
    event.stopPropagation();

    if (!this.readOnly) {
      this.value = this.normalizedOptions[index]?.value;
      dispatchValue(this, this.value);
    }
  }

  /**
   * A read-only group stays focusable, so the click that would check a radio is cancelled
   * instead: the browser then restores the checked radio and fires no `change`.
   *
   * @internal
   */
  onClick(event: Event) {
    if (this.readOnly) event.preventDefault();
  }

  /**
   * The arrow keys check the next radio as they move to it, and Space checks the focused one:
   * a read-only group ignores them.
   *
   * @internal
   */
  onKeydown(event: KeyboardEvent) {
    if (this.readOnly && (event.key.startsWith('Arrow') || event.key === ' ')) {
      event.preventDefault();
    }
  }

  /**
   * The arrow keys and a click move focus from one radio to another: only focus that leaves the
   * group is a blur.
   *
   * @internal
   */
  onFocusOut(event: FocusEvent) {
    if (event.relatedTarget instanceof Node && this.contains(event.relatedTarget)) return;
    dispatchBlur(this);
  }
}

/** The events `gui-radiogroup` fires, with their types. */
export const GuiRadiogroupEvents = {
  ...valueEvents<GuiRadiogroup['value']>(),
};

declare global {
  interface HTMLElementTagNameMap {
    'gui-radiogroup': GuiRadiogroup;
  }
}

safeDefine('gui-radiogroup', GuiRadiogroup);
