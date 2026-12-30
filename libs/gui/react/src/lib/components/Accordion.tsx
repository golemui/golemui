import type { LayoutWidget, WithWidget } from '@golemui/core';
import { useLayoutWidget, WidgetRenderer } from '@golemui/react';
import type { GuiToggleEventDetail } from '@golemui/gui-components';
import {
  accordionButtonId,
  accordionSectionId,
  type AccordionProps,
  addAccordionParts,
  repeaterIndexSuffix,
} from '@golemui/gui-shared/internals';
import { useEffect, useRef, useState } from 'react';
import { GuiAccordionItemReact, GuiAccordionReact } from '../web-components.js';
import { useLayoutParts } from './shared/use-layout-parts.js';

const empty = {};

export function Accordion(widgetInstance: WithWidget) {
  const widget = widgetInstance.widget as LayoutWidget;
  const { domId, templateData, onChange } = useLayoutWidget<AccordionProps>(widget);
  const [activeSections, setActiveSections] =
    useState<NonNullable<AccordionProps['defaultOpen']>>(empty);
  // The sections as of the last toggle. With singleOpen, opening one section makes gui-accordion
  // fire the close of the others in a microtask, before React renders the first update: reading
  // the state from this render's closure would undo it.
  const sectionsRef = useRef(activeSections);
  sectionsRef.current = activeSections;
  // Section uids come from the props without row indexes, the children come from the store with
  // them, so the lookup adds this accordion's own suffix.
  const rowIndexSuffix = repeaterIndexSuffix(widget.uid);

  useEffect(() => {
    if (sectionsRef.current === empty && templateData.defaultOpen) {
      // The ref too, because the form can open a section before the next render.
      sectionsRef.current = templateData.defaultOpen;
      setActiveSections(templateData.defaultOpen);
    }
  }, [activeSections, templateData]);
  // After the effect above, so that a part that the form opens is added to `defaultOpen`.
  const layoutRef = useLayoutParts(addAccordionParts, domId);

  const onToggle = (event: CustomEvent<GuiToggleEventDetail>, sectionUid: string) => {
    // An accordion nested in a section fires its own.
    if (event.target !== event.currentTarget) return;
    const { open } = event.detail;
    const current = sectionsRef.current;
    if (!!current[sectionUid] === open) return;

    const next: typeof activeSections = { ...current };
    if (open && templateData.singleOpen) {
      Object.keys(next).forEach((key) => {
        next[key] = false;
      });
    }
    next[sectionUid] = open;
    sectionsRef.current = next;
    setActiveSections(next);
    onChange(next);
  };

  return (
    <div ref={layoutRef} className="gui-accordion gui-field">
      <GuiAccordionReact id={domId} multiple={!templateData.singleOpen}>
        {(templateData.sections ?? []).map((section) => {
          const isOpen = !!activeSections[section.uid];
          const child = templateData.children.find(
            (candidate) => candidate.uid === `${section.uid}${rowIndexSuffix}`,
          );

          return (
            <GuiAccordionItemReact
              key={section.uid}
              open={isOpen}
              onGuiToggle={(event) => onToggle(event, section.uid)}
            >
              <details open={isOpen}>
                <summary id={accordionButtonId(domId, section.uid)}>
                  {section.label as string}
                </summary>
                {child && (isOpen || templateData.renderMode !== 'activeOnly') ? (
                  <section
                    className="gui-widget"
                    role="region"
                    id={accordionSectionId(domId, section.uid)}
                    aria-labelledby={accordionButtonId(domId, section.uid)}
                  >
                    <WidgetRenderer widget={child} />
                  </section>
                ) : null}
              </details>
            </GuiAccordionItemReact>
          );
        })}
      </GuiAccordionReact>
    </div>
  );
}
