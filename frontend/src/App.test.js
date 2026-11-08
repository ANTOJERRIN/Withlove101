import React, { act } from "react";
import { createRoot } from "react-dom/client";
import App from "./App";
import schema from "./test-schema.json";

global.IS_REACT_ACT_ENVIRONMENT = true;
let root, host;
const exampleResult = { id: "sample-assessment", created_at: "2026-11-07T10:00:00Z", probability: 82.5, risk_level: "high", model_class: 1, health_status: "Experimental model score", recommendations: ["Discuss with a qualified professional."], saved: false };
const reply = data => Promise.resolve({ ok: true, json: async () => data });
const reject = (status, detail) => Promise.resolve({ ok: false, status, json: async () => ({ detail }) });
function route(url) {
  if (url.endsWith("/feature-info")) return reply(schema);
  if (url.endsWith("/health")) return reply({ model_loaded: true, model_class: 1, chat_mode: "educational" });
  if (url.endsWith("/auth/me")) return reply({ user: null });
  if (url.endsWith("/predict")) return reply(exampleResult);
  if (url.endsWith("/chat")) return reply({ response: "This model is unverified.", mode: "educational", sources: [] });
  throw new Error("Unexpected request " + url);
}
const button = text => [...host.querySelectorAll("button")].find(b => b.textContent === text);
async function click(element) { expect(element).toBeTruthy(); await act(async () => element.click()); }
async function fill(selector, value) {
  const element = host.querySelector(selector);
  expect(element).toBeTruthy();
  await act(async () => {
    const setter = Object.getOwnPropertyDescriptor(element.tagName === "SELECT" ? HTMLSelectElement.prototype : HTMLInputElement.prototype, "value").set;
    setter.call(element, value);
    element.dispatchEvent(new Event(element.tagName === "SELECT" ? "change" : "input", { bubbles: true }));
  });
}
async function walkthrough() {
  await click(button("Use example data"));
  await click(button("Next: lifestyle "));
  await click(host.querySelector('[data-testid="predict-risk-btn"]'));
}
beforeEach(async () => {
  localStorage.clear();
  window.matchMedia = jest.fn(() => ({ matches: false, addEventListener: jest.fn(), removeEventListener: jest.fn() }));
  jest.useFakeTimers();
  global.fetch = jest.fn(route);
  global.IntersectionObserver = class { observe() {} disconnect() {} };
  window.scrollTo = jest.fn();
  window.print = jest.fn();
  Element.prototype.scrollIntoView = jest.fn();
  HTMLDialogElement.prototype.showModal = jest.fn();
  HTMLDialogElement.prototype.close = jest.fn();
  if (!global.crypto) global.crypto = { randomUUID: () => "test-session" };
  else if (!global.crypto.randomUUID) global.crypto.randomUUID = () => "test-session";
  host = document.createElement("div"); document.body.appendChild(host);
  root = createRoot(host);
  await act(async () => root.render(<App />));
});
afterEach(async () => {
  await act(async () => root.unmount());
  host.remove(); jest.clearAllTimers(); jest.useRealTimers();
});

test("loads the schema and truthfully labels the assistant", () => {
  expect(host.textContent).toContain("Ready to explore");
  expect(host.textContent).toContain("Built-in educational guide");
  expect(host.textContent).toContain("0/26 fields");
  expect(host.querySelector("#sex").value).toBe("");
});

test("incomplete clinical inputs cannot advance or submit", async () => {
  await click(button("Next: lifestyle "));
  expect(host.querySelector('[role="alert"]').textContent).toContain("Age");
  expect(fetch.mock.calls.some(([url]) => url.endsWith("/predict"))).toBe(false);
});

test("complete walkthrough preserves zero values and shows real output", async () => {
  await walkthrough();
  const [, options] = fetch.mock.calls.find(([url]) => url.endsWith("/predict"));
  const payload = JSON.parse(options.body);
  expect(payload.sex).toBe(0); expect(payload.gender).toBe(0);
  expect(payload.oldpeak).toBe(0); expect(payload.slope).toBe(0);
  expect(payload.thal).toBe(0);
  expect(host.querySelector('[data-testid="risk-probability-value"]').textContent).toBe("82.50%");
  expect(host.textContent).toContain("Higher score band");
  expect(host.textContent).toContain("Guest assessment");
});

