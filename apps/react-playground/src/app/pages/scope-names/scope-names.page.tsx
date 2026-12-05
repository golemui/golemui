import { type FormHealth } from '@golemui/core';
import { GuiForm } from '@golemui/gui-react';
import type { GuiFormInitConfig } from '@golemui/gui-shared';
import { useMemo, useState } from 'react';
import { Link } from 'react-router';

type ScopeNamesChoice = {
  label: string;
  /** `undefined` gives a config without the key. */
  metaScopeRoots: string[] | undefined;
};

const CHOICES: ScopeNamesChoice[] = [
  { label: "['user']", metaScopeRoots: ['user'] },
  { label: 'No key', metaScopeRoots: undefined },
  { label: "['$user']", metaScopeRoots: ['$user'] },
  { label: "['form']", metaScopeRoots: ['form'] },
];

const formDef = {
  form: [
    {
      uid: 'greeting',
      kind: 'display',
      type: 'typography',
      props: { text: 'Hello {{ $user?.name }}' },
    },
  ],
};

const meta = { user: { name: 'Ada' } };

const configOf = ({ metaScopeRoots }: ScopeNamesChoice): GuiFormInitConfig =>
  metaScopeRoots === undefined ? { formDef, meta } : { formDef, meta, metaScopeRoots };

const pageStyles = `
.sn-page { display: grid; grid-template-columns: minmax(0, 1fr) minmax(0, 1fr); gap: 1.5rem; align-items: start; }
.sn-panel { display: grid; gap: 1rem; font-size: 0.9rem; }
.sn-panel h2 { font-size: 1rem; margin: 0 0 0.4rem 0; }
.sn-panel label { display: block; margin: 0.15rem 0; }
.sn-output { margin: 0; padding: 0.5rem; background: rgba(127, 127, 127, 0.12); border-radius: 4px; white-space: pre-wrap; word-break: break-word; font-family: ui-monospace, SFMono-Regular, Menlo, monospace; font-size: 0.8rem; }
@media (max-width: 900px) { .sn-page { grid-template-columns: minmax(0, 1fr); } }
`;

/**
 * A form with one text that reads `$user`, a key of `meta`. The panel chooses the value of the
 * config key `metaScopeRoots`, and shows the config and the form health.
 *
 * @returns The page `/json/scope-names` of the playground.
 */
export function ScopeNamesPage() {
  const [choice, setChoice] = useState(CHOICES[0]);
  const [health, setHealth] = useState<FormHealth>({ status: 'ok' });

  // A new config object starts the form again.
  const config = useMemo(() => configOf(choice), [choice]);

  return (
    <>
      <style>{pageStyles}</style>
      <p>
        <Link to="/">Back to the list</Link>
      </p>
      <div className="sn-page">
        <GuiForm config={config} formHealth={setHealth} />

        <div className="sn-panel">
          <section>
            <h2>metaScopeRoots</h2>
            {CHOICES.map((candidate) => (
              <label key={candidate.label}>
                <input
                  type="radio"
                  name="metaScopeRoots"
                  checked={choice === candidate}
                  onChange={() => setChoice(candidate)}
                />{' '}
                {candidate.label}
              </label>
            ))}
          </section>

          <section>
            <h2>Config</h2>
            <pre className="sn-output" data-testid="config">
              {JSON.stringify(config, null, 2)}
            </pre>
          </section>

          <section>
            <h2>Form health</h2>
            <pre className="sn-output" data-testid="health">
              {JSON.stringify(health, null, 2)}
            </pre>
          </section>
        </div>
      </div>
    </>
  );
}

export default ScopeNamesPage;
