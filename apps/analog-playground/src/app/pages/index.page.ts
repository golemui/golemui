import { Component } from '@angular/core';
import { RouterLink } from '@angular/router';

@Component({
  imports: [RouterLink],
  selector: 'app-landing-page',
  styles: [
    `
      :host {
        display: block;
      }
      .kx-landing {
        --kx-bg: #f6f7fb;
        --kx-fg: #1a1f2c;
        --kx-muted: #6b7280;
        --kx-border: #e5e7eb;
        --kx-card: #ffffff;
        --kx-card-hover-border: #d6d9e0;
        --kx-shadow: 0 1px 2px rgba(15, 23, 42, 0.04), 0 8px 24px rgba(15, 23, 42, 0.06);
        --kx-shadow-hover: 0 1px 2px rgba(15, 23, 42, 0.04), 0 16px 36px rgba(15, 23, 42, 0.1);
        --kx-accent-json: #6366f1;
        --kx-accent-signup: #8b5cf6;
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
          --kx-accent-widget-errors: #f87171;
          --kx-code-bg: rgba(255, 255, 255, 0.08);
        }
      }
      .kx-landing__inner {
        max-width: 1080px;
        margin: 0 auto;
      }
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
        transition:
          transform 0.18s ease,
          box-shadow 0.18s ease,
          border-color 0.18s ease;
        position: relative;
        overflow: hidden;
      }
      .kx-card:hover {
        transform: translateY(-2px);
        box-shadow: var(--kx-shadow-hover);
        border-color: var(--kx-card-hover-border);
      }
      .kx-card::before {
        content: '';
        position: absolute;
        inset: 0 0 auto 0;
        height: 4px;
        background: var(--kx-card-accent);
      }
      .kx-card--json {
        --kx-card-accent: var(--kx-accent-json);
      }
      .kx-card--signup {
        --kx-card-accent: var(--kx-accent-signup);
      }
      .kx-card--widget-errors {
        --kx-card-accent: var(--kx-accent-widget-errors);
      }
      .kx-card__head {
        display: flex;
        align-items: center;
        gap: 0.75rem;
      }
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
      .kx-card__title {
        font-size: 1.35rem;
        font-weight: 600;
        margin: 0;
      }
      .kx-card__desc {
        color: var(--kx-muted);
        margin: 0;
        line-height: 1.55;
      }
      .kx-card__list {
        list-style: none;
        padding: 0;
        margin: 0;
        display: grid;
        gap: 0.4rem;
      }
      .kx-card__list li {
        padding-left: 1.25rem;
        position: relative;
        line-height: 1.45;
        font-size: 0.95rem;
      }
      .kx-card__list li::before {
        content: '';
        position: absolute;
        left: 0;
        top: 0.55rem;
        width: 6px;
        height: 6px;
        border-radius: 50%;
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
      .kx-card:hover .kx-card__cta__arrow {
        transform: translateX(3px);
      }
      .kx-card__cta__arrow {
        transition: transform 0.18s ease;
      }
      code {
        font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
        font-size: 0.92em;
        background: var(--kx-code-bg);
        padding: 0.05rem 0.35rem;
        border-radius: 4px;
      }
    `,
  ],
  template: `
    <div class="kx-landing">
      <div class="kx-landing__inner">
        <span class="kx-landing__eyebrow">Analog Playground</span>
        <h1 class="kx-landing__title">GolemUI Kitchen Sink</h1>
        <p class="kx-landing__subtitle">
          Three forms, each one a JSON definition: the kitchen sink with every widget, a short
          sign-up form, and a form whose expressions fail. Every page is rendered on the server and
          hydrated in the browser.
        </p>

        <div class="kx-landing__grid">
          <a routerLink="/json/kitchen-sink" class="kx-card kx-card--json">
            <div class="kx-card__head">
              <span class="kx-card__badge">JSON Path</span>
            </div>
            <h2 class="kx-card__title">Declarative form definition</h2>
            <p class="kx-card__desc">
              A plain JSON tree describing layouts, inputs, validators and event handlers. Ideal
              when the form lives in a database, is generated by an external tool, or needs to
              round-trip across services.
            </p>
            <ul class="kx-card__list">
              <li>Schema-driven UIs &amp; backend-defined forms</li>
              <li>Easy to serialize, diff and version</li>
              <li>No build-time dependency on form authors' tooling</li>
            </ul>
            <span class="kx-card__cta">
              Open JSON kitchen sink
              <span class="kx-card__cta__arrow">→</span>
            </span>
          </a>

          <a routerLink="/json/signup" class="kx-card kx-card--signup">
            <div class="kx-card__head">
              <span class="kx-card__badge">Small form</span>
            </div>
            <h2 class="kx-card__title">Sign-up form</h2>
            <p class="kx-card__desc">
              A short form in one tab, with custom validation messages and fields that appear for a
              paid plan. This page is prerendered at build time.
            </p>
            <ul class="kx-card__list">
              <li>Custom validation messages</li>
              <li>Fields that depend on a form state</li>
              <li>A submit button that is disabled while the form is invalid</li>
            </ul>
            <span class="kx-card__cta">
              Open sign-up form
              <span class="kx-card__cta__arrow">→</span>
            </span>
          </a>

          <a routerLink="/json/widget-errors" class="kx-card kx-card--widget-errors">
            <div class="kx-card__head">
              <span class="kx-card__badge">Widget errors</span>
            </div>
            <h2 class="kx-card__title">Widgets whose expressions fail</h2>
            <p class="kx-card__desc">
              A form whose texts and labels read values that the data does not have yet. The server
              sends a fallback in the place of each such widget, and the browser sends the report.
            </p>
            <ul class="kx-card__list">
              <li>A fallback in the server markup</li>
              <li>No report during the server render</li>
              <li>The report of the browser start</li>
            </ul>
            <span class="kx-card__cta">
              Open the widget errors page
              <span class="kx-card__cta__arrow">&rarr;</span>
            </span>
          </a>
        </div>
      </div>
    </div>
  `,
})
export default class LandingPage {}
