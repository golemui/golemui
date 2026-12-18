# GolemUI — styling

<!-- skillunit:start styling-baseline -->
Baseline: import `@golemui/gui-components/index.css` and then `@golemui/gui-shared/forms.css`
once (mandatory). On top of that there are
three layers — fetch the page before writing CSS, the variable names are not guessable:
<!-- skillunit:end styling-baseline -->

<!-- skillunit:start styling-theming -->
- **Theming** — the default theme plus the bundled "Clay" theme; themes can be scoped to a
  form. https://golemui.com/json/styling/theming.md
<!-- skillunit:end styling-theming -->
- **Customization** — per-widget CSS variables (`--gui-*` tokens; each widget's reference page
  lists its own under "CSS Variables" — see [widgets-index.md](widgets-index.md)) and CSS
  hooks. https://golemui.com/json/styling/customization.md
- **Going headless** — drop the shipped components entirely and render the resolved form with
  your own component set. https://golemui.com/json/styling/going-headless.md

Overview: https://golemui.com/json/styling/overview.md
