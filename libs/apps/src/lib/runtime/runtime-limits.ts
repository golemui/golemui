/**
 * The most widgets that data can make. A repeater makes its widgets for each row, so the data of
 * a server decides their number. A widget of a row with more than 100 keys and default values
 * counts as more than one.
 */
export const MOST_WIDGETS = 10_000;

/** The most rounds of work that one call can cause, see `createWorkQueue`. */
export const MOST_ROUNDS = 1_000;

/** The most issues that wait for the first `start()`, beside the warnings of the document. */
export const MOST_WAITING_ISSUES = 100;

/** The most batches of an agent that wait for the one that the runtime checks. */
export const MOST_WAITING_BATCHES = 100;

/** The most messages that wait for the component. */
export const MOST_WAITING_MESSAGES = 20;

/**
 * The milliseconds between the first failed load of a widget and the second load. The other widgets
 * of the page can fail in this time too, and the form loads all of them together.
 */
export const LOAD_AGAIN_DELAY = 500;
