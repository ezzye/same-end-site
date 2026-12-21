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
  var paidKey = "same-end.plus.subscription.v1";
  function rememberSubscription(live) {
    try {
      if (live) localStorage.setItem(paidKey, "active");
      else localStorage.removeItem(paidKey);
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

  // src/plus-checkout.ts
  function createCheckout({ origin: origin2, el: el2, button: button2, notify: notify2, date: date2, lock: lock2, busy, change }) {
    let sales = false, plan = { state: "free" }, action;
    async function load() {
      try {
        const { checkout: checkout3, portal, company, contact } = await plusCall(origin2, { action: "availability" });
        if (company?.number === "17046305" && company.office) {
          el2("registered").textContent = "Registered office \xB7 " + company.office;
          el2("registered").hidden = false;
        }
        if (contact && /^[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+[.][a-zA-Z]{2,}$/.test(contact)) {
          const link2 = el2("contact-link"), cancel = el2("email-cancel");
          link2.textContent = contact;
          link2.href = "mailto:" + contact;
          el2("help-line").hidden = false;
          cancel.href = link2.href + "?subject=Same%20End%20Plus%20cancellation&body=" + encodeURIComponent(
            el2("cancellation-form").textContent + "\n\nName\nAddress\nDate I subscribed\nToday\u2019s date"
          );
          cancel.hidden = false;
        }
        sales = checkout3 === true;
        el2("manage-payments").hidden = true;
        if (portal && /^https:\/\/billing\.stripe\.com\/p\/login\/(?!test_)[a-zA-Z0-9_-]+$/.test(portal)) {
          el2("portal").href = portal;
          el2("manage-payments").hidden = false;
        }
      } catch {
        sales = false;
      }
      offers();
      if (plan.payment) el2("continue").hidden = !sales || !["starting", "open"].includes(plan.payment.status);
    }
    function offers() {
      const status = plan.payment?.status;
      const pending = !!status && !["ended", "expired", "paused"].includes(status);
      const available = sales && !pending && plan.state !== "plus";
      el2("subscribe").hidden = !available;
      el2("restore").hidden = !sales && el2("manage-payments").hidden || pending || plan.state === "plus";
      el2("free-terms").hidden = available;
      el2("paid-terms").hidden = !available;
      el2("invitation").hidden = sales;
      el2("subscription-info").hidden = !sales && !plan.payment;
      button2("join").className = available ? "link" : "cta";
      button2("join").textContent = available ? "Use a code for a free month" : "Join Plus with a code \u2192";
    }
    async function checkout2() {
      if (busy() || !sales) return;
      lock2(true);
      notify2("");
      try {
        const start = () => plusCall(origin2, { action: "checkout", pass: deviceKey() });
        const result = navigator.locks ? await navigator.locks.request("same-end.plus.enrol", start) : await start();
        if (!/^https:\/\/checkout\.stripe\.com\/c\/pay\/cs_live_[a-zA-Z0-9]+(?:#\S*)?$/.test(result.redirect))
          throw Error("Could not open Stripe. Check your plan before trying again.");
        location.assign(result.redirect);
      } catch (error) {
        notify2(error.message, true);
        el2("retry").hidden = false;
        lock2(false);
      }
    }
    function render(next) {
      plan = next;
      action = void 0;
      el2("order").hidden = true;
      offers();
      const paid = plan.payment;
      const status = paid?.status;
      const live = plan.state === "plus";
      el2("payment-step").hidden = true;
      el2("billing").hidden = !paid || !live;
      el2("recovery").hidden = !paid?.owner || !live;
      el2("cancel").hidden = !!paid;
      el2("share-device").hidden = !!paid && !paid.owner;
      el2("unfinished").hidden = true;
      if (!paid) return;
      const open = status === "starting" || status === "open";
      if (plan.state !== "plus") {
        if (status === "expired") return;
        const message = open ? "Your checkout hasn\u2019t finished. Continue with Stripe or close it to use a promo code." : status === "paused" ? "Plus is paused. You\u2019re on Free and won\u2019t be billed. Choose Subscribe to start a fresh month." : status === "ended" ? "Your subscription has ended. You\u2019re on Free." : status === "pending" ? "Stripe is still confirming your payment. You\u2019re on Free for now. Check again here before trying to pay again." : status === "review" ? "This payment needs review. Check your billing details in Stripe before you try again." : "We haven\u2019t confirmed this month\u2019s payment. Check your plan or update your card with Stripe.";
        el2("payment-title").textContent = open ? "Finish joining Plus" : status === "paused" ? "Taking a break" : status === "ended" ? "You\u2019re on Free" : "Check your payment";
        el2("payment-state").textContent = message;
        el2("continue").hidden = !open || !sales;
        el2("abandon").hidden = !open;
        el2("refresh").hidden = status === "ended" || status === "paused";
        el2("unfinished").hidden = false;
        if (open || status === "due" || status === "review" || status === "pending") {
          for (const id of ["intro", "chooser", "shortcut", "availability"]) el2(id).hidden = true;
        }
        return;
      }
      const until = date2(plan.until);
      el2("end-date").textContent = status === "active" ? "Your month of Plus renews on " + until + "." : status === "pausing" ? "Your pause starts on " + until + "." : "You\u2019ve cancelled. Plus is yours until " + until + ".";
      el2("renewal").textContent = !paid.owner ? "Manage your subscription from the browser you used to pay or through Stripe by email." : status === "active" ? "Your next payment is \xA33.99. Pause or cancel now and keep the rest of this month." : status === "pausing" ? "Payments will stop. You can keep renewing before your pause starts, or subscribe again whenever you\u2019re ready." : "There are no more payments scheduled. Your rooms and chat are still yours on Free.";
      el2("pause").hidden = !paid.owner || status !== "active";
      el2("resume").hidden = !paid.owner || status !== "pausing";
      el2("stop").hidden = !paid.owner || status === "ending";
    }
    for (const step of ["pause", "stop", "resume"]) {
      button2(step).onclick = () => {
        if (plan.state !== "plus" || busy()) return;
        action = step;
        const until = date2(plan.until);
        el2("step-text").textContent = step === "pause" ? "Keep Plus until " + until + ", then return to Free. No payments restart unless you choose to subscribe again." : step === "resume" ? "Stripe will take \xA33.99 on " + until + ", then monthly until you pause or cancel." : "Cancel the next payment and keep Plus until " + until + "? You\u2019ll then return to Free.";
        button2("step-yes").textContent = step === "pause" ? "Confirm pause" : step === "resume" ? "Keep renewing at \xA33.99 a month" : "Yes, cancel subscription";
        el2("payment-step").hidden = false;
        el2("step-text").focus();
      };
    }
    button2("step-back").onclick = () => {
      el2("payment-step").hidden = true;
      if (action) button2(action).focus();
      action = void 0;
    };
    button2("step-yes").onclick = () => {
      if (action) void change(action);
    };
    button2("abandon").onclick = () => void change("abandon");
    button2("refresh").onclick = () => void change("status");
    button2("subscribe").onclick = () => {
      if (!sales || busy()) return;
      el2("redeem").hidden = true;
      el2("order").hidden = false;
      el2("order-title").focus({ preventScroll: true });
      el2("order").scrollIntoView({ block: "start" });
    };
    button2("to-stripe").onclick = button2("continue").onclick = () => void checkout2();
    button2("stay-free").onclick = () => {
      el2("order").hidden = true;
      button2("subscribe").focus();
    };
    el2("terms-link").onclick = () => {
      el2("subscription-info").open = true;
    };
    button2("save-order").onclick = button2("save-plan").onclick = () => {
      const text = (name) => Array.from(el2(name).querySelectorAll("p")).filter((p) => !p.hidden).map((p) => p.textContent).join("\n\n");
      const planState = plan.state === "plus" && plan.payment ? el2("end-date").textContent : "";
      const body = [
        "Same End Plus \xB7 monthly subscription",
        "Saved " + date2(Date.now()),
        planState,
        text("monthly-summary"),
        text("paid-information"),
        text("supplier"),
        "https://www.sameend.com/plans/"
      ].filter(Boolean).join("\n\n");
      const url = URL.createObjectURL(new Blob([body], { type: "text/plain;charset=utf-8" }));
      const link2 = document.createElement("a");
      link2.href = url;
      link2.download = "Same-End-Plus-plan.txt";
      document.body.append(link2);
      link2.click();
      link2.remove();
      setTimeout(() => URL.revokeObjectURL(url), 6e4);
    };
    return { render, load };
  }

  // src/plans.ts
  var origin = readControlOrigin(document.querySelector('meta[name="same-end-control-origin"]').content);
  var el = (id) => document.getElementById(id);
  var code = el("code");
  var form = el("code-form");
  var feedback = el("feedback");
  var button = (id) => el(id);
  var recovering = false;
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
  var checkout = createCheckout({
    origin,
    el,
    button,
    notify,
    date,
    lock,
    busy: () => working,
    change: (action) => run(action, { returning: true })
  });
  function clearPair() {
    clearTimeout(pairTimer);
    el("recovery-code").textContent = "";
    el("recovery-code").hidden = true;
    el("recovery-date").textContent = "";
    el("pair-key").textContent = "";
    el("pair-key").hidden = true;
    el("pair-help").textContent = "";
  }
  function showForm(pair) {
    if (working || managed) return;
    recovering = false;
    link = pair;
    el("order").hidden = true;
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
    rememberSubscription(!!plan.payment && !["expired", "ended", "paused"].includes(plan.payment.status));
    for (const id of ["intro", "chooser", "shortcut", "availability"]) el(id).hidden = managed;
    el("manage").hidden = !managed;
    el("redeem").hidden = true;
    el("cancel-confirm").hidden = true;
    el("cancel-now").hidden = false;
    checkout.render(plan);
    el("cancel").open = false;
    code.value = "";
    if (plan.state === "plus") {
      if (!plan.payment) el("end-date").textContent = "Your free month ends on " + date(plan.until) + ". You\u2019ll go back to Free then. There is nothing to pay.";
      for (const b of document.querySelectorAll("[data-height]")) {
        b.setAttribute("aria-pressed", String(Number(b.dataset.height) === plan.picture));
      }
      if (plan.recovery && plan.recoveryUntil) {
        el("recovery-code").textContent = plan.recovery;
        el("recovery-code").hidden = false;
        el("recovery-date").textContent = "Save this now. It disappears when you leave. Valid once until " + date(plan.recoveryUntil) + ".";
        el("recovery-code").focus();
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
    const join = action === "redeem" || action === "link" || action === "recover";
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
      } else if (!plan.payment && plan.state === "free" && !["status", "abandon"].includes(action)) notify("Plus isn\u2019t active on this device.", true);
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
    if (openCode && !managed && !el("chooser").hidden) {
      openCode = false;
      showForm(false);
    }
  }
  function check() {
    if (working) return;
    el("retry").hidden = true;
    if (readPass()) {
      checking = true;
      const returning = ["#thanks", "#back"].includes(location.hash);
      if (returning) history.replaceState(null, "", location.pathname);
      void run("status", { returning }).finally(() => {
        checking = false;
        el("shortcut").hidden = managed || el("chooser").hidden;
        ready();
      });
    } else {
      draw({ state: "free" });
      lock(false);
      ready();
      if (location.hash === "#thanks") notify("Open this page in the browser you used to subscribe. You can also manage payments through Stripe.", true);
    }
  }
  button("shortcut").onclick = button("join").onclick = () => showForm(false);
  button("link").onclick = () => showForm(true);
  button("mode").onclick = () => showForm(recovering ? false : !link);
  button("backup").onclick = () => void run("backup");
  button("recover").onclick = () => {
    if (working || managed) return;
    showForm(false);
    recovering = true;
    el("form-title").textContent = "Recover your membership";
    el("explain").textContent = "Enter the long code from your password manager. You\u2019ll become the owner on this browser. All previous devices will be disconnected and can be paired again.";
    form.querySelector("label").textContent = "Recovery code";
    el("apply").textContent = "Recover and disconnect old devices";
    el("mode").textContent = "Use a promo code instead";
  };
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
    void run(recovering ? "recover" : link ? "link" : "redeem", { code: code.value.trim() });
  };
  window.addEventListener("pageshow", (e) => {
    if (e.persisted && !checking) {
      lock(false);
      checkout.load();
      check();
    }
  });
  window.addEventListener("pagehide", () => {
    clearPair();
    code.value = "";
  });
  window.addEventListener("storage", (e) => {
    if (e.key === "same-end.plus.until.v1" && el("redeem").hidden && !working) check();
  });
  check();
  checkout.load();
})();
