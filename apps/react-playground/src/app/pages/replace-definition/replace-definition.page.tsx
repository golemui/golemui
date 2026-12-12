import {
  type FormEvent,
  type FormHealth,
  type FormSubmitEvent,
  preloadFormWidgets,
  type WidgetErrors,
} from '@golemui/core';
import { GuiForm, widgetLoaders } from '@golemui/gui-react';
import type { GuiFormInitConfig } from '@golemui/gui-shared';
import type { FormComponentHandle } from '@golemui/react';
import { useCallback, useEffect, useRef, useState } from 'react';
import { Link } from 'react-router';

type WidgetJson = Record<string, unknown>;
type FormDefinition = string | Record<string, unknown>;

const nameInput: WidgetJson = {
  uid: 'name',
  kind: 'input',
  type: 'textinput',
  path: 'name',
  label: 'Name',
  on: { load: 'nameLoaded', change: 'nameChanged' },
};
const nicknameInput: WidgetJson = {
  uid: 'nickname',
  kind: 'input',
  type: 'textinput',
  path: 'nickname',
  label: 'Nickname',
};
const vatInput: WidgetJson = {
  uid: 'vat',
  kind: 'input',
  type: 'textinput',
  path: 'vat',
  label: 'VAT number',
};
const contactNameInput: WidgetJson = {
  uid: 'contactName',
  kind: 'input',
  type: 'textinput',
  path: 'contactName',
  label: 'Contact name',
};
const birthInput: WidgetJson = {
  uid: 'birth',
  kind: 'input',
  type: 'dateInput',
  path: 'birth',
  label: 'Birth date',
  on: { change: 'birthChanged' },
};
// While the data has no `contactName`, this text has an error and the form shows a fallback for it.
const contactLine: WidgetJson = {
  uid: 'contactLine',
  kind: 'display',
  type: 'typography',
  props: { text: 'The contact name has {{ $form.contactName.length }} letters' },
};
const memberFirstName: WidgetJson = {
  uid: 'memberFirstName',
  kind: 'input',
  type: 'textinput',
  path: 'members.items.firstName',
  label: 'First name',
  size: 5,
};
const memberRole: WidgetJson = {
  uid: 'memberRole',
  kind: 'input',
  type: 'textinput',
  path: 'members.items.role',
  label: 'Role',
  size: 5,
};
const membersRepeater = (rowInputs: WidgetJson[]): WidgetJson => ({
  uid: 'members',
  kind: 'input',
  type: 'repeater',
  path: 'members',
  label: 'Members',
  props: {
    title: 'Member',
    addLabel: 'Add member',
    removeLabel: 'Remove',
    // A written uid: a template with no uid gets one from the position of the repeater, so the
    // rows would get new uids, and new components, when a definition adds a widget before it.
    template: {
      uid: 'memberRow',
      kind: 'layout',
      type: 'grid',
      props: { direction: 'row' },
      children: rowInputs,
    },
  },
});
const members = membersRepeater([memberFirstName, memberRole]);
const submitButton: WidgetJson = {
  uid: 'submit',
  kind: 'action',
  type: 'button',
  label: 'Submit',
  actionType: 'submit',
};

const startDefinition: FormDefinition = {
  form: [nameInput, nicknameInput, contactNameInput, birthInput, members, submitButton],
};

