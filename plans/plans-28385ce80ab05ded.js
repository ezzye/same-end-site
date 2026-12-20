"use strict";
(() => {
  // football-fixture.mjs
  var FOOTBALL_PATH = "/api/football-guide";
  var FOOTBALL_FEEDBACK_PATH = "/api/football-feedback";
  var GUIDE_BYTES = 256 * 1024;
  var LIVE_AGE = 3 * 6e4;

  // src/control-origin.ts
  function readControlOrigin(value) {
    if (value === "") return "";
    try {
      const u = new URL(value);
      if (u.protocol === "https:" && u.origin === value && !u.username && !u.password && !value.includes("*")) return value;
    } catch {
    }
    throw Error("Invalid Same End control origin configuration");
  }
  function roomRequestUrl(path, origin2) {
    if (![FOOTBALL_PATH, FOOTBALL_FEEDBACK_PATH, "/api/config", "/api/plus", "/api/page", "/api/rooms", "/api/socket-ticket", "/api/directory", "/api/directory-cover", "/api/directory?includeAway=1", "/api/programme-listing", "/api/web-source"].includes(path)) throw Error("Invalid room request path");
    return origin2 ? origin2 + path : path;
  }

  // src/plus-device.ts
  var storageKey = "same-end.plus.device.v1";
  var marker = "same-end.plus.until.v1";
  function readPass() {
    try {
      const key = localStorage.getItem(storageKey);
      return key && /^[A-Za-z0-9_-]{43}$/.test(key) ? key : void 0;
    } catch {
      return;
    }
  }
  function deviceKey() {
    const current = readPass();
    if (current) return current;
    const key = btoa(String.fromCharCode(...crypto.getRandomValues(new Uint8Array(32)))).slice(0, 43).replaceAll("+", "-").replaceAll("/", "_");
    try {
      localStorage.setItem(storageKey, key);
      if (readPass() === key) return key;
    } catch {
    }
    throw Error("Allow site storage in this browser so we can keep your month on this device.");
  }
  function rememberPlan(until) {
    try {
      if (until) localStorage.setItem(marker, String(until));
      else localStorage.removeItem(marker);
    } catch {
    }
  }
  async function plusCall(origin2, input) {
    let response;
    try {
      response = await fetch(roomRequestUrl("/api/plus", origin2), {
        method: "POST",
        body: JSON.stringify(input),
        headers: { "Content-Type": "application/json" },
        credentials: "omit",
        redirect: "error",
        cache: "no-store",
        referrerPolicy: "no-referrer",
        signal: AbortSignal.timeout(12e3)
      });
    } catch {
      throw Error("Could not reach Same End. Check your connection, then try again.");
    }
    const data = await response.json().catch(() => null);
    if (!response.ok || !data) throw Error(typeof data?.error === "string" ? data.error : "Could not confirm your plan. Please try again.");
    return data;
  }

  // src/plans.ts
  var origin = readControlOrigin(document.querySelector('meta[name="same-end-control-origin"]').content);
  var el = (id) => document.getElementById(id);
  var code = el("code");
  var form = el("code-form");
  var feedback = el("feedback");
  var button = (id) => el(id);
  var link = false;
  var working = false;
  var pairTimer;
  var checking = false;
  var managed = false;
  var date = (ms) => new Intl.DateTimeFormat("en-GB", { dateStyle: "long", timeStyle: "short" }).format(ms);
  function notify(text, error = false) {
    feedback.textContent = text;
    feedback.dataset.error = String(error);
    if (text) feedback.focus();
  }
  function clearPair() {
    clearTimeout(pairTimer);
    el("pair-key").textContent = "";
    el("pair-key").hidden = true;
    el("pair-help").textContent = "";
  }
  function showForm(pair) {
    if (working || managed) return;
    link = pair;
    el("redeem").hidden = false;
    el("form-title").textContent = pair ? "Bring Plus to this device" : "Your first month is free";
    el("explain").textContent = pair ? "On your first device, open My Plus and choose Use Plus on another device. Enter the one-use code here." : "Enter your promo code on this device. No sign-in or card. Cancel anytime. There\u2019s no automatic payment.";
    form.querySelector("label").textContent = pair ? "Device code" : "Promo code";
    el("apply").textContent = pair ? "Link this device" : "Start my free month";
    el("mode").textContent = pair ? "Use a promo code instead" : "Link a device instead";
    el("problem").textContent = "";
    code.value = "";
    code.focus({ preventScroll: true });
    el("redeem").scrollIntoView({ block: "center" });
  }
  function draw(plan) {
    clearPair();
    managed = plan.state === "plus";
    rememberPlan(plan.state === "plus" ? plan.until : void 0);
    for (const id of ["intro", "chooser", "shortcut", "availability"]) el(id).hidden = managed;
    el("manage").hidden = !managed;
    el("redeem").hidden = true;
    el("cancel-confirm").hidden = true;
    el("cancel-now").hidden = false;
    el("cancel").open = false;
    code.value = "";
    if (plan.state === "plus") {
      el("end-date").textContent = "Your free month ends on " + date(plan.until) + ". You\u2019ll go back to Free then. There is nothing to pay.";
      for (const b of document.querySelectorAll("[data-height]")) {
        b.setAttribute("aria-pressed", String(Number(b.dataset.height) === plan.picture));
      }
      if (plan.pairCode && plan.pairUntil) {
        el("pair-key").hidden = false;
        el("pair-key").textContent = plan.pairCode;
        el("pair-help").textContent = "Keep this private. Valid once until " + date(plan.pairUntil) + ".";
        pairTimer = window.setTimeout(() => {
          clearPair();
          el("pair-help").textContent = "That code has expired. You can get another.";
        }, Math.max(0, plan.pairUntil - Date.now()));
      }
    } else if (plan.state === "cancelled" || plan.state === "expired") {
      notify(plan.state === "cancelled" ? "Plus is cancelled. You\u2019re on Free and nothing will be charged." : "Your month of Plus has ended. You\u2019re on Free. There is nothing to pay.");
    }
  }
  function lock(on) {
    working = on;
    for (const b of document.querySelectorAll("button")) b.disabled = on;
    code.readOnly = on;
    form.setAttribute("aria-busy", String(on));
  }
  var request = (action, data = {}) => plusCall(origin, { action, pass: deviceKey(), ...data });
  async function run(action, extra = {}) {
    if (working) return;
    lock(true);
    notify("");
    el("problem").textContent = "";
    const join = action === "redeem" || action === "link";
    try {
      const work = () => request(action, extra);
      const plan = join && navigator.locks ? await navigator.locks.request("same-end.plus.enrol", work) : await work();
      if (!["free", "plus", "cancelled", "expired"].includes(plan.state)) throw Error("Could not check your membership.");
      draw(plan);
      if (plan.state === "plus") {
        if (join) {
          el("active-title").focus();
          el("manage").scrollIntoView({ block: "start" });
        } else if (action === "picture") notify(plan.picture + "p selected for your next room.");
        else if (action === "pair") el("pair-key").scrollIntoView({ block: "center" });
      } else if (plan.state === "free" && action !== "status") notify("Plus isn\u2019t active on this device.", true);
    } catch (error) {
      const message = error.message;
      if (join) {
        el("problem").textContent = message;
        code.focus();
        code.select();
      } else {
        notify(message, true);
        el("retry").hidden = false;
      }
    } finally {
      lock(false);
    }
  }
  var openCode = location.hash === "#redeem";
  function ready() {
    if (openCode && !managed) {
      openCode = false;
      showForm(false);
    }
  }
  function check() {
    if (working) return;
    el("retry").hidden = true;
    if (readPass()) {
      checking = true;
      void run("status").finally(() => {
        checking = false;
        el("shortcut").hidden = managed;
        ready();
      });
    } else {
      draw({ state: "free" });
      lock(false);
      ready();
    }
  }
  button("shortcut").onclick = button("join").onclick = () => showForm(false);
  button("link").onclick = () => showForm(true);
  button("mode").onclick = () => showForm(!link);
  button("make-pair").onclick = () => void run("pair");
  button("cancel-now").onclick = () => {
    el("cancel-confirm").hidden = false;
    el("cancel-now").hidden = true;
    button("keep").focus();
  };
  button("keep").onclick = () => {
    el("cancel-confirm").hidden = true;
    el("cancel-now").hidden = false;
    el("cancel").open = false;
  };
  button("confirm").onclick = () => void run("cancel");
  button("retry").onclick = check;
  for (const b of document.querySelectorAll("[data-height]")) b.onclick = () => void run("picture", { picture: Number(b.dataset.height) });
  form.onsubmit = (event) => {
    event.preventDefault();
    if (!code.value.trim()) {
      el("problem").textContent = "Enter a code.";
      return;
    }
    void run(link ? "link" : "redeem", { code: code.value.trim() });
  };
  window.addEventListener("pageshow", (e) => {
    if (e.persisted && !checking) check();
  });
  window.addEventListener("pagehide", () => {
    clearPair();
    code.value = "";
  });
  window.addEventListener("storage", (e) => {
    if (e.key === "same-end.plus.until.v1" && el("redeem").hidden && !working) check();
  });
  check();
})();
