import { Link, Route, Routes } from 'react-router';
import '../styles.scss';
import ExpressionLimitsPage from './pages/expression-limits/expression-limits.page';
import FormPage from './pages/form/form.page';
import ReplaceDefinitionPage from './pages/replace-definition/replace-definition.page';
import ScopeNamesPage from './pages/scope-names/scope-names.page';
import SignupPage from './pages/signup/signup.page';
import TypedTemplatesPage from './pages/typed-templates/typed-templates.page';
import WidgetErrorsPage from './pages/widget-errors/widget-errors.page';

const landingStyles = `
.kx-landing {
  --kx-bg: #f6f7fb;
  --kx-fg: #1a1f2c;
  --kx-muted: #6b7280;
  --kx-border: #e5e7eb;
  --kx-card: #ffffff;
  --kx-card-hover-border: #d6d9e0;
  --kx-shadow: 0 1px 2px rgba(15, 23, 42, 0.04), 0 8px 24px rgba(15, 23, 42, 0.06);
  --kx-shadow-hover: 0 1px 2px rgba(15, 23, 42, 0.04), 0 16px 36px rgba(15, 23, 42, 0.10);
  --kx-accent-json: #6366f1;
  --kx-accent-signup: #8b5cf6;
  --kx-accent-replace: #0d9488;
  --kx-accent-limits: #b45309;
  --kx-accent-scope-names: #0369a1;
  --kx-accent-typed-templates: #be185d;
  --kx-accent-widget-errors: #dc2626;
  --kx-code-bg: rgba(15, 23, 42, 0.06);
  background: var(--kx-bg);
  color: var(--kx-fg);
  min-height: 100vh;
  padding: clamp(2rem, 5vw, 4rem) 1.5rem;
}
@media (prefers-color-scheme: dark) {
  .kx-landing {
    --kx-bg: #0b0f17;
    --kx-fg: #e7eaf0;
    --kx-muted: #9aa3b2;
    --kx-border: #1f2632;
    --kx-card: #131a25;
    --kx-card-hover-border: #2a3344;
    --kx-shadow: 0 1px 2px rgba(0, 0, 0, 0.35), 0 10px 24px rgba(0, 0, 0, 0.45);
    --kx-shadow-hover: 0 1px 2px rgba(0, 0, 0, 0.4), 0 18px 40px rgba(0, 0, 0, 0.55);
    --kx-accent-json: #818cf8;
    --kx-accent-signup: #a78bfa;
    --kx-accent-replace: #2dd4bf;
    --kx-accent-limits: #fbbf24;
    --kx-accent-scope-names: #38bdf8;
    --kx-accent-typed-templates: #f472b6;
    --kx-accent-widget-errors: #f87171;
    --kx-code-bg: rgba(255, 255, 255, 0.08);
  }
}
.kx-landing__inner { max-width: 1080px; margin: 0 auto; }
.kx-landing__eyebrow {
  display: inline-block;
  font-size: 0.75rem;
  letter-spacing: 0.12em;
  text-transform: uppercase;
  color: var(--kx-muted);
  margin-bottom: 0.5rem;
}
.kx-landing__title {
  font-size: clamp(2rem, 4vw, 2.75rem);
  margin: 0 0 0.5rem 0;
  font-weight: 700;
  letter-spacing: -0.02em;
}
.kx-landing__subtitle {
  font-size: 1.05rem;
  color: var(--kx-muted);
  margin: 0 0 2.5rem 0;
  max-width: 60ch;
  line-height: 1.5;
}
.kx-landing__grid {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(320px, 1fr));
  gap: 1.5rem;
}
.kx-card {
  background: var(--kx-card);
  border: 1px solid var(--kx-border);
  border-radius: 14px;
  padding: 1.75rem;
  display: flex;
  flex-direction: column;
  gap: 1rem;
  text-decoration: none;
  color: inherit;
  box-shadow: var(--kx-shadow);
  transition: transform 0.18s ease, box-shadow 0.18s ease, border-color 0.18s ease;
  position: relative;
  overflow: hidden;
}
.kx-card:hover { transform: translateY(-2px); box-shadow: var(--kx-shadow-hover); border-color: var(--kx-card-hover-border); }
.kx-card::before {
  content: '';
  position: absolute;
  inset: 0 0 auto 0;
  height: 4px;
  background: var(--kx-card-accent);
}
.kx-card--json { --kx-card-accent: var(--kx-accent-json); }
.kx-card--signup { --kx-card-accent: var(--kx-accent-signup); }
.kx-card--replace { --kx-card-accent: var(--kx-accent-replace); }
.kx-card--limits { --kx-card-accent: var(--kx-accent-limits); }
.kx-card--scope-names { --kx-card-accent: var(--kx-accent-scope-names); }
.kx-card--typed-templates { --kx-card-accent: var(--kx-accent-typed-templates); }
.kx-card--widget-errors { --kx-card-accent: var(--kx-accent-widget-errors); }
.kx-card__head { display: flex; align-items: center; gap: 0.75rem; }
.kx-card__badge {
  font-size: 0.7rem;
  font-weight: 600;
  letter-spacing: 0.08em;
  text-transform: uppercase;
  padding: 0.25rem 0.55rem;
  border-radius: 999px;
  background: color-mix(in srgb, var(--kx-card-accent) 14%, transparent);
  color: var(--kx-card-accent);
}
.kx-card__title { font-size: 1.35rem; font-weight: 600; margin: 0; }
.kx-card__desc { color: var(--kx-muted); margin: 0; line-height: 1.55; }
.kx-card__list { list-style: none; padding: 0; margin: 0; display: grid; gap: 0.4rem; }
.kx-card__list li { padding-left: 1.25rem; position: relative; line-height: 1.45; font-size: 0.95rem; }
.kx-card__list li::before {
  content: '';
  position: absolute;
  left: 0; top: 0.55rem;
  width: 6px; height: 6px; border-radius: 50%;
  background: var(--kx-card-accent);
}
.kx-card__cta {
  margin-top: auto;
  display: inline-flex;
  align-items: center;
  gap: 0.4rem;
  font-weight: 600;
  color: var(--kx-card-accent);
}
.kx-card:hover .kx-card__cta__arrow { transform: translateX(3px); }
.kx-card__cta__arrow { transition: transform 0.18s ease; }
.kx-landing code {
  font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
  font-size: 0.92em;
  background: var(--kx-code-bg);
  padding: 0.05rem 0.35rem;
  border-radius: 4px;
}
`;

