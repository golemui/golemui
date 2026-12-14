/**
 * The prefixes of a reference. A reference is a text that names a thing defined outside the page
 * or dialog that holds it: the prefix, a dot, and the id of the thing. A name defined inside the
 * page or dialog, such as a state or the uid of a widget, has no prefix.
 *
 * `requests` names a request of the host. The document does not define requests.
 */
export const appReferencePrefixes = [
  'pages',
  'dialogs',
  'sources',
  'handlers',
  'requests',
  'app',
] as const;

/** One of the prefixes in `appReferencePrefixes`. */
export type AppReferencePrefix = (typeof appReferencePrefixes)[number];

/**
 * Names a page of the document.
 *
 * @example
 * const start: PageReference = 'pages.customers';
 */
export type PageReference = `pages.${string}`;

/**
 * Names a dialog of the document.
 *
 * @example
 * const dialog: DialogReference = 'dialogs.confirmDelete';
 */
export type DialogReference = `dialogs.${string}`;

/**
 * Names a source of the document.
 *
 * @example
 * const uses: SourceReference[] = ['sources.customer'];
 */
export type SourceReference = `sources.${string}`;

/**
 * Names a handler of the document.
 *
 * @example
 * const onSubmit: HandlerReference = 'handlers.saveCustomer';
 */
export type HandlerReference = `handlers.${string}`;

/**
 * Names a request of the host. The id of the request is the text after the first dot, and it
 * can hold more dots.
 *
 * @example
 * const request: RequestReference = 'requests.customers.update';
 */
export type RequestReference = `requests.${string}`;

/**
 * Names a value of the state of the app: a key that the key `app` of the document declares, or
 * a dot path below one.
 *
 * @example
 * const path: AppStateReference = 'app.lastSaved';
 */
export type AppStateReference = `app.${string}`;