// Each definition is the start definition with one change, so a button shows one rule.
const definitionButtons: { label: string; formDef: FormDefinition }[] = [
  { label: 'The start definition', formDef: startDefinition },
  {
    label: 'Add "VAT number" after "Name"',
    formDef: {
      form: [
        nameInput,
        vatInput,
        nicknameInput,
        contactNameInput,
        birthInput,
        members,
        submitButton,
      ],
    },
  },
  {
    label: 'The label "Nickname" becomes "Alias"',
    formDef: {
      form: [
        nameInput,
        { ...nicknameInput, label: 'Alias' },
        contactNameInput,
        birthInput,
        members,
        submitButton,
      ],
    },
  },
  {
    label: 'Remove "Nickname"',
    formDef: { form: [nameInput, contactNameInput, birthInput, members, submitButton] },
  },
  {
    label: '"Name" becomes a textarea',
    formDef: {
      form: [
        { ...nameInput, type: 'textarea' },
        nicknameInput,
        contactNameInput,
        birthInput,
        members,
        submitButton,
      ],
    },
  },
  {
    label: '"Name" gets the path "fullName"',
    formDef: {
      form: [
        { ...nameInput, path: 'fullName' },
        nicknameInput,
        contactNameInput,
        birthInput,
        members,
        submitButton,
      ],
    },
  },
  {
    label: 'Other event names for "Name" and "Birth date"',
    formDef: {
      form: [
        { ...nameInput, on: { load: 'nameLoadedV2', change: 'nameChangedV2' } },
        nicknameInput,
        contactNameInput,
        { ...birthInput, on: { change: 'birthChangedV2' } },
        members,
        submitButton,
      ],
    },
  },
  {
    label: 'Remove "Role" from each member',
    formDef: {
      form: [
        nameInput,
        nicknameInput,
        contactNameInput,
        birthInput,
        membersRepeater([memberFirstName]),
        submitButton,
      ],
    },
  },
  {
    label: 'Add a text that reads the contact name, and remove "Nickname"',
    formDef: {
      form: [nameInput, contactNameInput, contactLine, birthInput, members, submitButton],
    },
  },
  { label: 'A text that is not JSON', formDef: '{ not json' },
];

// Another `load` event name for "Name", so the events panel shows which definition mounted it.
const definitionAfterNewConfig: FormDefinition = {
  form: [
    { ...nameInput, on: { load: 'nameLoadedV2', change: 'nameChanged' } },
    vatInput,
    contactNameInput,
    birthInput,
    members,
    submitButton,
  ],
};

const hostError: FormHealth = {
  status: 'errored',
  code: 10_001,
  message: 'The server cannot be reached',
};

// The roles differ from the start data, so the data panel shows which values the host set.
const hostRecord = {
  name: 'Ada',
  nickname: 'Countess',
  contactName: 'Grace',
  members: [
    { firstName: 'Ada', role: 'Lead (host)' },
    { firstName: 'Grace', role: 'Developer (host)' },
    { firstName: 'Alan', role: 'Tester (host)' },
  ],
};

// A new object for each call: a new config object starts the form again.
const createConfig = (): GuiFormInitConfig => ({
  formDef: startDefinition,
  data: {
    members: [
      { firstName: 'Ada', role: 'Lead' },
      { firstName: 'Grace', role: 'Developer' },
      { firstName: 'Alan', role: 'Tester' },
    ],
  },
});

const DELAY_IN_MILLISECONDS = 3000;
const SHOWN_EVENTS = 12;

const pageStyles = `
.rd-page { display: grid; grid-template-columns: minmax(0, 1fr) minmax(0, 1fr); gap: 1.5rem; align-items: start; }
.rd-panel { display: grid; gap: 1rem; font-size: 0.9rem; }
.rd-panel h2 { font-size: 1rem; margin: 0 0 0.4rem 0; }
.rd-buttons { display: flex; flex-wrap: wrap; gap: 0.4rem; }
.rd-buttons button { padding: 0.35rem 0.6rem; cursor: pointer; }
.rd-output { margin: 0; padding: 0.5rem; background: rgba(127, 127, 127, 0.12); border-radius: 4px; white-space: pre-wrap; word-break: break-word; font-family: ui-monospace, SFMono-Regular, Menlo, monospace; font-size: 0.8rem; }
@media (max-width: 900px) { .rd-page { grid-template-columns: minmax(0, 1fr); } }
`;

/**
 * A form that gets new definitions while it is on the screen. Each button sends one call of the
 * form handle, and the panel shows the form health, the widget errors, the form events and the
 * data.
 *
 * @returns The page `/json/replace-definition` of the playground.
 */