function LandingPage() {
  return (
    <>
      <style>{landingStyles}</style>
      <div className="kx-landing">
        <div className="kx-landing__inner">
          <span className="kx-landing__eyebrow">React Playground</span>
          <h1 className="kx-landing__title">GolemUI Kitchen Sink</h1>
          <p className="kx-landing__subtitle">
            Each page is a form with a JSON definition: the kitchen sink with every widget, a short
            sign-up form, a form that gets new definitions while it is on the screen, a form that
            shows the run limits of an expression, and a form that reads keys of meta under names of
            their own.
          </p>

          <div className="kx-landing__grid">
            <Link to="/json/kitchen-sink" className="kx-card kx-card--json">
              <div className="kx-card__head">
                <span className="kx-card__badge">JSON Path</span>
              </div>
              <h2 className="kx-card__title">Declarative form definition</h2>
              <p className="kx-card__desc">
                A plain JSON tree describing layouts, inputs, validators and event handlers. Ideal
                when the form lives in a database, is generated by an external tool, or needs to
                round-trip across services.
              </p>
              <ul className="kx-card__list">
                <li>Schema-driven UIs &amp; backend-defined forms</li>
                <li>Easy to serialize, diff and version</li>
                <li>No build-time dependency on form authors&apos; tooling</li>
              </ul>
              <span className="kx-card__cta">
                Open JSON kitchen sink
                <span className="kx-card__cta__arrow">→</span>
              </span>
            </Link>

            <Link to="/json/signup" className="kx-card kx-card--signup">
              <div className="kx-card__head">
                <span className="kx-card__badge">Small form</span>
              </div>
              <h2 className="kx-card__title">Sign-up form</h2>
              <p className="kx-card__desc">
                A short form in one tab, with custom validation messages and fields that appear for
                a paid plan.
              </p>
              <ul className="kx-card__list">
                <li>Custom validation messages</li>
                <li>Fields that depend on a form state</li>
                <li>A submit button that is disabled while the form is invalid</li>
              </ul>
              <span className="kx-card__cta">
                Open sign-up form
                <span className="kx-card__cta__arrow">→</span>
              </span>
            </Link>

            <Link to="/json/replace-definition" className="kx-card kx-card--replace">
              <div className="kx-card__head">
                <span className="kx-card__badge">Form handle</span>
              </div>
              <h2 className="kx-card__title">New definitions for a form on the screen</h2>
              <p className="kx-card__desc">
                Buttons that call <code>replaceDefinition</code>, <code>setHealth</code> and{' '}
                <code>setData</code> on one form, with the form health, the widget errors, the form
                events and the data next to it.
              </p>
              <ul className="kx-card__list">
                <li>An input that stays keeps its text and its focus</li>
                <li>A text with an error, and a fallback in its place</li>
                <li>The data of a removed input</li>
              </ul>
              <span className="kx-card__cta">
                Open the definition page
                <span className="kx-card__cta__arrow">&rarr;</span>
              </span>
            </Link>

            <Link to="/json/expression-limits" className="kx-card kx-card--limits">
              <div className="kx-card__head">
                <span className="kx-card__badge">Expressions</span>
              </div>
              <h2 className="kx-card__title">The run limits of an expression</h2>
              <p className="kx-card__desc">
                One text that shows the result of an expression, with a choice of the expression, of
                the count of rows in the data and of the <code>expressionPolicy</code>.
              </p>
              <ul className="kx-card__list">
                <li>An evaluation that needs too many steps</li>
                <li>An evaluation that builds too much</li>
                <li>A parameter that the expression engine does not bind</li>
              </ul>
              <span className="kx-card__cta">
                Open the expression page
                <span className="kx-card__cta__arrow">&rarr;</span>
              </span>
            </Link>

            <Link to="/json/scope-names" className="kx-card kx-card--scope-names">
              <div className="kx-card__head">
                <span className="kx-card__badge">Expressions</span>
              </div>
              <h2 className="kx-card__title">Scope names for keys of meta</h2>
              <p className="kx-card__desc">
                One text that reads <code>$user</code>, a key of <code>meta</code>, with a choice of
                the <code>metaScopeRoots</code> of the config.
              </p>
              <ul className="kx-card__list">
                <li>A key of meta under a name of its own</li>
                <li>A config without the key</li>
                <li>A name that cannot be a scope value</li>
              </ul>
              <span className="kx-card__cta">
                Open the scope names page
                <span className="kx-card__cta__arrow">&rarr;</span>
              </span>
            </Link>

            <Link to="/json/typed-templates" className="kx-card kx-card--typed-templates">
              <div className="kx-card__head">
                <span className="kx-card__badge">Expressions</span>
              </div>
              <h2 className="kx-card__title">Values that keep the type of a result</h2>
              <p className="kx-card__desc">
                A dropdown whose items are the result of one <code>{'{{ }}'}</code>, a validator
                that reads the form data, and texts with other text around the{' '}
                <code>{'{{ }}'}</code>.
              </p>
              <ul className="kx-card__list">
                <li>A list as the items of a dropdown</li>
                <li>A validator with a limit of the form data</li>
                <li>A text whose list result is too long to write</li>
              </ul>
              <span className="kx-card__cta">
                Open the typed values page
                <span className="kx-card__cta__arrow">&rarr;</span>
              </span>
            </Link>

            <Link to="/json/widget-errors" className="kx-card kx-card--widget-errors">
              <div className="kx-card__head">
                <span className="kx-card__badge">Widget errors</span>
              </div>
              <h2 className="kx-card__title">Widgets whose expressions fail</h2>
              <p className="kx-card__desc">
                A form whose texts and labels read values that the data does not have yet, with the
                report of the widget errors and the last submit next to it.
              </p>
              <ul className="kx-card__list">
                <li>A fallback in the place of a widget</li>
                <li>A widget that keeps its last values</li>
                <li>An input in a fallback that blocks the submit</li>
              </ul>
              <span className="kx-card__cta">
                Open the widget errors page
                <span className="kx-card__cta__arrow">&rarr;</span>
              </span>
            </Link>
          </div>
        </div>
      </div>
    </>
  );
}

export function App() {
  return (
    <>
      <main className="container">
        <Routes>
          <Route path="/" element={<LandingPage />} />
          <Route path="/json/kitchen-sink" element={<FormPage />} />
          <Route path="/json/signup" element={<SignupPage />} />
          <Route path="/json/replace-definition" element={<ReplaceDefinitionPage />} />
          <Route path="/json/expression-limits" element={<ExpressionLimitsPage />} />
          <Route path="/json/scope-names" element={<ScopeNamesPage />} />
          <Route path="/json/typed-templates" element={<TypedTemplatesPage />} />
          <Route path="/json/widget-errors" element={<WidgetErrorsPage />} />
        </Routes>
      </main>
    </>
  );
}

export default App;