test("missing lifestyle values block submission even when clinical fields are filled", async () => {
  await click(button("Use example data"));
  await click(button("Next: lifestyle "));
  await fill("#bmi", "");
  await click(host.querySelector('[data-testid="predict-risk-btn"]'));
  expect(host.querySelector('[role="alert"]').textContent).toContain("Body mass index");
  expect(fetch.mock.calls.some(([url]) => url.endsWith("/predict"))).toBe(false);
});

test("model failure shows an error and never fabricates a score", async () => {
  fetch.mockImplementation(url => url.endsWith("/predict") ? reject(503, "Prediction model is unavailable.") : route(url));
  await walkthrough();
  expect(host.querySelector('[role="alert"]').textContent).toContain("Prediction model is unavailable.");
  expect(host.querySelector('[data-testid="risk-probability-value"]')).toBeNull();
});

test("new assessment clears old results and inputs", async () => {
  await walkthrough();
  await click(button("New assessment"));
  expect(host.querySelector('[data-testid="risk-probability-value"]')).toBeNull();
  expect(host.querySelector("#age").value).toBe("");
});

test("guest journal explains sign in and does not request private history", async () => {
  await click(button("Journal"));
  expect(host.textContent).toContain("Keep the full picture together.");
  expect(fetch.mock.calls.some(([url]) => url.includes("/assessments"))).toBe(false);
});

test("guide exposes privacy and actual model limitations", async () => {
  await click(button("Guide & privacy"));
  expect(host.textContent).toContain("1,012 have conflicting ages");
  expect(host.textContent).toContain("Guest assessments");
  expect(host.querySelector('a[href^="https://www.heart.org/"]')).not.toBeNull();
});

test("chat sends bounded history and does not share assessment by default", async () => {
  await fill('input[aria-label="Your question"]', "Explain my score");
  await click(host.querySelector('button[aria-label="Send message"]'));
  const [, options] = fetch.mock.calls.find(([url]) => url.endsWith("/chat"));
  const payload = JSON.parse(options.body);
  expect(payload.message).toBe("Explain my score");
  expect(payload.share_context).toBe(false); expect(payload.health_context).toBeNull();
  expect(host.textContent).toContain("This model is unverified.");
});

test("service failure has a retry path instead of endless loading", async () => {
  fetch.mockImplementation(() => Promise.reject(new Error("offline")));
  await click(button("New assessment"));
  // Explicitly remount to exercise startup failure.
  await act(async () => { root.unmount(); root = createRoot(host); root.render(<App />); });
  expect(host.textContent).toContain("Cannot reach WithLove");
  expect(button("Retry connection")).toBeTruthy();
});

test("reset ignores an assessment response still in flight", async () => {
  let resolvePrediction;
  fetch.mockImplementation(url => url.endsWith("/predict") ? new Promise(resolve => { resolvePrediction = resolve; }) : route(url));
  await walkthrough();
  await click(button("New assessment"));
  await act(async () => resolvePrediction(await reply(exampleResult)));
  expect(host.querySelector('[data-testid="risk-probability-value"]')).toBeNull();
  expect(host.querySelector("#age").value).toBe("");
});

test("expired prediction session prompts sign in and preserves inputs", async () => {
  fetch.mockImplementation(url => url.endsWith("/predict") ? reject(401, "Your session expired.") : route(url));
  await walkthrough();
  expect(host.textContent).toContain("Your session expired");
  expect(host.querySelector('[data-testid="risk-probability-value"]')).toBeNull();
  expect(host.querySelector("#bmi").value).toBe("24");
});

test("unresponsive prediction stops with a retryable timeout", async () => {
  fetch.mockImplementation((url, options) => url.endsWith("/predict") ? new Promise((resolve, rejectRequest) => {
    options.signal.addEventListener("abort", () => rejectRequest(new DOMException("Aborted", "AbortError")));
  }) : route(url));
  await walkthrough();
  await act(async () => jest.advanceTimersByTime(40000));
  expect(host.textContent).toContain("The service took too long");
  expect(host.querySelector('[data-testid="predict-risk-btn"]').disabled).toBe(false);
});

