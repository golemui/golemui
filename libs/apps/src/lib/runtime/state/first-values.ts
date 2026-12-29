import { describeValue, isPlainObject, kindOfValue } from '../../decode/describe-value.js';
import { childPointer } from '../../decode/json-pointer.js';
import type { JsonObject } from '../../format/json-value.js';
import type { AppRuntimeIssue } from '../app-runtime-issue.js';
import { shapeOfSurface } from '../compile/surface-shape.js';
import { type JsonCopy, jsonCopyOf } from '../json-copy.js';
import type { AppState, RuntimeCore } from '../runtime-core.js';
import { writeFaults } from '../requests/call-request.js';
import { codeOfFault, WHERE_CAUSE_IS, WHERE_PLACES_ARE } from '../secrets/cause-of-expression.js';
import { secretPlacesOf, writesRedactedText } from '../secrets/secret-places.js';
import { type IssuePlace, pointerOfPlace, wordsForPlace } from '../surface/surface-errors.js';

const PAGE_OPENS = 'The page opens without it.';

/**
 * Computes the first values of the page that opens now, from the key `data` of the page. A later
 * change of the state does not change them, so the caller calls the function one time for each
 * visit.
 *
 * @param state - The state of the app. Its page is the one that opens.
 * @param core - What the function needs from the runtime.
 * @returns A copy of the values, with no key for a value `undefined`. For a fault it reports an
 * issue and gives an empty object, so the page opens and each input keeps its `defaultValue`.
 */
export function firstValuesOfPage(
  { document, page, route, app }: AppState,
  { evaluate, report, options }: Pick<RuntimeCore, 'evaluate' | 'report' | 'options'>,
): JsonObject {
  const { data, body } = document.pages[page.id];
  if (data === undefined) {
    return {};
  }
  const place: IssuePlace = { page: `pages.${page.id}` };
  const owner = `The "data"${wordsForPlace(place)}`;
  const withFault = (code: AppRuntimeIssue['code'], fault: string): JsonObject => {
    report({
      code,
      severity: 'error',
      message: `${owner} ${fault}`,
      path: childPointer(pointerOfPlace(place), 'data'),
      ...place,
    });
    return {};
  };
  let computed: unknown;
  let copy: JsonCopy;
  try {
    computed = evaluate(data, { $route: route, $app: app });
    // Here too, because the copy runs the getters of an object that a function of the host gave.
    copy = jsonCopyOf(computed, 'leaveOut');
    // The size limit does not count what a getter gives, so it runs again for the copy.
    evaluate('{{ $copy }}', { $copy: copy.ok ? copy.value : null });
  } catch (failure) {
    return withFault(
      codeOfFault(failure, options),
      `cannot be computed. ${PAGE_OPENS} ${WHERE_CAUSE_IS}`,
    );
  }
  // One `{{ }}` can read a key of `app` that has no value yet.
  if (computed === undefined || computed === null) {
    return {};
  }
  if (!isPlainObject(computed)) {
    const gave = `the expression gave ${kindOfValue(computed)}`;
    return withFault('INVALID_TYPE', `must be an object, and ${gave}. ${PAGE_OPENS}`);
  }
  if (!copy.ok) {
    const { found } = copy.faults[0];
    if (options.devTools) {
      writeFaults(copy.faults, owner);
    }
    // The copy leaves out each key with `undefined`, so only a list can still have one.
    const holds = found === describeValue(undefined) ? 'a list with an undefined item' : found;
    return withFault(
      'INVALID_TYPE',
      `must be JSON, and it holds ${holds}. ${PAGE_OPENS} ${WHERE_PLACES_ARE}`,
    );
  }
  // A step can write the data of an event into `app`, with `[redacted]` in the place of a password. A
  // later request would send this text as the password.
  const places = secretPlacesOf(shapeOfSurface(body, options.catalog).data);
  if (writesRedactedText(places, copy.value)) {
    return withFault(
      'INVALID_VALUE',
      `has "[redacted]" in the place of a secret value. ${PAGE_OPENS}`,
    );
  }
  return copy.value as JsonObject;
}
