import { html, nothing, type PropertyValues, type TemplateResult } from 'lit';
import { property, state } from 'lit/decorators.js';
import { classMap } from 'lit/directives/class-map.js';
import { cspStyleMap } from '@golemui/lit-utils';
import { safeDefine } from '@golemui/lit-utils';
import { GUIAriaController } from '../controllers/aria.controller.js';
import { addErrors, addLabel, type ControlTemplateData } from '../utils/templates.js';
import { ARROW_CLOCKWISE_PATH, UPLOAD_PATH, X_CIRCLE_PATH, spinnerIcon } from '../utils/icons.js';
import { clampPct, errorMessage, matchesAccept, newId, parseAccept } from '../utils/file-upload.js';
import type { FileItem, UploadService } from '../types.js';
import { GuiFormControl, type GuiValidity } from '../gui-form-control.js';
import {
  dispatchBlur,
  dispatchInputError,
  dispatchValue,
  fires,
  valueEvents,
  type GuiInputErrorEventDetail,
} from '../utils/events.js';
import { message, requiredName } from '../utils/messages.js';

/** What <gui-file-upload> renders besides the control state: its presentation props. */
export type GuiFileUploadProps = {
  hint?: string;
};

/**
 * The single file upload widget; `GuiMultiFileUpload` extends it for arrays.
 *
 * A restored item with status `uploading` cannot resume: its `File` is gone.
 * The widget only renders it as failed with `interruptedMessage`. The value
 * is left as is and no `gui-change` fires, so the host never sees an untouched
 * form as edited. The value changes when the user removes the item.
 *
 * Server file cleanup belongs to the host; `uploadService.remove` is only a
 * courtesy on explicit user removals and single-file replacement. See the
 * `UploadService` doc in `../types.ts`.
 *
 * @fires gui-input - The user changed the value. `detail.value` is the new value.
 * @fires gui-change - The file changed: it was added, uploaded or removed. `detail.value` is the
 *   file, or `null`.
 * @fires gui-blur - Focus left the control.
 * @fires gui-input-error - A file was refused (its type or size) or its upload failed.
 *   `detail.message` is the error, or `''` when it clears; show it through `errors`.
 */
export class GuiFileUpload extends GuiFormControl {
  /** The form data path, forwarded to `uploadService.upload` as `ctx.path`. */
  @property({ type: String }) path: string | undefined = undefined;
  /** The file, with its upload status, or `null`. */
  @property({ type: Object }) value: FileItem | null | undefined = null;
  /** Provides the `uploadService` that uploads and removes files. */
  @property({ type: Object }) dependencies: { uploadService?: UploadService } | undefined =
    undefined;

