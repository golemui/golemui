import { cspStyleMap } from '@golemui/lit-utils';
import { html } from 'lit';
import { describe, expect, it } from 'vitest';
import { openAtTheEnd, sameInTheBrowser, serverStyle } from '../../../cypress/support/style-values';
import { renderElement, renderTemplate } from '../../ssr';
import '../components/markdown';
import '../components/textarea';
import '../components/time-list';

describe('the styles of a server render', () => {
  const render = (style: unknown) => renderTemplate(html`<div style=${style}></div>`);

  it.each([...sameInTheBrowser, ...openAtTheEnd])(
    'writes the text that the browser spec reads for $property: $value',
    async (entry) => {
      const styles = cspStyleMap({ [entry.property]: entry.value, '--after': 1 });
      expect(await render(styles)).toBe(await render(serverStyle(entry)));
    },
  );

  // A form or an app can compute these properties, so a text can come instead of a number.
  it.each([
    ['gui-textarea', 'minimumHeight', ['height:80px;min-height:80px;'], []],
    ['gui-markdown', 'minimumHeight', ['min-height:80px;'], []],
    [
      'gui-time-list',
      'itemHeight',
      ['--gui-time-list-height:300px;--gui-time-list-item-height:80px;--gui-time-list-columns:1;'],
      ['--gui-time-list-height:300px;--gui-time-list-columns:1;'],
    ],
  ])(
    'writes only the declarations of %s for each value of %s',
    (tag, property, styles, stylesWithout) => {
      const stylesFor = (value: unknown) => {
        const markup = renderElement(tag, { properties: { [property]: value } })?.outerHTML ?? '';
        return Array.from(markup.matchAll(/\sstyle="([^"]+)"/g), ([, style]) => style);
      };

      expect(stylesFor(80)).toEqual(styles);
      expect(stylesFor('80')).toEqual(styles);
      expect(stylesFor('1px;color:red;width:1')).toEqual(stylesWithout);
    },
  );
});