test("account flow saves, reopens and removes a report through the UI", async () => {
  const user = { id: "test-owner", email: "owner@example.test" };
  let entries = [];
  fetch.mockImplementation((url, options = {}) => {
    if (url.endsWith("/auth/register") || url.endsWith("/auth/login")) return reply({ user });
    if (url.endsWith("/auth/logout")) return reply({ ok: true });
    if (url.endsWith("/predict")) {
      const result = { ...exampleResult, saved: true };
      entries = [{ result, health_data: JSON.parse(options.body) }];
      return reply(result);
    }
    if (url.includes("/assessments?") && options.method !== "DELETE") return reply({ items: entries, total: entries.length });
    if (url.endsWith("/assessments/sample-assessment") && options.method === "DELETE") { entries = []; return reply({ ok: true }); }
    return route(url);
  });
  await click(button("Sign in"));
  await click(button("New here? Create an account"));
  await fill("#auth-email", user.email);
  await fill("#auth-password", "test-password-123");
  await act(async () => host.querySelector("dialog form").dispatchEvent(new Event("submit", { bubbles: true, cancelable: true })));
  expect(host.querySelector("dialog")).toBeNull();
  await walkthrough();
  expect(host.textContent).toContain("Saved to journal");
  await click(button("Journal"));
  expect(host.textContent).toContain("1 saved");
  await click(button("View report "));
  expect(host.querySelector('[data-testid="risk-probability-value"]').textContent).toBe("82.50%");
  expect(host.querySelector("#sex").value).toBe("0");
  await click(button("Print / PDF"));
  expect(window.print).toHaveBeenCalled();
  expect(host.querySelector(".print-report").textContent).toContain("Age (years)");
  await click(button("Journal"));
  await click(host.querySelector('button[aria-label^="Delete assessment"]'));
  await click(button("Delete"));
  expect(host.textContent).toContain("0 saved");
  await click(host.querySelector('button[aria-label="Sign out"]'));
  expect(button("Sign in")).toBeTruthy();
  expect(host.querySelector('[data-testid="risk-probability-value"]')).toBeNull();
});

test("dark theme persists through navigation and remount", async () => {
  await click(host.querySelector('button[aria-label="Dark theme"]'));
  expect(document.documentElement.dataset.theme).toBe("dark");
  expect(localStorage.getItem("withlove-theme")).toBe("dark");
  await click(button("Journal"));
  expect(document.documentElement.dataset.theme).toBe("dark");
  await act(async () => { root.unmount(); root = createRoot(host); root.render(<App />); });
  expect(host.querySelector('button[aria-label="Dark theme"]').getAttribute("aria-pressed")).toBe("true");
  await click(host.querySelector('button[aria-label="Light theme"]'));
  expect(document.documentElement.dataset.theme).toBe("light");
});

test("system theme follows appearance changes and manual selection overrides it", async () => {
  let change;
  const media = { matches: false, addEventListener: (name, listener) => { change = listener; }, removeEventListener: jest.fn() };
  window.matchMedia = jest.fn(() => media);
  await click(host.querySelector('button[aria-label="Dark theme"]'));
  await click(host.querySelector('button[aria-label="System theme"]'));
  await act(async () => { media.matches = true; change(); });
  expect(document.documentElement.dataset.theme).toBe("dark");
  await click(host.querySelector('button[aria-label="Light theme"]'));
  await act(async () => change());
  expect(document.documentElement.dataset.theme).toBe("light");
});

test("retrying an assessment keeps its submission key", async () => {
  let attempts = 0;
  fetch.mockImplementation(url => url.endsWith("/predict") ? (++attempts === 1 ? reject(503, "Please retry.") : reply(exampleResult)) : route(url));
  await walkthrough();
  await click(host.querySelector('[data-testid="predict-risk-btn"]'));
  const requests = fetch.mock.calls.filter(([url]) => url.endsWith("/predict"));
  expect(requests).toHaveLength(2);
  expect(requests[0][1].headers["Idempotency-Key"]).toBeTruthy();
  expect(requests[1][1].headers["Idempotency-Key"]).toBe(requests[0][1].headers["Idempotency-Key"]);
});
