import { describe, expect, it } from 'vitest';
import { lintCardRegions } from './card-regions';

// Run: npx vitest run --config libs/gui/mcp/vite.config.ts src/shared/lint/card-regions.spec.ts

const photo = { uid: 'photo', kind: 'display', type: 'image', props: { src: '/a.png', alt: '' } };
const text = { uid: 'text', kind: 'display', type: 'typography', props: { text: 'Seats' } };
const actions = { uid: 'actions', kind: 'action', type: 'button', label: 'Choose' };

const cardWith = (
  props: Record<string, unknown>,
  children: unknown[] = [photo, text, actions],
) => ({
  form: [{ uid: 'plan', kind: 'layout', type: 'card', props, children }],
});

describe('lintCardRegions', () => {
  it('gives no finding when each region names a different child and every child is named', () => {
    expect(lintCardRegions(cardWith({ media: 'photo', body: 'text', footer: 'actions' }))).toEqual(
      [],
    );
  });

  it('gives no finding for a card with a body only', () => {
    expect(lintCardRegions(cardWith({ body: 'text' }, [text]))).toEqual([]);
  });

  it('reports a region that names no direct child', () => {
    const findings = lintCardRegions(cardWith({ body: 'text', footer: 'buy' }, [text]));

    expect(findings).toHaveLength(1);
    expect(findings[0].path).toBe('/form/0/props/footer');
    expect(findings[0].message).toBe(
      'The card "plan" names "buy" in `footer`, but none of its children has that uid, so the region renders empty.',
    );
    expect(findings[0].suggestion).toMatch(/"text"/);
  });

  it('reports a region that names a grandchild, which is no direct child', () => {
    const grid = { uid: 'grid', kind: 'layout', type: 'grid', children: [text] };
    const findings = lintCardRegions(cardWith({ body: 'grid', footer: 'text' }, [grid]));

    expect(findings.map((finding) => finding.path)).toEqual(['/form/0/props/footer']);
  });

  it('reports two regions that name the same child, at the second one', () => {
    const findings = lintCardRegions(cardWith({ body: 'text', footer: 'text' }, [text]));

    expect(findings).toHaveLength(1);
    expect(findings[0].path).toBe('/form/0/props/footer');
    expect(findings[0].message).toBe(
      'The card "plan" names "text" in `body` and `footer`. A child goes in one region: it renders in `body` only.',
    );
  });

  it('reports a child that no region names, and one with no uid', () => {
    const findings = lintCardRegions(
      cardWith({ body: 'text' }, [text, actions, { kind: 'display', type: 'spinner' }]),
    );

    expect(findings.map((finding) => finding.path)).toEqual([
      '/form/0/children/1',
      '/form/0/children/2',
    ]);
    expect(findings[0].message).toBe(
      'The card "plan" has a child "actions" that no region names, so it does not render.',
    );
    expect(findings[1].message).toMatch(/^Child 2 of the card "plan" has no `uid`/);
  });

  it('reports every child of a card with no props', () => {
    const definition = { form: [{ kind: 'layout', type: 'card', children: [text] }] };

    expect(lintCardRegions(definition)).toEqual([
      expect.objectContaining({
        path: '/form/0/children/0',
        message: 'This card has a child "text" that no region names, so it does not render.',
      }),
    ]);
  });

  it('checks the region overrides of a state, and counts a child named in a state as named', () => {
    const findings = lintCardRegions(
      cardWith({ body: 'text', 'body.compact': 'actions', 'footer.compact': 'gone' }, [
        text,
        actions,
      ]),
    );

    expect(findings.map((finding) => finding.path)).toEqual(['/form/0/props/footer.compact']);
  });

  it('reports two regions that name the same child in a state', () => {
    const findings = lintCardRegions(
      cardWith({ body: 'text', footer: 'actions', 'footer.compact': 'text' }, [text, actions]),
    );

    expect(findings).toHaveLength(1);
    expect(findings[0].path).toBe('/form/0/props/footer.compact');
    expect(findings[0].message).toMatch(/in the state "compact"/);
  });

  it('checks a card with a chunk reference child only for a shared child', () => {
    const chunk = { $ref: './plan-body.form-chunk.json' };

    expect(lintCardRegions(cardWith({ body: 'planBody', footer: 'x' }, [chunk, text]))).toEqual([]);
    expect(
      lintCardRegions(cardWith({ body: 'planBody', footer: 'planBody' }, [chunk])).map(
        (finding) => finding.path,
      ),
    ).toEqual(['/form/0/props/footer']);
  });

  it('finds a card at any depth, in a repeater template too', () => {
    const definition = {
      form: [
        {
          kind: 'input',
          type: 'repeater',
          path: 'products',
          props: {
            template: {
              kind: 'layout',
              type: 'grid',
              children: [{ uid: 'product', kind: 'layout', type: 'card', children: [text] }],
            },
          },
        },
      ],
    };

    expect(lintCardRegions(definition).map((finding) => finding.path)).toEqual([
      '/form/0/props/template/children/0/children/0',
    ]);
  });

  it('ignores a custom widget named card, which is no layout', () => {
    const definition = { form: [{ kind: 'display', type: 'card', children: [text] }] };

    expect(lintCardRegions(definition)).toEqual([]);
  });
});
