/**
 * @internal Used by the framework card layouts, not part of the end-user public API.
 *
 * The regions of the card layout, which the four adapters must fill the same way.
 */
import { isDevMode } from '@golemui/core/internals';
import type { CardHeadingLevel, CardVariant } from '../widget.props.js';
import { repeaterIndexSuffix } from './repeater.js';

/** A widget as the adapters receive it: its uid is all the card needs here. */
type WithUid = { uid: string };

/** The props of a card that name its children. */
export type CardRegion = 'media' | 'body' | 'footer';

/** The regions in the order the card renders them. */
export const CARD_REGIONS: readonly CardRegion[] = ['media', 'body', 'footer'];

/**
 * A mistake in how a card's regions name its children. The card still renders what is right: a
 * region that names no child is left out, a child named twice renders in its first region only,
 * and a child in no region is not rendered.
 */
export type CardRegionProblem =
  /** `region` names `uid`, which is not a direct child of the card. */
  | { problem: 'unknownChild'; region: CardRegion; uid: string }
  /** More than one region names the child `uid`. */
  | { problem: 'sharedChild'; regions: CardRegion[]; uid: string }
  /** No region names the child `uid`. */
  | { problem: 'unplacedChild'; uid: string };

/** The child each region renders now, and the mistakes in the definition. */
export type CardRegions<Child> = Partial<Record<CardRegion, Child>> & {
  problems: CardRegionProblem[];
};

/**
 * The child of each region of a card. The props name the children by the uids of the definition,
 * so a card in a repeater row finds its rendered children by the row's suffix. A child that a
 * state hides leaves its region out, with no problem.
 *
 * @param layoutUid - The card's uid, row index suffix included.
 * @param props - The card's props: `media`, `body` and `footer` hold child uids.
 * @param definition - The card's children as defined.
 * @param rendered - The children the form renders now.
 * @example
 * cardRegions('plan', { body: 'text' }, [{ uid: 'text' }], [text]); // { body: text, problems: [] }
 */
export function cardRegions<Child extends WithUid>(
  layoutUid: string,
  props: Partial<Record<CardRegion, unknown>>,
  definition: readonly WithUid[] | undefined,
  rendered: readonly Child[],
): CardRegions<Child> {
  const suffix = repeaterIndexSuffix(layoutUid);
  // The uids of the definition, as the props name them: without the row's suffix.
  const unsuffixed = (uid: string) =>
    suffix !== '' && uid.endsWith(suffix) ? uid.slice(0, -suffix.length) : uid;
  const defined = new Set((definition ?? []).map((child) => unsuffixed(child.uid)));
  const regions: CardRegions<Child> = { problems: [] };
  const named = new Map<string, CardRegion[]>();

  for (const region of CARD_REGIONS) {
    const uid = props[region];
    if (typeof uid !== 'string' || uid === '') continue;
    if (!defined.has(uid)) {
      regions.problems.push({ problem: 'unknownChild', region, uid });
      continue;
    }
    const namedBy = named.get(uid) ?? [];
    named.set(uid, [...namedBy, region]);
    if (namedBy.length > 0) continue;
    const child = rendered.find((each) => each.uid === uid || each.uid === `${uid}${suffix}`);
    if (child) regions[region] = child;
  }

  for (const [uid, namedBy] of named) {
    if (namedBy.length > 1)
      regions.problems.push({ problem: 'sharedChild', regions: namedBy, uid });
  }
  for (const uid of defined) {
    if (!named.has(uid)) regions.problems.push({ problem: 'unplacedChild', uid });
  }
  return regions;
}

/**
 * What a problem means for the card, in a sentence for the console.
 *
 * @param cardUid - The card's uid, as defined.
 */
export function cardProblemMessage(cardUid: string, problem: CardRegionProblem): string {
  const card = `The card "${cardUid}"`;
  switch (problem.problem) {
    case 'unknownChild':
      return (
        `${card} names "${problem.uid}" in \`${problem.region}\`, but has no child with that ` +
        `uid, so it renders no ${problem.region}.`
      );
    case 'sharedChild':
      return (
        `${card} names "${problem.uid}" in ${problem.regions.map((r) => `\`${r}\``).join(' and ')}. ` +
        `A child goes in one region, so it renders in \`${problem.regions[0]}\` only.`
      );
    case 'unplacedChild':
      return (
        `${card} has a child "${problem.uid}" that no region names, so it does not render. ` +
        'Name it in `media`, `body` or `footer`.'
      );
  }
}

const warned = new Set<string>();

/**
 * Writes each problem of a card to the console, once, in dev mode (`enableDevMode()`). The rows
 * of a repeater share their card's definition, so they warn once for all of them.
 *
 * @param layoutUid - The card's uid, row index suffix included.
 */
export function warnCardProblems(layoutUid: string, problems: readonly CardRegionProblem[]): void {
  if (problems.length === 0 || !isDevMode()) return;
  const cardUid = layoutUid.slice(0, layoutUid.length - repeaterIndexSuffix(layoutUid).length);
  for (const problem of problems) {
    const message = `[GolemUI] ${cardProblemMessage(cardUid, problem)}`;
    if (warned.has(message)) continue;
    warned.add(message);
    console.warn(message);
  }
}

/** The classes of the card's root: its look, `outlined` by default. */
export function cardClasses(variant: unknown): string {
  const look: CardVariant = variant === 'elevated' || variant === 'filled' ? variant : 'outlined';
  return `gui-card gui-card--${look}`;
}

/** The tag of the card's title: `h3` by default. */
export function cardHeadingTag(level: unknown): CardHeadingLevel {
  return level === 'h2' || level === 'h4' || level === 'h5' || level === 'h6' ? level : 'h3';
}
