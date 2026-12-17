import { join } from 'node:path';
import { beforeAll, describe, expect, it } from 'vitest';
import { renderTemplate } from '../../ssr';
import { chartCalls, serverTemplate } from './ssr.fixture';

/**
 * Server-markup spec: renders standalone elements, with no form engine, to a string in plain
 * Node (no DOM globals beyond the lit shim). The markup is kept in goldens/server-markup.html,
 * which the resume spec loads into a DOM. Run vitest with `-u` to update it after a template
 * change.
 */

describe('server rendering standalone elements in plain node', () => {
  let markup = '';

  beforeAll(async () => {
    markup = await renderTemplate(serverTemplate());
  });

  // Without the trailing spaces lit leaves on blank lines, which an editor trims on save
  // (.editorconfig); they are not part of what the spec checks.
  it('matches the golden markup the resume spec hydrates from', async () => {
    await expect(markup.replace(/[ \t]+$/gm, '')).toMatchFileSnapshot(
      join(__dirname, 'goldens/server-markup.html'),
    );
  });

  it('renders the content of the elements that render their own', () => {
    expect(markup).toMatch(/<label[^>]*for="email"/);
    expect(markup).toMatch(/<input[^>]*id="email"[^>]*value="ada@example.com"/);
    // The element validates itself: a native constraint would make the browser validate again.
    expect(markup).not.toMatch(/<input[^>]*id="email"[^>]*\srequired/);
    expect(markup).toMatch(/<option\s+value="team"\s+selected/);
    expect(markup).toMatch(/<input[^>]*type="checkbox"[^>]*id="terms"[^>]*checked/);
    // The slider's value shows in its label, and its range input carries its bounds.
    expect(markup).toMatch(/<output class="gui-slider__value"[^>]*>12<\/output>/);
    expect(markup).toMatch(/<input[^>]*type="range"[^>]*id="seats"[^>]*max="50"/);
    // The code's digits show in its boxes, and its input takes them and the autofill hint.
    expect(markup).toMatch(/<span class="\s*gui-otp__box gui-otp__box--filled\s*">1<\/span>/);
    expect(markup).toMatch(/<input[^>]*id="pin"[^>]*autocomplete="one-time-code"[^>]*value="123"/);
    // The checkbox group checks its values, and names itself required; the rating checks its star.
    expect(markup).toMatch(
      /<input[^>]*type="checkbox"[^>]*id="addons_1"[^>]*value="sso"[^>]*checked/,
    );
    expect(markup).toMatch(
      /<div[^>]*role="group"[^>]*aria-labelledby="addons_label addons_required"/,
    );
    expect(markup).toMatch(/<input[^>]*type="radio"[^>]*id="support_4"[^>]*checked/);
    expect(markup.match(/gui-rating__star gui-rating__star--filled/g)).toHaveLength(4);
    // The progress bar carries its value, and its label the percentage.
    expect(markup).toMatch(/<label[^>]*for="setup"/);
    expect(markup).toMatch(/<progress[^>]*id="setup"[^>]*max="100"[^>]*value="40"/);
    expect(markup).toMatch(/<span class="gui-progress__value" aria-hidden="true"\s*>40%<\/span/);
    // The range date-time picker shows its date-times in its parts.
    expect(markup).toMatch(
      /data-type="day"\s+data-group="end"[^>]*value="06"[\s\S]*data-type="minute"\s+data-group="end"[^>]*value="30"/,
    );
    // The range time picker shows its times in its parts.
    expect(markup).toMatch(/data-type="hour"\s+data-group="end"[^>]*value="17"/);
    expect(markup).toMatch(/data-type="minute"\s+data-group="end"[^>]*value="30"/);
    // The range picker shows its range in its parts, and the range calendar paints it.
    expect(markup).toMatch(/data-type="day"\s+data-group="end"[^>]*value="06"/);
    expect(markup).toMatch(
      /class="\s*gui-calendar__day-button range-start\s*"[^>]*data-date="2026-03-02"/,
    );
    expect(markup).toMatch(
      /class="\s*gui-calendar__day-button range-end\s*"[^>]*data-date="2026-03-06"/,
    );
    // The spinner's glyph, and its label in its status region.
    expect(markup).toMatch(/<gui-spinner[^>]*>\s*<span class="gui-spinner__icon"><svg/);
    expect(markup).toMatch(/role="status"\s*>Checking your coupon<\/span/);
  });

  it("keeps the app's children of the elements that enhance them", () => {
    expect(markup).toMatch(/<gui-alert[^>]*>Yearly billing saves two months.<\/gui-alert>/);
    // A menu, with its dropdown closed, its group closed, and nothing the element adds.
    expect(markup).toMatch(
      /<gui-menu\s+orientation="horizontal"\s+defer-hydration>\s*<nav aria-label="Account">\s*<ul>/,
    );
    expect(markup).toMatch(/<gui-popover[^>]*>\s*<ul id="account-team" popover>/);
    expect(markup).toMatch(/<ul id="account-roles" hidden>/);
    // A sidebar with both regions and its toggle, and no `collapsed`: only a browser knows the width.
    expect(markup).toMatch(
      /<gui-sidebar\s+side-size="sm"\s+defer-hydration>\s*<button[^>]*class="gui-sidebar__toggle"/,
    );
    expect(markup).not.toMatch(/<gui-sidebar[^>]*collapsed/);
    // The side region once, as a closed popover: the stylesheet shows it as the column.
    expect(markup).toMatch(/<aside class="gui-sidebar__side" id="account-nav" popover/);
    // A breadcrumb, with its trail and nothing the element adds.
    expect(markup).toMatch(
      /<gui-breadcrumb defer-hydration>\s*<nav aria-label="Breadcrumb">\s*<ol>\s*<li><button/,
    );
    expect(markup).toMatch(/<gui-badge[^>]*variant="success"[^>]*>Active<\/gui-badge>/);
    expect(markup).toMatch(/<gui-tab [^>]*>Billing<\/gui-tab>/);
    expect(markup).toMatch(/<gui-tab-panel[^>]*>\s*<gui-select/);
    expect(markup).toMatch(
      /<gui-popover[^>]*>\s*<div id="plan-help" popover>Every plan includes email support.<\/div>/,
    );
    expect(markup).toMatch(/<gui-tooltip\s+for="plan-help-button"[^>]*>Opens the plan details</);
    expect(markup).toMatch(/<gui-menu-button[^>]*>\s*<div id="plan-actions" popover>\s*<button/);
    // A table, with none of the attributes the element writes while it overflows.
    expect(markup).toMatch(
      /<gui-table defer-hydration>\s*<table>\s*<caption>\s*Plan seats\s*<\/caption>/,
    );
    // A closed dialog, with the fields inside it rendered too.
    expect(markup).toMatch(/<gui-dialog[^>]*>\s*<dialog id="plan-dialog"[^>]*>\s*<h2/);
    expect(markup).not.toMatch(/<dialog[^>]*\sopen/);
    expect(markup).toMatch(/<input[^>]*id="coupon"/);
    // A link carries its href, its target and its rel, with noopener noreferrer for a new page. An
    // href it does not follow renders its label as text, and the markup holds it nowhere.
    expect(markup).toMatch(
      /<a\s+id="terms-link"[^>]*href="\/terms"[^>]*target="_blank"[^>]*rel="ugc noopener noreferrer"/,
    );
    expect(markup).toMatch(/<span\s+id="unsafe-link"\s+class="gui-link gui-link--inert"[^>]*>/);
    expect(markup).not.toContain('javascript:');
    // A chart is its box and its caption: the renderer draws on the client only, so the server
    // calls neither the renderer nor the loader, and the box is empty, with no message.
    expect(markup).toMatch(
      /<figure\s+id="seats-chart"\s+class="\s*gui-chart gui-chart--ratio-4-3\s*"[^>]*>\s*<div class="gui-chart__plot"><\/div>\s*<figcaption>Seats by month<\/figcaption>/,
    );
    expect(markup).toMatch(
      /<figure\s+id="usage-chart"\s+class="\s*gui-chart gui-chart--ratio-16-9\s*"/,
    );
    expect(markup).not.toContain('gui-chart__message');
    expect(chartCalls).toEqual({ mount: 0, load: 0 });
    // An empty toaster: its region is created in the browser.
    expect(markup).toMatch(/<gui-toaster[^>]*placement="top-end"[^>]*><\/gui-toaster>/);
  });

  it('holds every GolemUI element inert through defer-hydration', () => {
    const tags = [...markup.matchAll(/<(gui-[a-z-]+)([^>]*)>/g)];
    expect(tags.length).toBe(37);
    for (const [, tag, attributes] of tags) {
      expect(attributes, tag).toContain('defer-hydration');
    }
  });

  it('emits light DOM only: no shadow root wrappers and no marker comments', () => {
    expect(markup).not.toContain('<template');
    expect(markup).not.toContain('lit-part');
    expect(markup).not.toContain('lit-node');
  });
});
