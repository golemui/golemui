import { html } from 'lit';
import { describe, expect, it } from 'vitest';
import { cspStyleMap, type CspStyleInfo } from './csp-style-map';
import { renderTemplate } from './ssr/render';

describe('cspStyleMap on the server', () => {
  // A plain text as the style gives the same markup, with the same escaped characters.
  const render = (style: unknown) => renderTemplate(html`<div style=${style}></div>`);
  const expectStyle = async (styleInfo: CspStyleInfo, text: string) =>
    expect(await render(cspStyleMap(styleInfo))).toBe(await render(text));

  it('writes each declaration, with its CSS name', async () => {
    await expectStyle(
      { maxWidth: '47px', '--_percent': 40, height: undefined, color: null, flex: 0 },
      'max-width:47px;--_percent:40;flex:0;',
    );
  });

  it.each([
    '120px',
    'calc((100% - 2rem) / 3)',
    'var(--size, 40px)',
    'rgb(255 0 0 / 50%)',
    `"Open Sans", 'Arial', serif`,
    '"a; b ) } /* !"',
    `'a; b ( { "'`,
    'url(data:image/png;base64,iVBORw0KGgo=)',
    'URL(data:image/png;base64,iVBORw0KGgo=)',
    'url("data:image/svg+xml;utf8,<svg/>")',
    `url('data:image/svg+xml;utf8,(a)') no-repeat`,
  ])('writes the value %s', (value) =>
    expectStyle({ '--first': value, '--last': 1 }, `--first:${value};--last:1;`),
  );

  it.each([
    ['a second declaration', '1px;color:red'],
    ['a semicolon at the end', '1px;'],
    ['a priority', '1px !important'],
    ['a closing brace', '1px}'],
    ['an opening brace', '{1px'],
    ['an open square bracket', '[1px'],
    ['a closing square bracket', '1px]'],
    ['an open bracket', 'calc(1px'],
    ['an open bracket after a closed one', 'calc(1px) calc((2px)'],
    ['a closing bracket', '1px)'],
    ['a closing bracket before an open one', ')('],
    ['an open double quote', '"a'],
    ['an open single quote', "'a"],
    ['a line break in double quotes', '"a\nb"'],
    ['a line break in single quotes', "'a\rb'"],
    ['an escaped double quote', '"a\\"'],
    ['an escaped single quote', "'a\\'"],
    ['an escape at the end', '1px\\'],
    ['a comment', '1px /* a'],
    ['an open address', 'url(a'],
    ['a second declaration after an address', 'url(a);color:red;)'],
    ['a double quote in an address', 'url(a"b);color:red;")'],
    ['a single quote in an address', "URL(a'b);color:red;')"],
    ['a bracket in a double-quoted address', 'url("a)");color:red;"'],
    ['a bracket in a single-quoted address', "url('a)');color:red;'"],
    ['an escape in an address', 'url(a\\)'],
    ['an open bracket in a function with a similar name', 'my-url(a(b)'],
    ['an open square bracket in a function with a similar name', 'my-url([)'],
    ['an open brace in a function with a similar name', 'my-url({)'],
    ['an open comment in a function with a similar name', 'my-url(/*)'],
    ['nothing', ''],
  ])('leaves out a value with %s', (_, value) =>
    expectStyle({ '--first': value, '--last': 1 }, '--last:1;'),
  );
});