  /** Icon class name of the upload button. */
  @property({ type: String }) icon: string | undefined = undefined;
  /**
   * Accepted file types, as MIME types (`image/*`) or extensions (`.pdf`). The attribute takes the
   * native comma list (`accept=".pdf,image/*"`) or a JSON array.
   */
  @property({ type: Array, converter: { fromAttribute: parseAccept } }) accept:
    | string[]
    | undefined = undefined;
  /** Largest accepted file, in bytes. */
  @property({ type: Number, attribute: 'max-size' }) maxSize: number | undefined = undefined;
  /** Text of the upload button. */
  @property({ type: String, attribute: 'button-label' }) buttonLabel: string | undefined =
    undefined;
  /**
   * Accessible name of the remove button. `{name}` is the file name. An empty value keeps the
   * default.
   */
  @property({ type: String, attribute: 'remove-aria-label' }) removeAriaLabel: string | undefined =
    undefined;
  /**
   * Accessible name of the cancel button of an upload in progress. `{name}` is the file name. An
   * empty value keeps the default.
   */
  @property({ type: String, attribute: 'cancel-aria-label' }) cancelAriaLabel: string | undefined =
    undefined;
  /**
   * Accessible name of the retry button. `{name}` is the file name. An empty value keeps the
   * default.
   */
  @property({ type: String, attribute: 'retry-aria-label' }) retryAriaLabel: string | undefined =
    undefined;
  /** Icon class name of the remove button, replacing the default ×. */
  @property({ type: String, attribute: 'remove-icon' }) removeIcon: string | undefined = undefined;
  /** Icon class name of the retry button. */
  @property({ type: String, attribute: 'retry-icon' }) retryIcon: string | undefined = undefined;
  /** Error for a file larger than `maxSize`. */
  @property({ type: String, attribute: 'max-size-message' }) maxSizeMessage: string | undefined =
    undefined;
  /** Error for a file whose type is not in `accept`. */
  @property({ type: String, attribute: 'accept-message' }) acceptMessage: string | undefined =
    undefined;
  /** Error for a file whose upload never finished. `{name}` is the file name. */
  @property({ type: String, attribute: 'interrupted-message' }) interruptedMessage:
    | string
    | undefined = undefined;
  /** Text shown when no `uploadService` is provided. */
  @property({ type: String, attribute: 'missing-service-message' }) missingServiceMessage:
    | string
    | undefined = undefined;
  /** Announcement after a file uploads. `{name}` is the file name. */
  @property({ type: String, attribute: 'uploaded-message' }) uploadedMessage: string | undefined =
    undefined;
  /** Announcement after a file is removed. `{name}` is the file name. */
  @property({ type: String, attribute: 'removed-message' }) removedMessage: string | undefined =
    undefined;
  /** Announcement after an upload fails. `{name}` is the file name. */
  @property({ type: String, attribute: 'failed-message' }) failedMessage: string | undefined =
    undefined;
  /** Error that blocks a native form submit while a file is still uploading. */
  @property({ type: String, attribute: 'pending-message' }) pendingMessage: string | undefined =
    undefined;
  /**
   * Error that blocks a native form submit while a file failed to upload. `{name}` is the file
   * name.
   */
  @property({ type: String, attribute: 'upload-error-message' }) uploadErrorMessage:
    | string
    | undefined = undefined;

  /** Progress of the active upload, 0..100. */
  @state() protected _pct = 0;
  /** Ids whose `uploadService.remove()` is in flight (reassigned, never mutated). */
  @state() protected _removingIds: ReadonlySet<string> = new Set();
  /** A rejected `uploadService.remove`, shown in the bar until retried. */
  @state() protected _removeError: { id: string; message: string } | null = null;
  @state() protected _announcement = '';
  @state() protected _dragover = false;

  /** The picked `File`s, kept only while retry is possible. Never emitted. */
  protected _files = new Map<string, File>();
  protected _abort: AbortController | null = null;
  /** Id of the item whose upload is in flight; reactive so the bar switches to progress mode. */
  @state() protected _activeId: string | null = null;
  private _serviceErrorLogged = false;

