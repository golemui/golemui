/**
 * The `code` of the health of a page or dialog whose first data makes too many widgets, for example
 * a list of 50,000 rows for a repeater. The user sees an error view and no form, and nothing is
 * sent. Smaller data of the source of a draft ends this state. For one page body the host creates
 * the runtime again with smaller data, because `updateData` changes only the inputs that it names.
 * For the `data` of a page it ends at the next visit with smaller data.
 *
 * The codes below 100 belong to core, and the ones from 100 to 999 to the runtime. A host uses a
 * code from 1000.
 */
export const tooManyRowsHealthCode = 100;
