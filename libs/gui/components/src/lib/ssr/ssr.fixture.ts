import { html } from 'lit';
import type { ChartRenderer } from '../chart/types.js';
import '../components/alert.js';
import '../components/badge.js';
import '../components/breadcrumb.js';
import '../components/chart.js';
import '../components/checkbox.js';
import '../components/checkbox-group.js';
import '../components/dialog.js';
import '../components/link.js';
import '../components/menu.js';
import '../components/menu-button.js';
import '../components/otp.js';
import '../components/popover.js';
import '../components/progress.js';
import '../components/range-calendar.js';
import '../components/range-date-picker.js';
import '../components/range-time-picker.js';
import '../components/range-date-time-picker.js';
import '../components/rating.js';
import '../components/select.js';
import '../components/sidebar.js';
import '../components/slider.js';
import '../components/spinner.js';
import '../components/tab.js';
import '../components/tab-list.js';
import '../components/tab-panel.js';
import '../components/table.js';
import '../components/tabs.js';
import '../components/textinput.js';
import '../components/toast.js';
import '../components/tooltip.js';

/**
 * What the server render asks of the charts' renderer and loader: nothing, since a chart draws on
 * the client only.
 */
export const chartCalls = { mount: 0, load: 0 };

const chartRenderer: ChartRenderer = {
  mount() {
    chartCalls.mount++;
    throw new Error('A chart is never drawn on the server.');
  },
};

const loadChartRenderer = () => {
  chartCalls.load++;
  return Promise.resolve(chartRenderer);
};

/**
 * A page of elements shared by the server render and the resume specs: elements that render
 * their own content (the inputs and the links) and elements whose children are the app's (the breadcrumb, the
 * navigation menu, the sidebar, the alert, the tabs, the popover, the tooltip, the dialog, the menu and the table), one nested in the other, and the toaster,
 * which renders nothing until a toast arrives.
 *
 * Every value is an attribute: the client upgrades the elements from the HTML, so a property
 * binding such as `.options=${[...]}` would reach the server render only.
 */
