import type { AppCatalog, AppPropShape } from '../../catalog/app-catalog.js';
import { shapeNameOf } from '../../validate/check-shape.js';

type NamedShapes = NonNullable<AppCatalog[string]['$defs']>;

/** The shape itself, a shape that it names, or one branch of it marks the text as a link. */
function isLink({ format, $ref, anyOf = [] }: AppPropShape, namedShapes: NamedShapes): boolean {
  // The check of the catalog found the name. It also found no shape that leads back to itself.
  return (
    format === 'link-url' ||
    ($ref !== undefined && isLink(namedShapes[shapeNameOf($ref)], namedShapes)) ||
    anyOf.some((branch) => isLink(branch, namedShapes))
  );
}

/**
 * Creates the function that a form calls for each computed prop, so that a link shows the address
 * of the browser.
 *
 * @param catalog - The widget set. It marks the address of a link with `format: 'link-url'`.
 * @param hrefOf - Gives the address of the browser for an address of the app.
 * @returns The function. It gives each other value back as it is.
 * @example
 * const changeProp = createLinkProps(guiCatalog, (address) => `/crm${address}`);
 * changeProp('link', 'href', '/customers'); // '/crm/customers'
 */
export function createLinkProps(
  catalog: AppCatalog,
  hrefOf: (address: string) => string,
): (widgetType: string, propName: string, value: unknown) => unknown {
  const linkProps = new Map<string, ReadonlySet<string>>();
  for (const [widgetType, { props = {}, $defs = {} }] of Object.entries(catalog)) {
    const names = Object.keys(props).filter((name) => isLink(props[name], $defs));
    if (names.length > 0) {
      linkProps.set(widgetType, new Set(names));
    }
  }
  return (widgetType, propName, value) =>
    typeof value === 'string' && linkProps.get(widgetType)?.has(propName) === true
      ? hrefOf(value)
      : value;
}
