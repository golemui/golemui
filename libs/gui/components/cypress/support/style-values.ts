/**
 * Values of one style declaration, shared by the server spec and the browser spec: the first
 * checks the text that the server writes, and the second checks how the browser reads that text.
 */
export interface StyleValue {
  property: string;
  value: string;
  /** Whether the server writes the declaration. */
  written: boolean;
}

const toStyleValues = (written: boolean, values: [property: string, value: string][]) =>
  values.map(([property, value]): StyleValue => ({ property, value, written }));

/** The values for which the page of the server and `style.setProperty()` give the same style. */
export const sameInTheBrowser: StyleValue[] = [
  ...toStyleValues(true, [
    ['height', '120px'],
    ['height', '0'],
    ['height', '12.5%'],
    ['height', 'calc((100% - 2rem) / 3)'],
    ['height', 'min(10px, 5vh)'],
    ['height', 'var(--size, 40px)'],
    // One value that is not a height: the browser ignores it in both cases.
    ['height', 'NaNpx'],
    ['height', 'red'],
    ['transform', 'translateY(-20px) rotate(10deg)'],
    ['color', '#ff0000'],
    ['color', 'rgb(255 0 0 / 50%)'],
    ['font-family', `"Open Sans", 'Arial', serif`],
    ['content', '"a; b: c } ( /* !"'],
    ['background-image', 'linear-gradient(red, blue)'],
    ['background-image', 'url(data:image/png;base64,iVBORw0KGgo=)'],
    ['background-image', 'url("data:image/svg+xml;utf8,%3Csvg/%3E")'],
    ['--size', '40'],
    ['--size', 'a: b'],
  ]),
  ...toStyleValues(false, [
    ['height', '1px;color:red'],
    ['height', '1px;'],
    ['height', '1px !important'],
    ['height', '1px}'],
    ['height', '1px]'],
    ['height', ''],
    ['--size', '1px;color:red'],
    ['--size', '1px !important'],
    ['--size', '1px}'],
    ['--size', '1px)'],
    ['--size', '"a\nb"'],
    ['--size', 'url(a);color:red;)'],
    ['--size', 'url(a"b);color:red;")'],
    ['--size', 'url("a)");color:red;"'],
    ['--size', 'my-url([)'],
    ['--size', ''],
  ]),
];

/**
 * The values that `style.setProperty()` closes at their end. In the text of a `style` attribute
 * they stay open and take the next declaration, so the server leaves them out.
 */
export const openAtTheEnd: StyleValue[] = toStyleValues(false, [
  ['height', 'calc(1px'],
  ['--size', '"a'],
  ['--size', "'a"],
  ['--size', '[a'],
  ['--size', '{a'],
  ['--size', 'a /* b'],
  ['--size', 'url(a'],
  ['--size', 'url(a\\)'],
  ['--size', 'a\\'],
]);

/**
 * The text of the `style` attribute for a value, with one more declaration after it.
 *
 * @param styleValue - The property, its value, and whether the server writes them.
 * @returns The text that the server writes.
 */
export const serverStyle = ({ property, value, written }: StyleValue) =>
  `${written ? `${property}:${value};` : ''}--after:1;`;
