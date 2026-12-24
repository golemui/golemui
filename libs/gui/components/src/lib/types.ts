// ─── Value types ───
//
// What the gui-* elements hold in `value` and take in their option and item props. They belong
// to the elements, so the components need no form package; @golemui/gui-shared re-exports them
// for form definitions.

/** A selected date range. Both ends are ISO dates (`YYYY-MM-DD`); `end` is unset while picking. */
export interface DateRange {
  start: string;
  end?: string;
}

/** A date range with both ends, as ISO dates (`YYYY-MM-DD`): the value of the single range elements. */
export interface CompleteDateRange {
  start: string;
  end: string;
}

/**
 * A selected date-time range value. Both ends are local ISO date-time strings
 * (`YYYY-MM-DDTHH:mm:ss`).
 */
export interface DateTimeRange {
  start: string;
  end: string;
}

/**
 * A time range value (also the base of {@link DisabledTimeRange}).
 */
export type TimeRange = {
  start: string;
  end: string;
};

export type DisabledTimeRange = TimeRange & {
  /** ISO date (YYYY-MM-DD): the range only applies on that date. */
  date?: string;
  /** Weekday numbers as returned by Date.prototype.getDay(): 0=Sunday … 6=Saturday. */
  weekdays?: number[];
};

export type OptionValue = string | number;

export type Option = {
  label: string;
  value: OptionValue;
};

/**
 * An option as you give it to `gui-select` or `gui-radiogroup`: a value, which is both its text
 * and its value, a `{ label, value }` object, or any object whose text and value `label-field`
 * and `value-field` name.
 */
export type OptionInput = OptionValue | object;

/**
 * An item as you give it to `gui-list` or `gui-multi-list`: a value, or any object whose value
 * `value-field` names (`value` by default). The list turns each one into a {@link ListItem}.
 */
export type ListItemInput = OptionValue | object;

export type ListItem<T> = {
  template: T;
  value: OptionValue;
  /** Disabled items render greyed out, are skipped by keyboard navigation and cannot be selected */
  disabled?: boolean;
};

/**
 * An item of a list as it renders: the item, where it is, and its state. `gui-list` and
 * `gui-multi-list` report the items in view this way, so an option renders from one entry.
 */
export type GuiVisibleItem<T = unknown> = {
  /** The item as you gave it: a value or your object. */
  template: T;
  /** The item's value. */
  value: OptionValue;
  /** The item's index in `items`. */
  index: number;
  /** The option's id, `<uid>-item-<index>`: the list points `aria-activedescendant` at it. */
  id: string;
  /** The item is selected. */
  selected: boolean;
  /** The item is the active one, the one the keyboard is on. */
  focused: boolean;
  /** The item can't be picked: it is disabled, or the whole list is. */
  disabled: boolean;
};

/**
 * Upload lifecycle of one file as tracked in the form value. `uploading` and
 * `error` items block submission while `blockPendingUploads` is on (the
 * default) so a half-finished upload can never be submitted silently.
 */
export type FileStatus = 'uploading' | 'uploaded' | 'error';

/**
 * The value held by the `fileUpload` (one item or `null`) and
 * `multiFileUpload` (an array) widgets. It is plain JSON: the `File` object
 * never enters the form state, only this envelope does. `data` is whatever the
 * host's `uploadService.upload` resolved with, stored verbatim, so a submit
 * payload carries exactly what the host's own endpoint returned.
 */
export type FileItem<TData = unknown> = {
  /** Synthetic id generated when the file is added; stable across progress/retry. */
  id: string;
  name: string;
  /** Size in bytes. */
  size: number;
  /** Best-effort MIME type as reported by the browser. */
  type: string;
  status: FileStatus;
  /** Human-readable reason when `status === 'error'`. */
  error?: string;
  /** The server response, verbatim. */
  data?: TData;
};

// ─── Services ───
//
// Third-party capabilities an element needs but does not ship, provided by the host through the
// element's `dependencies` property.

/**
 * Transport for the file upload widgets, provided by the host. The widget
 * calls `upload` as soon as a file is picked and stores the resolved value in
 * `FileItem.data`; `remove` (optional) is awaited when the user removes an
 * uploaded file so the server can delete it.
 *
 * Server file cleanup is the host's job. `remove` runs only on that explicit
 * user removal and when the single-file widget replaces its file with a new
 * pick (not awaited, a failure is only logged). A deleted repeater row, a
 * field pruned by a state, `setData`, a config replacement or an abandoned
 * form all leave the file on the server: the widget cannot know which of
 * those makes it unwanted. Treat every `upload` result as provisional and
 * reconcile server files against the submitted value.
 *
 * Keep the object reference stable (module level or memoized): a new form
 * `config` identity re-initializes the form.
 *
 * `TData` is what `upload` resolves with, so `remove` reads it typed: an
 * `UploadService<{ url: string }>` gets `item.data?.url`.
 */
export type UploadService<TData = unknown> = {
  upload(
    file: File,
    ctx: {
      id: string;
      path: string;
      onProgress?: (percentage: number) => void;
      signal: AbortSignal;
    },
  ): Promise<TData>;
  remove?(item: FileItem<TData>): Promise<void>;
};

declare const sanitizedHtmlBrand: unique symbol;

/**
 * HTML that is safe to insert into the page. Only a cast creates it, and nothing checks the
 * content. The cast marks the place where the host sanitizes the HTML or trusts its source.
 */
export type SanitizedHtml = string & { readonly [sanitizedHtmlBrand]: true };

/**
 * Converts markdown to HTML for `gui-markdown-text` and the `gui-markdown` preview.
 *
 * The elements insert the result as HTML without sanitizing it. When the markdown can come from
 * users or stored data, `parse` must remove raw HTML and `javascript:` links. Snarkdown and Marked
 * keep both, so sanitize their output. Micromark and markdown-it escape both with their default
 * options. With server rendering, `parse` also runs in Node.
 *
 * An image sends a request to its server with no click. In a form or an app that comes from someone
 * else, such as a language model, the address of a Markdown image can have a value that the user
 * typed: `![](https://a.example.com/{{ $form.card }})`. No option of GolemUI checks this address.
 * So `parse` removes the images of other servers, or the page has the header
 * `Content-Security-Policy` with `img-src` and the servers that you allow.
 *
 * @example
 * import snarkdown from 'snarkdown';
 *
 * const markdown: MarkdownParser = {
 *   // `sanitizeHtml` is your HTML sanitizer.
 *   parse: (md) => sanitizeHtml(snarkdown(md)) as SanitizedHtml,
 * };
 */
export type MarkdownParser = {
  parse: (markdown: string) => SanitizedHtml;
};
