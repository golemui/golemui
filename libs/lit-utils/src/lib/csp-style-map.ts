import { noChange } from 'lit';
import {
  Directive,
  directive,
  PartType,
  type AttributePart,
  type DirectiveResult,
  type PartInfo,
} from 'lit/directive.js';

export type CspStyleInfo = Readonly<Record<string, string | number | undefined | null>>;

// Same convention as lit's `styleMap`: dashed names (and custom properties) pass through,
// camelCase ones are converted (`maxWidth` -> `max-width`, `webkitAppearance` -> `-webkit-appearance`)
const cssNames = new Map<string, string>();

const toCssName = (prop: string) => {
  if (prop.includes('-')) {
    return prop;
  }
  let cssName = cssNames.get(prop);
  if (cssName === undefined) {
    cssName = prop.replace(/(?:^(webkit|moz|ms|o)|)(?=[A-Z])/g, '-$&').toLowerCase();
    cssNames.set(prop, cssName);
  }
  return cssName;
};

// The parts that can hold any character: a quoted text, and an address without quotes in `url()`.
// The address has no quote, opening bracket, escape or `*`, so it ends at the first `)`, also in a
// function with a name such as `my-url`.
const quotedTextOrAddress = /(url\()[^"'()[{\\*]*(?=\))|"[^"\\\n\r\f]*"|'[^'\\\n\r\f]*'/gi;

/**
 * Whether the text of a `style` attribute can hold `value` as the value of one declaration: it does
 * not end the declaration, and it leaves no quote, bracket or comment open for the next one.
 * It also refuses each escape, and each square bracket, brace and comment outside of quotes. No
 * style of a widget needs them, so the check does not read the complete CSS syntax.
 */
const isOneValue = (value: string) => {
  const rest = value.replace(quotedTextOrAddress, '$1');
  if (/["'\\;!{}[\]]|\/\*|url\((?!\))/i.test(rest)) {
    return false;
  }
  let openBrackets = 0;
  for (const character of rest) {
    if (character === '(') {
      openBrackets++;
    } else if (character === ')') {
      openBrackets--;
    }
    if (openBrackets < 0) {
      return false;
    }
  }
  return openBrackets === 0;
};

// The server leaves out a value that could change the declarations after it. In the browser,
// `style.setProperty()` ignores such a value, or closes what is open in it.
const toCssString = (styleInfo: CspStyleInfo) =>
  Object.keys(styleInfo).reduce((style, prop) => {
    const value = String(styleInfo[prop] ?? '');
    return value && isOneValue(value) ? `${style}${toCssName(prop)}:${value};` : style;
  }, '');

class CspStyleMapDirective extends Directive {
  private previousProps = new Set<string>();

  constructor(partInfo: PartInfo) {
    super(partInfo);
    if (
      partInfo.type !== PartType.ATTRIBUTE ||
      partInfo.name !== 'style' ||
      (partInfo.strings?.length as number) > 2
    ) {
      throw new Error(
        '`cspStyleMap` must be used in the `style` attribute and must be the only part in it.',
      );
    }
  }

  /** Only reached on the server, where there is no CSSOM: the client always goes through `update` */
  render(styleInfo: CspStyleInfo) {
    return toCssString(styleInfo);
  }

  override update(part: AttributePart, [styleInfo]: [CspStyleInfo]) {
    const { style } = part.element as HTMLElement;

    for (const prop of this.previousProps) {
      if (styleInfo[prop] == null) {
        this.previousProps.delete(prop);
        style.removeProperty(toCssName(prop));
      }
    }

    // Values are re-asserted on every render, as lit's `styleMap` does: widgets such as the
    // auto-growing textarea write to `element.style` themselves and rely on it.
    for (const prop in styleInfo) {
      const value = styleInfo[prop];
      if (value != null) {
        this.previousProps.add(prop);
        style.setProperty(toCssName(prop), value as string);
      }
    }

    return noChange;
  }
}

// The inferred type names `lit-html/directive` in the declaration file. A host with nodenext
// module resolution cannot resolve that path, so the type is written here.
/**
 * CSP-safe replacement for lit's `styleMap`, which commits its first render through
 * `setAttribute('style', …)` and is therefore blocked by a strict `style-src` policy.
 * Every client write goes through the CSSOM, which the policy allows. It also runs while
 * hydrating, so styles the browser blocked in server-rendered markup are re-applied.
 * The server leaves out a value that is not safe in the text of a `style` attribute.
 */
export const cspStyleMap: (
  styleInfo: CspStyleInfo,
) => DirectiveResult<typeof CspStyleMapDirective> = directive(CspStyleMapDirective);
