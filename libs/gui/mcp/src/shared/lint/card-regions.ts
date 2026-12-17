export type CardRegionFinding = {
  path: string;
  message: string;
  suggestion: string;
};

const REGIONS = ['media', 'body', 'footer'] as const;
type Region = (typeof REGIONS)[number];

/** `media`, `body` or `footer`, alone or with a state suffix (`body.compact`). */
const REGION_KEY = /^(media|body|footer)(?:\.([^.]+))?$/;

type RegionKey = { key: string; region: Region; state?: string; uid: string };

/**
 * Lint for the regions of a `card`, which its JSON Schema cannot express: the schema can't tie a
 * uid in `props` to the uids of `children`.
 *
 * `props.media`, `props.body` and `props.footer` each name one direct child of the card by its
 * uid. The form renders a region that names no child as empty, a child that two regions name in
 * the first one only, and a child that no region names not at all. Each is a mistake in the
 * definition, so each is a finding:
 *
 * - a region, or a state override of it (`body.compact`), names no direct child;
 * - two regions name the same child, in the props as written or in a state;
 * - a child is named by no region, in any state.
 *
 * A child that is a chunk reference (`$ref`) has a uid the lint can't read, so a card with one is
 * only checked for two regions naming the same child.
 */
export function lintCardRegions(formDefinition: unknown): CardRegionFinding[] {
  const findings: CardRegionFinding[] = [];
  walk(formDefinition, '', findings);
  return findings;
}

function walk(node: unknown, path: string, out: CardRegionFinding[]): void {
  if (node === null || typeof node !== 'object') return;
  if (Array.isArray(node)) {
    node.forEach((item, i) => walk(item, `${path}/${i}`, out));
    return;
  }
  const obj = node as Record<string, unknown>;
  if (obj['type'] === 'card' && obj['kind'] === 'layout' && Array.isArray(obj['children'])) {
    out.push(...checkCard(obj, path));
  }
  for (const [key, value] of Object.entries(obj)) {
    walk(value, `${path}/${key}`, out);
  }
}

function checkCard(card: Record<string, unknown>, path: string): CardRegionFinding[] {
  const findings: CardRegionFinding[] = [];
  const name = typeof card['uid'] === 'string' ? `The card "${card['uid']}"` : 'This card';
  const children = card['children'] as unknown[];
  const props = isObject(card['props']) ? card['props'] : {};

  const regionKeys: RegionKey[] = [];
  for (const [key, uid] of Object.entries(props)) {
    const match = REGION_KEY.exec(key);
    if (match && typeof uid === 'string' && uid !== '') {
      regionKeys.push({ key, region: match[1] as Region, state: match[2], uid });
    }
  }

  const hasChunk = children.some((child) => isObject(child) && '$ref' in child);
  const childUids = children.map((child) =>
    isObject(child) && typeof child['uid'] === 'string' ? child['uid'] : undefined,
  );

  if (!hasChunk) {
    for (const { key, uid } of regionKeys) {
      if (childUids.includes(uid)) continue;
      findings.push({
        path: `${path}/props/${key}`,
        message: `${name} names "${uid}" in \`${key}\`, but none of its children has that uid, so the region renders empty.`,
        suggestion: `Set \`${key}\` to the uid of one of the card's direct children (${list(childUids)}), or add a child with the uid "${uid}".`,
      });
    }
  }

  // Each state resolves its regions from the props as written, overridden by its own keys.
  const states = [undefined, ...new Set(regionKeys.flatMap(({ state }) => (state ? [state] : [])))];
  const reported = new Set<string>();
  for (const state of states) {
    const resolved = REGIONS.flatMap((region) => {
      const entry =
        regionKeys.find((each) => each.region === region && each.state === state) ??
        regionKeys.find((each) => each.region === region && each.state === undefined);
      return entry ? [entry] : [];
    });
    for (const [index, entry] of resolved.entries()) {
      const first = resolved.findIndex((each) => each.uid === entry.uid);
      if (first === index || reported.has(entry.uid)) continue;
      reported.add(entry.uid);
      const regions = resolved.filter((each) => each.uid === entry.uid).map((each) => each.key);
      findings.push({
        path: `${path}/props/${entry.key}`,
        message: `${name} names "${entry.uid}" in ${regions.map((key) => `\`${key}\``).join(' and ')}${state ? ` in the state "${state}"` : ''}. A child goes in one region: it renders in \`${resolved[first].key}\` only.`,
        suggestion:
          'Name a different child in each region. For more than one widget in a region, name a layout child, such as a `grid`, and put the widgets in it.',
      });
    }
  }

  if (!hasChunk) {
    const named = new Set(regionKeys.map(({ uid }) => uid));
    childUids.forEach((uid, index) => {
      if (uid !== undefined && named.has(uid)) return;
      findings.push({
        path: `${path}/children/${index}`,
        message:
          uid === undefined
            ? `Child ${index} of ${name.charAt(0).toLowerCase()}${name.slice(1)} has no \`uid\`, so no region can name it, and it does not render.`
            : `${name} has a child "${uid}" that no region names, so it does not render.`,
        suggestion:
          uid === undefined
            ? 'Give the child a `uid` and name it in `props.media`, `props.body` or `props.footer`.'
            : `Name "${uid}" in \`props.media\`, \`props.body\` or \`props.footer\`, or remove the child. For more than one widget in a region, put them in a layout child, such as a \`grid\`.`,
      });
    });
  }

  return findings;
}

function isObject(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function list(uids: (string | undefined)[]): string {
  const known = uids.filter((uid): uid is string => uid !== undefined);
  return known.length > 0 ? known.map((uid) => `"${uid}"`).join(', ') : 'none has a uid yet';
}
