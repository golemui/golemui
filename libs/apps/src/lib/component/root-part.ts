/** One part of {@link connectAppRoot}, such as the focus or the title of the document. */
export type RootPart = {
  /**
   * Follows a change of the view. It runs before the framework draws the change, so the old page
   * and the old dialog are still in the document.
   */
  update(): void;
  /** Ends each listener and each timer of the part. */
  end(): void;
};