  private ariaController = new GUIAriaController(this, {
    requiresLabel: true,
    getTargets: () => this.querySelector('.gui-file-upload__box') as HTMLElement | null,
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

  override disconnectedCallback() {
    super.disconnectedCallback();
    this._abort?.abort();
    this._abort = null;
    this._activeId = null;
  }

  /**
   * A file that failed or is still uploading has no data to submit, so it blocks a native submit,
   * as the Forms file validators do. Then `required`.
   */
  protected override validate(): GuiValidity | null {
    const items = this.getItems();
    const failed = items.find((item) => item.status === 'error');
    if (failed) {
      return {
        flags: { customError: true },
        message: requiredName('uploadErrored', this.uploadErrorMessage, { name: failed.name }),
      };
    }
    if (items.some((item) => item.status !== 'uploaded')) {
      return {
        flags: { customError: true },
        message: requiredName('uploadPending', this.pendingMessage),
      };
    }
    return super.validate();
  }

  // ─── Value access (overridden by the multi variant) ──────────────────────

  protected isMultiple(): boolean {
    return false;
  }

  protected getItems(): FileItem[] {
    return this.value ? [this.value] : [];
  }

  protected commit(items: FileItem[]) {
    const next = items[0] ?? null;
    this.value = next;
    this.emitChange(next);
  }

  protected emitChange(value: unknown) {
    dispatchValue(this, value);
  }

  /**
   * Adds picked or dropped files. The single widget replaces its current
   * file: an in-flight upload is aborted and an uploaded file is removed on
   * the server in the background (the user's intent is the new file, so the
   * new upload is not held back by that call).
   */
  protected acceptFiles(files: File[]) {
    const file = files[0];
    if (!file) return;

    const previous = this.getItems()[0];
    if (previous) {
      if (previous.id === this._activeId) {
        this.abortActive();
      } else if (previous.status === 'uploaded') {
        this.getService()
          ?.remove?.(previous)
          .catch((err) => console.warn('[gui-file-upload] remove failed', err));
      }
      this._files.delete(previous.id);
    }
    this._removeError = null;
    this.commit([this.createItem(file)]);
  }

  protected getDefaultButtonLabel(): string {
    return message('uploadFile');
  }

  /** The text on the right of the bar while uploading. */
  protected renderCounter(_item: FileItem): string {
    return `${this._pct}%`;
  }

  /** Uploaded items rendered outside the bar — nothing for the single widget. */
  protected renderUploaded(_items: FileItem[]): TemplateResult | typeof nothing {
    return nothing;
  }

  // ─── Queue ───────────────────────────────────────────────────────────────

  /**
   * The item shown in the bar. The single widget always shows its one item
   * there (name + remove once uploaded); the multi widget shows a failed
   * removal first, else the first item not yet uploaded.
   */
  protected getBarItem(): FileItem | undefined {
    const items = this.getItems();
    if (!this.isMultiple()) return items[0];
    if (this._removeError) {
      const failed = items.find((item) => item.id === this._removeError?.id);
      if (failed) return failed;
    }
    return items.find((item) => item.status !== 'uploaded');
  }

  protected override updated(changed: PropertyValues) {
    super.updated(changed);
    this.pumpQueue();
    this.syncInputError();
  }

  private _lastInputError = '';

  private syncInputError() {
    const barItem = this.getBarItem();
    const item = barItem && this.presentItem(barItem);
    const errorMessage =
      this._removeError?.message ??
      (item?.status === 'error' ? (item.error ?? message('uploadFailed')) : '');
    if (errorMessage === this._lastInputError) return;
    this._lastInputError = errorMessage;
    dispatchInputError(this, errorMessage);
  }

  /**
   * Starts the next upload when nothing is in flight. Driven by every value
   * change. Only the FIRST item that is not uploaded may start: a failed item
   * ahead of it pauses the queue until it is retried or removed.
   */
  private pumpQueue() {
    if (this._activeId || !this.getService()) return;
    const next = this.getItems().find((item) => item.status !== 'uploaded');
    if (next?.status === 'uploading' && this._files.has(next.id)) {
      void this.startUpload(next);
    }
  }

  private async startUpload(item: FileItem) {
    const file = this._files.get(item.id);
    const service = this.getService();
    if (!file || !service) return;

    const controller = new AbortController();
    this._abort = controller;
    this._activeId = item.id;
    this._pct = 0;

    try {
      const data = await service.upload(file, {
        id: item.id,
        path: this.path ?? '',
        onProgress: (pct) => {
          if (this._activeId === item.id) this._pct = clampPct(pct);
        },
        signal: controller.signal,
      });
      if (controller.signal.aborted) return;
      this._files.delete(item.id);
      this.finishActive(item.id);
      this.updateItem(item.id, (current) => ({
        id: current.id,
        name: current.name,
        size: current.size,
        type: current.type,
        status: 'uploaded',
        data,
      }));
      this.announce(message('fileUploaded', this.uploadedMessage, { name: item.name }));
    } catch (err) {
      if (controller.signal.aborted) return;
      this.finishActive(item.id);
      this.updateItem(item.id, (current) => ({
        ...current,
        status: 'error',
        error: errorMessage(err, message('uploadFailed')),
      }));
      this.announce(message('fileFailed', this.failedMessage, { name: item.name }));
    }
  }

  private finishActive(id: string) {
    if (this._activeId !== id) return;
    this._activeId = null;
    this._abort = null;
    this._pct = 0;
  }

  private abortActive() {
    this._abort?.abort();
    this._abort = null;
    this._activeId = null;
    this._pct = 0;
  }

  /** Recomputes from the CURRENT items so a late resolution never clobbers newer state. */
  protected updateItem(id: string, patch: (current: FileItem) => FileItem) {
    let found = false;
    const items = this.getItems().map((item) => {
      if (item.id !== id) return item;
      found = true;
      return patch(item);
    });
    if (found) this.commit(items);
  }

  // ─── Actions ─────────────────────────────────────────────────────────────

  protected createItem(file: File): FileItem {
    const id = newId();
    const rejection = this.checkFile(file);
    if (rejection) {
      return {
        id,
        name: file.name,
        size: file.size,
        type: file.type,
        status: 'error',
        error: rejection,
      };
    }
    this._files.set(id, file);
    return { id, name: file.name, size: file.size, type: file.type, status: 'uploading' };
  }

  /** Pre-upload gates against the `File`; returns the reason when refused. */
  protected checkFile(file: File): string | undefined {
    if (this.accept && this.accept.length > 0 && !matchesAccept(file, this.accept)) {
      return message('fileTypeNotAccepted', this.acceptMessage);
    }
    if (typeof this.maxSize === 'number' && file.size > this.maxSize) {
      return message('fileTooLarge', this.maxSizeMessage);
    }
    return undefined;
  }

  protected cancel(item: FileItem) {
    if (item.id !== this._activeId) return;
    this.abortActive();
    this._files.delete(item.id);
    this.commit(this.getItems().filter((current) => current.id !== item.id));
    void this.focusAfterRemoval();
  }

  protected async removeItem(item: FileItem) {
    if (this._removingIds.has(item.id)) return;
    const service = this.getService();

    if (item.status === 'uploaded' && service?.remove) {
      this._removingIds = new Set([...this._removingIds, item.id]);
      this._removeError = null;
      try {
        await service.remove(item);
      } catch (err) {
        this._removeError = { id: item.id, message: errorMessage(err, message('removeFailed')) };
        return;
      } finally {
        const next = new Set(this._removingIds);
        next.delete(item.id);
        this._removingIds = next;
      }
    }

    this._files.delete(item.id);
    if (this._removeError?.id === item.id) this._removeError = null;
    this.commit(this.getItems().filter((current) => current.id !== item.id));
    this.announce(message('fileRemoved', this.removedMessage, { name: item.name }));
    void this.focusAfterRemoval();
  }

  protected retry(item: FileItem) {
    if (this._removeError?.id === item.id) {
      void this.removeItem(item);
      return;
    }
    if (item.status !== 'error' || !this._files.has(item.id)) return;
    this.updateItem(item.id, (current) => ({
      id: current.id,
      name: current.name,
      size: current.size,
      type: current.type,
      status: 'uploading',
    }));
    void this.focusBarAction();
  }

  private async focusBarAction() {
    await this.updateComplete;
    this.querySelector<HTMLElement>(
      '.gui-file-upload__bar .gui-file-upload__action:not(.gui-file-upload__action--retry)',
    )?.focus();
  }

  protected canRetry(item: FileItem): boolean {
    return (
      this._removeError?.id === item.id || (item.status === 'error' && this._files.has(item.id))
    );
  }

  private onAction(item: FileItem) {
    if (item.id === this._activeId) {
      this.cancel(item);
    } else {
      void this.removeItem(item);
    }
  }

  // ─── Helpers ─────────────────────────────────────────────────────────────

  protected getService() {
    return this.dependencies?.uploadService;
  }

  protected isInteractive(): boolean {
    return !this.disabled && !this.readOnly && !!this.getService();
  }

  protected async announce(text: string) {
    // Clear first so repeating the same text is announced again.
    this._announcement = '';
    await this.updateComplete;
    this._announcement = text;
  }

  protected async focusAfterRemoval() {
    await this.updateComplete;
    const button = this.querySelector<HTMLElement>('.gui-file-upload__button');
    if (button) {
      button.focus();
      return;
    }
    this.querySelector<HTMLElement>('.gui-file-upload__action')?.focus();
  }

  protected openPicker() {
    if (!this.isInteractive()) return;
    this.querySelector<HTMLInputElement>('input[type="file"]')?.click();
  }

  private onInputChange = (e: Event) => {
    // The native change must not reach the wrapper, which reads `detail.value`.
    e.stopPropagation();
    const input = e.target as HTMLInputElement;
    const files = Array.from(input.files ?? []);
    input.value = '';
    if (files.length) this.acceptFiles(files);
  };

  private onDragOver = (e: DragEvent) => {
    if (!this.isInteractive()) return;
    e.preventDefault();
    this._dragover = true;
  };

  private onDragLeave = () => {
    this._dragover = false;
  };

  private onDrop = (e: DragEvent) => {
    this._dragover = false;
    if (!this.isInteractive()) return;
    e.preventDefault();
    const files = Array.from(e.dataTransfer?.files ?? []);
    if (files.length) this.acceptFiles(files);
  };

  private onFocusOut = (e: FocusEvent) => {
    const next = e.relatedTarget as Node | null;
    if (next && this.contains(next)) return;
    dispatchBlur(this);
  };

  // ─── Rendering ───────────────────────────────────────────────────────────

  protected override willUpdate(changed: PropertyValues) {
    super.willUpdate(changed);
    // Checked once the host has passed its dependencies (a form always passes them). A
    // framework that hydrates server markup, such as Vue, sets them after the first update.
    if (this.dependencies !== undefined && !this.getService() && !this._serviceErrorLogged) {
      this._serviceErrorLogged = true;
      console.error(
        `[gui-file-upload] widget "${this.uid}" has no uploadService. Provide one through the form's dependencies: { uploadService: { upload, remove? } }.`,
      );
    }
  }

  /** A restored item that was mid-upload when its session ended; it can never resume. */
  protected isOrphaned(item: FileItem): boolean {
    return item.status === 'uploading' && item.id !== this._activeId && !this._files.has(item.id);
  }

  /**
   * The item as displayed. An orphaned item reads as failed with the
   * interrupted message while the value keeps `uploading` (see the class doc).
   */
  protected presentItem(item: FileItem): FileItem {
    if (!this.isOrphaned(item)) return item;
    return {
      ...item,
      status: 'error',
      error: message('uploadInterrupted', this.interruptedMessage, { name: item.name }),
    };
  }

  override render() {
    const items = this.getItems();
    const barItem = this.getBarItem();
    const uploaded = items.filter((item) => item.status === 'uploaded' && item.id !== barItem?.id);
    const hasService = !!this.getService();
    // A read-only field only shows its files: it uploads nothing, so it needs no service, and its
    // file names keep the contrast of an active field.
    const missingService = !hasService && !this.readOnly;
    const showButton =
      hasService && !this.readOnly && !barItem && (this.isMultiple() || items.length === 0);

    const templateData: ControlTemplateData<FileItem[]> & GuiFileUploadProps = {
      label: this.label,
      hint: this.hint,
      errors: this.errors,
      touched: this.touched,
      required: this.required,
      disabled: this.disabled,
      readonly: this.readOnly,
      value: items,
    };

    return html`
      ${addLabel(this, templateData, false, undefined, false)}

      <div class="gui-widget">
        <div
          class=${classMap({
            'gui-widget-input': true,
            'gui-file-upload__box': true,
            'gui-file-upload__box--icon': !!this.icon,
            'gui-file-upload__box--dragover': this._dragover,
            'gui-file-upload__box--disabled': !!this.disabled || missingService,
            'gui-file-upload__box--readonly': !!this.readOnly,
          })}
          data-cy=${`${this.uid}_file-box`}
          role="group"
          aria-labelledby=${`${this.domId}_label`}
          @dragover=${this.onDragOver}
          @dragleave=${this.onDragLeave}
          @drop=${this.onDrop}
          @focusout=${this.onFocusOut}
        >
          ${this.icon
            ? html`<span
                class=${`gui-widget-icon ${this.icon}`}
                data-icon=${this.icon}
                aria-hidden="true"
              ></span>`
            : nothing}
          ${this.renderUploaded(uploaded)}
          ${barItem ? this.renderBar(this.presentItem(barItem)) : nothing}
          ${showButton ? this.renderButton() : nothing}
          ${missingService
            ? html`<div
                class="gui-file-upload__service-error"
                role="alert"
                data-cy=${`${this.uid}_file-service-error`}
              >
                ${message('missingUploadService', this.missingServiceMessage)}
              </div>`
            : nothing}

          <!-- The upload button opens it: hidden from assistive technology, which uses the button. -->
          <input
            type="file"
            class="gui-visually-hidden gui-file-upload__input"
            id=${this.domId}
            data-cy=${`${this.uid}_file-input`}
            tabindex="-1"
            aria-hidden="true"
            ?multiple=${this.isMultiple()}
            accept=${this.accept?.length ? this.accept.join(',') : nothing}
            ?disabled=${this.disabled || this.readOnly || !hasService}
            @change=${this.onInputChange}
          />
        </div>
      </div>

      <div
        class="gui-visually-hidden"
        role="status"
        aria-live="polite"
        data-cy=${`${this.uid}_file-status`}
      >
        ${this._announcement}
      </div>

      ${this.required
        ? // Neither the group nor its button allows aria-required, and the label's marker is
          // hidden from assistive technology: the upload button reads this as its description.
          // Hidden, since aria-describedby reads hidden elements too.
          html`<span id=${`${this.domId}_required`} hidden>${requiredName('fileRequired')}</span>`
        : nothing}
      ${addErrors(this, templateData)}
    `;
  }

  protected renderButton() {
    return html`<button
      type="button"
      class="gui-file-upload__button"
      data-cy=${`${this.uid}_file-button`}
      aria-describedby=${this.required ? `${this.domId}_required` : nothing}
      ?disabled=${this.disabled}
      @click=${this.openPicker}
    >
      <svg
        xmlns="http://www.w3.org/2000/svg"
        width="16"
        height="16"
        viewBox="0 0 256 256"
        fill="currentColor"
        aria-hidden="true"
      >
        <path d=${UPLOAD_PATH}></path>
      </svg>
      <span>${this.buttonLabel ?? this.getDefaultButtonLabel()}</span>
    </button>`;
  }

  protected renderBar(item: FileItem) {
    const uploading = item.id === this._activeId;
    const pending = item.status === 'uploading' && !uploading;
    const removing = this._removingIds.has(item.id);
    const removeFailed = this._removeError?.id === item.id;
    const showError = item.status === 'error' || removeFailed;
    const pct = uploading ? this._pct : 0;
    const meta =
      uploading || pending
        ? html`<span class="gui-file-upload__pct" data-cy=${`${this.uid}_file-pct`}>
            ${uploading ? this.renderCounter(item) : nothing}
          </span>`
        : nothing;
    const text = html`<span class="gui-file-upload__name" data-cy=${`${this.uid}_file-name`}
        >${item.name}</span
      >${meta}`;
    const actionLabel = uploading
      ? requiredName('cancelFile', this.cancelAriaLabel, { name: item.name })
      : requiredName('removeFile', this.removeAriaLabel, { name: item.name });

    return html`<div
      class=${classMap({
        'gui-file-upload__bar': true,
        'gui-file-upload__bar--uploading': uploading,
        'gui-file-upload__bar--pending': pending,
        'gui-file-upload__bar--error': showError,
        'gui-file-upload__bar--removing': removing,
      })}
      data-cy=${`${this.uid}_file-bar`}
      data-status=${showError ? 'error' : item.status}
      style=${cspStyleMap({ '--gui-upload-pct': `${pct}%` })}
      role=${uploading ? 'progressbar' : nothing}
      aria-valuemin=${uploading ? '0' : nothing}
      aria-valuemax=${uploading ? '100' : nothing}
      aria-valuenow=${uploading ? String(pct) : nothing}
      aria-valuetext=${uploading ? `${item.name}, ${pct}%` : nothing}
      aria-busy=${removing ? 'true' : nothing}
    >
      <span class="gui-file-upload__fill" aria-hidden="true"></span>
      <span class="gui-file-upload__text">
        <span class="gui-file-upload__text-base">${text}</span>
        ${uploading
          ? // The text over the fill, clipped to its width. Only while uploading: clipped to
            // nothing, it would still be there for tools that ignore the clip.
            html`<span class="gui-file-upload__text-overlay" aria-hidden="true">${text}</span>`
          : nothing}
      </span>
      ${showError && this.canRetry(item) && !this.readOnly
        ? html`<button
            type="button"
            class="gui-file-upload__action gui-file-upload__action--retry"
            data-cy=${`${this.uid}_file-retry`}
            aria-label=${requiredName('retryFile', this.retryAriaLabel, { name: item.name })}
            ?disabled=${this.disabled || removing}
            @click=${() => this.retry(item)}
          >
            ${this.retryIcon
              ? html`<span
                  class=${`gui-widget-icon ${this.retryIcon}`}
                  data-icon=${this.retryIcon}
                  aria-hidden="true"
                ></span>`
              : html`<svg
                  xmlns="http://www.w3.org/2000/svg"
                  width="16"
                  height="16"
                  viewBox="0 0 256 256"
                  fill="currentColor"
                  aria-hidden="true"
                >
                  <path d=${ARROW_CLOCKWISE_PATH}></path>
                </svg>`}
          </button>`
        : nothing}
      ${!this.readOnly
        ? html`<button
            type="button"
            class=${classMap({
              'gui-file-upload__action': true,
              'gui-file-upload__action--busy': removing,
            })}
            data-cy=${`${this.uid}_file-remove`}
            aria-label=${actionLabel}
            ?disabled=${this.disabled || removing}
            @click=${() => this.onAction(item)}
          >
            ${removing
              ? html`<span
                  class="gui-file-upload__spinner gui-spinner"
                  data-cy=${`${this.uid}_file-busy`}
                  aria-hidden="true"
                  >${spinnerIcon()}</span
                >`
              : this.removeIcon
                ? html`<span
                    class=${`gui-widget-icon ${this.removeIcon}`}
                    data-icon=${this.removeIcon}
                    aria-hidden="true"
                  ></span>`
                : html`<svg
                    xmlns="http://www.w3.org/2000/svg"
                    width="16"
                    height="16"
                    viewBox="0 0 256 256"
                    fill="currentColor"
                    aria-hidden="true"
                  >
                    <path d=${X_CIRCLE_PATH}></path>
                  </svg>`}
          </button>`
        : nothing}
    </div>`;
  }
}

/** The events `gui-file-upload` fires, with their types. */
export const GuiFileUploadEvents = {
  ...valueEvents<GuiFileUpload['value']>(),
  'gui-input-error': fires<CustomEvent<GuiInputErrorEventDetail>>(),
};

declare global {
  interface HTMLElementTagNameMap {
    'gui-file-upload': GuiFileUpload;
  }
}

safeDefine('gui-file-upload', GuiFileUpload);