export const serverTemplate = () =>
  html`<form id="checkout">
    <gui-breadcrumb>
      <nav aria-label="Breadcrumb">
        <ol>
          <li><button type="button" value="plans">Plans</button></li>
          <li><span aria-current="page">Checkout</span></li>
        </ol>
      </nav>
    </gui-breadcrumb>
    <gui-menu orientation="horizontal">
      <nav aria-label="Account">
        <ul>
          <li><button type="button" value="billing" aria-current="page">Billing</button></li>
          <li>
            <button type="button" value="team" popovertarget="account-team">Team</button>
            <gui-popover>
              <ul id="account-team" popover>
                <li><button type="button" value="members">Members</button></li>
                <li>
                  <button
                    type="button"
                    value="roles"
                    aria-expanded="false"
                    aria-controls="account-roles"
                  >
                    Roles
                  </button>
                  <ul id="account-roles" hidden>
                    <li><button type="button" value="admins">Admins</button></li>
                  </ul>
                </li>
              </ul>
            </gui-popover>
          </li>
        </ul>
      </nav>
    </gui-menu>
    <gui-alert variant="info">Yearly billing saves two months.</gui-alert>
    <gui-textinput
      uid="email"
      name="email"
      label="Email"
      hint="We send the receipt here."
      value="ada@example.com"
      required
    ></gui-textinput>
    <gui-tabs active="billing">
      <gui-tab-list aria-label="Checkout">
        <gui-tab panel="billing">Billing</gui-tab>
      </gui-tab-list>
      <gui-tab-panel name="billing">
        <gui-select
          uid="plan"
          name="plan"
          label="Plan"
          value="team"
          options='[{"label":"Starter","value":"starter"},{"label":"Team","value":"team"}]'
        ></gui-select>
      </gui-tab-panel>
    </gui-tabs>
    <button type="button" popovertarget="plan-help" id="plan-help-button">
      What does a plan include?
    </button>
    <gui-tooltip for="plan-help-button">Opens the plan details</gui-tooltip>
    <gui-popover placement="bottom-start">
      <div id="plan-help" popover>Every plan includes email support.</div>
    </gui-popover>
    <button type="button" popovertarget="plan-actions" id="plan-actions-button">Plan</button>
    <gui-menu-button>
      <div id="plan-actions" popover>
        <button type="button" value="upgrade">Upgrade</button>
        <hr />
        <button type="button" value="cancel">Cancel the plan</button>
      </div>
    </gui-menu-button>
    <gui-dialog placement="end">
      <dialog id="plan-dialog" aria-labelledby="plan-dialog-title">
        <h2 id="plan-dialog-title">Compare plans</h2>
        <gui-textinput uid="coupon" name="coupon" label="Coupon"></gui-textinput>
      </dialog>
    </gui-dialog>
    <gui-checkbox uid="terms" name="terms" label="I accept the terms" value="true"></gui-checkbox>
    <p>
      Read the
      <gui-link uid="terms-link" label="terms" href="/terms" target="_blank" rel="ugc"></gui-link>.
      <!-- A property, so the unsafe href reaches the server render and nothing else: the markup
      must not hold it anywhere. The client has no href, so it renders the same text. -->
      <gui-link uid="unsafe-link" label="Run" .href=${'javascript:alert(1)'}></gui-link>
    </p>
    <gui-slider uid="seats" name="seats" label="Seats" value="12" maximum="50"></gui-slider>
    <gui-otp uid="pin" name="pin" label="Sign-in code" value="123" groups="3,3"></gui-otp>
    <gui-checkbox-group
      uid="addons"
      name="addons"
      label="Add-ons"
      required
      values='["sso"]'
      options='[{"label":"Audit log","value":"audit"},{"label":"Single sign-on","value":"sso"}]'
    ></gui-checkbox-group>
    <gui-rating uid="support" name="support" label="Support so far" value="4"></gui-rating>
    <gui-range-date-picker
      uid="stay"
      name="stay"
      label="Stay"
      locale-id="en-US"
      value='{"start":"2026-03-02","end":"2026-03-06"}'
    ></gui-range-date-picker>
    <gui-range-time-picker
      uid="hours"
      name="hours"
      label="Opening hours"
      locale-id="en-US"
      hour-format="24"
      value='{"start":"09:00:00","end":"17:30:00"}'
    ></gui-range-time-picker>
    <gui-range-date-time-picker
      uid="rental"
      name="rental"
      label="Rental"
      locale-id="en-US"
      hour-format="24"
      value='{"start":"2026-03-02T09:00:00","end":"2026-03-06T17:30:00"}'
    ></gui-range-date-time-picker>
    <gui-range-calendar
      uid="trip"
      name="trip"
      label="Trip dates"
      locale-id="en-US"
      value='{"start":"2026-03-02","end":"2026-03-06"}'
    ></gui-range-calendar>
    <p>Plan status: <gui-badge variant="success">Active</gui-badge></p>
    <gui-progress
      uid="setup"
      label="Setting up your workspace"
      value="40"
      show-value
      locale-id="en-US"
    ></gui-progress>
    <gui-spinner label="Checking your coupon"></gui-spinner>
    <!-- Properties, so the renderer and the loader reach the server render only: it must call
    neither. The client has no renderer, so it shows that charts are not configured. -->
    <gui-chart
      uid="seats-chart"
      chart-type="bar"
      caption="Seats by month"
      ratio="4/3"
      locale-id="en-US"
      x="month"
      rows='[{"month":"Jan","seats":8},{"month":"Feb","seats":12}]'
      series='[{"key":"seats","name":"Seats"}]'
      .dependencies=${{ charts: chartRenderer }}
    ></gui-chart>
    <gui-chart
      uid="usage-chart"
      chart-type="line"
      caption="Usage by month"
      x="month"
      rows='[{"month":"Jan","usage":30}]'
      series='[{"key":"usage","name":"Usage"}]'
      .dependencies=${{ charts: loadChartRenderer }}
    ></gui-chart>
    <gui-table>
      <table>
        <caption>
          Plan seats
        </caption>
        <thead>
          <tr>
            <th scope="col">Seat</th>
            <th scope="col" class="gui-table__cell--end">Cost</th>
          </tr>
        </thead>
        <tbody>
          <tr>
            <td>Ada</td>
            <td class="gui-table__cell--end">12.00</td>
          </tr>
        </tbody>
      </table>
    </gui-table>
    <gui-sidebar side-size="sm">
      <button
        type="button"
        class="gui-sidebar__toggle"
        popovertarget="account-nav"
        aria-label="Open menu"
      ></button>
      <aside class="gui-sidebar__side" id="account-nav" popover aria-label="Account">
        <a href="#plans">Plans</a>
      </aside>
      <div class="gui-sidebar__main"><p>Seats and billing</p></div>
    </gui-sidebar>
    <gui-toaster placement="top-end"></gui-toaster>
  </form>`;