export function ReplaceDefinitionPage() {
  const formRef = useRef<FormComponentHandle>(null);
  const [config, setConfig] = useState(createConfig);
  const [health, setHealth] = useState<FormHealth>({ status: 'ok' });
  const [widgetErrors, setWidgetErrors] = useState<WidgetErrors>({});
  const [eventNames, setEventNames] = useState<string[]>([]);
  const [shownData, setShownData] = useState('');
  const [sendsLater, setSendsLater] = useState(false);

  const onFormEvent = useCallback((event: FormEvent) => {
    setEventNames((previous) => [...previous, event.name].slice(-SHOWN_EVENTS));
  }, []);

  const onFormSubmit = useCallback((event: FormSubmitEvent) => {
    setShownData(`formSubmit\n${JSON.stringify(event.data, null, 2)}`);
  }, []);

  const sendDefinition = (formDef: FormDefinition) => {
    const send = () => formRef.current?.replaceDefinition(formDef);
    // With the delay, the tester can put the caret into an input before the definition comes.
    if (sendsLater) {
      window.setTimeout(send, DELAY_IN_MILLISECONDS);
    } else {
      send();
    }
  };

  const showData = () => {
    setShownData(`getData\n${JSON.stringify(formRef.current?.getData(), null, 2)}`);
  };

  const startAgain = () => {
    setConfig(createConfig());
    setEventNames([]);
    setShownData('');
  };

  // True from the click on the button until the effect that follows the new config.
  const sendsDefinitionAfterNewConfig = useRef(false);

  // Runs right after the render with a new config, before the form of that config has started.
  useEffect(() => {
    if (!sendsDefinitionAfterNewConfig.current) {
      return;
    }
    sendsDefinitionAfterNewConfig.current = false;
    formRef.current?.setHealth({ status: 'ok' });
    formRef.current?.replaceDefinition(definitionAfterNewConfig);
  }, [config]);

  const startAgainAndSendDefinition = () => {
    sendsDefinitionAfterNewConfig.current = true;
    startAgain();
  };

  // After a preload, a form renders the component of each widget in its first render, as in an
  // app that renders on a server. Without a preload, each component loads in an effect.
  const preloadThenStartAgainAndSendDefinition = async () => {
    try {
      await preloadFormWidgets({ widgetLoaders });
    } catch (error) {
      // React ignores the promise of a click handler, so the page shows the failed preload.
      setShownData(`preloadFormWidgets failed\n${String(error)}`);
      return;
    }
    startAgainAndSendDefinition();
  };

  return (
    <>
      <style>{pageStyles}</style>
      <p>
        <Link to="/">Back to the list</Link>
      </p>
      <div className="rd-page">
        <GuiForm
          ref={formRef}
          config={config}
          autocomplete="off"
          formEvent={onFormEvent}
          formSubmit={onFormSubmit}
          formHealth={setHealth}
          widgetErrors={setWidgetErrors}
        />

        <div className="rd-panel">
          <section>
            <h2>replaceDefinition</h2>
            <label>
              <input
                type="checkbox"
                checked={sendsLater}
                onChange={(event) => setSendsLater(event.target.checked)}
              />{' '}
              Send the definition after 3 seconds
            </label>
            <div className="rd-buttons">
              {definitionButtons.map(({ label, formDef }) => (
                <button key={label} type="button" onClick={() => sendDefinition(formDef)}>
                  {label}
                </button>
              ))}
            </div>
          </section>

          <section>
            <h2>Other calls of the host</h2>
            <div className="rd-buttons">
              <button type="button" onClick={() => formRef.current?.setHealth(hostError)}>
                setHealth: an error of the host
              </button>
              <button type="button" onClick={() => formRef.current?.setHealth({ status: 'ok' })}>
                setHealth: ok
              </button>
              <button type="button" onClick={() => formRef.current?.setData(hostRecord)}>
                setData: the record of the host
              </button>
              <button type="button" onClick={showData}>
                getData
              </button>
              <button type="button" onClick={startAgain}>
                Start again with a new config
              </button>
              <button type="button" onClick={startAgainAndSendDefinition}>
                Start again, then setHealth and a definition in the same effect
              </button>
              <button type="button" onClick={preloadThenStartAgainAndSendDefinition}>
                Preload the widgets, then the same
              </button>
            </div>
          </section>

          <section>
            <h2>Form health</h2>
            <pre className="rd-output" data-testid="health">
              {JSON.stringify(health, null, 2)}
            </pre>
          </section>

          <section>
            <h2>Widget errors</h2>
            <pre className="rd-output" data-testid="widget-errors">
              {JSON.stringify(widgetErrors, null, 2)}
            </pre>
          </section>

          <section>
            <h2>The last form events</h2>
            <pre className="rd-output" data-testid="events">
              {eventNames.length > 0 ? eventNames.join('\n') : 'No event yet'}
            </pre>
          </section>

          <section>
            <h2>Data</h2>
            <pre className="rd-output" data-testid="data">
              {shownData || 'Press "getData" or submit the form'}
            </pre>
          </section>
        </div>
      </div>
    </>
  );
}

export default ReplaceDefinitionPage;
