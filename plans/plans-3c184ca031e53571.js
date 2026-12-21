/*!
uqr
MIT License

Copyright (c) Project Nayuki
Copyright (c) 2023 Anthony Fu <https://github.com/antfu>

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.

*/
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
  var PlusRequestError = class extends Error {
    constructor(message, status) {
      super(message);
      this.status = status;
    }
    get retryable() {
      return this.status === 0 || this.status >= 500;
    }
  };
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
      throw new PlusRequestError("Could not reach Same End. Check your connection, then try again.", 0);
    }
    const data = await response.json().catch(() => null);
    if (!response.ok || !data) throw new PlusRequestError(typeof data?.error === "string" ? data.error : "Could not confirm your plan. Please try again.", response.ok ? 0 : response.status);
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

  // node_modules/uqr/dist/index.mjs
  var QrCodeDataType = /* @__PURE__ */ ((QrCodeDataType2) => {
    QrCodeDataType2[QrCodeDataType2["Border"] = -1] = "Border";
    QrCodeDataType2[QrCodeDataType2["Data"] = 0] = "Data";
    QrCodeDataType2[QrCodeDataType2["Function"] = 1] = "Function";
    QrCodeDataType2[QrCodeDataType2["Position"] = 2] = "Position";
    QrCodeDataType2[QrCodeDataType2["Timing"] = 3] = "Timing";
    QrCodeDataType2[QrCodeDataType2["Alignment"] = 4] = "Alignment";
    return QrCodeDataType2;
  })(QrCodeDataType || {});
  var LOW = [0, 1];
  var MEDIUM = [1, 0];
  var QUARTILE = [2, 3];
  var HIGH = [3, 2];
  var EccMap = {
    L: LOW,
    M: MEDIUM,
    Q: QUARTILE,
    H: HIGH
  };
  var NUMERIC_REGEX = /^\d*$/;
  var ALPHANUMERIC_REGEX = /^[A-Z0-9 $%*+./:-]*$/;
  var ALPHANUMERIC_CHARSET = "0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ $%*+-./:";
  var MIN_VERSION = 1;
  var MAX_VERSION = 40;
  var PENALTY_N1 = 3;
  var PENALTY_N2 = 3;
  var PENALTY_N3 = 40;
  var PENALTY_N4 = 10;
  var ECC_CODEWORDS_PER_BLOCK = [
    // Version: (note that index 0 is for padding, and is set to an illegal value)
    // 0,  1,  2,  3,  4,  5,  6,  7,  8,  9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19, 20, 21, 22, 23, 24, 25, 26, 27, 28, 29, 30, 31, 32, 33, 34, 35, 36, 37, 38, 39, 40    Error correction level
    [-1, 7, 10, 15, 20, 26, 18, 20, 24, 30, 18, 20, 24, 26, 30, 22, 24, 28, 30, 28, 28, 28, 28, 30, 30, 26, 28, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30],
    // Low
    [-1, 10, 16, 26, 18, 24, 16, 18, 22, 22, 26, 30, 22, 22, 24, 24, 28, 28, 26, 26, 26, 26, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28],
    // Medium
    [-1, 13, 22, 18, 26, 18, 24, 18, 22, 20, 24, 28, 26, 24, 20, 30, 24, 28, 28, 26, 30, 28, 30, 30, 30, 30, 28, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30],
    // Quartile
    [-1, 17, 28, 22, 16, 22, 28, 26, 26, 24, 28, 24, 28, 22, 24, 24, 30, 28, 28, 26, 28, 30, 24, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30]
    // High
  ];
  var NUM_ERROR_CORRECTION_BLOCKS = [
    // Version: (note that index 0 is for padding, and is set to an illegal value)
    // 0, 1, 2, 3, 4, 5, 6, 7, 8, 9,10, 11, 12, 13, 14, 15, 16, 17, 18, 19, 20, 21, 22, 23, 24, 25, 26, 27, 28, 29, 30, 31, 32, 33, 34, 35, 36, 37, 38, 39, 40    Error correction level
    [-1, 1, 1, 1, 1, 1, 2, 2, 2, 2, 4, 4, 4, 4, 4, 6, 6, 6, 6, 7, 8, 8, 9, 9, 10, 12, 12, 12, 13, 14, 15, 16, 17, 18, 19, 19, 20, 21, 22, 24, 25],
    // Low
    [-1, 1, 1, 1, 2, 2, 4, 4, 4, 5, 5, 5, 8, 9, 9, 10, 10, 11, 13, 14, 16, 17, 17, 18, 20, 21, 23, 25, 26, 28, 29, 31, 33, 35, 37, 38, 40, 43, 45, 47, 49],
    // Medium
    [-1, 1, 1, 2, 2, 4, 4, 6, 6, 8, 8, 8, 10, 12, 16, 12, 17, 16, 18, 21, 20, 23, 23, 25, 27, 29, 34, 34, 35, 38, 40, 43, 45, 48, 51, 53, 56, 59, 62, 65, 68],
    // Quartile
    [-1, 1, 1, 2, 4, 4, 4, 5, 6, 8, 8, 11, 11, 16, 16, 18, 16, 19, 21, 25, 25, 25, 34, 30, 32, 35, 37, 40, 42, 45, 48, 51, 54, 57, 60, 63, 66, 70, 74, 77, 81]
    // High
  ];
  var QrCode = class {
    /* -- Constructor (low level) and fields -- */
    // Creates a new QR Code with the given version number,
    // error correction level, data codeword bytes, and mask number.
    // This is a low-level API that most users should not use directly.
    // A mid-level API is the encodeSegments() function.
    constructor(version, ecc, dataCodewords, msk) {
      this.version = version;
      this.ecc = ecc;
      if (version < MIN_VERSION || version > MAX_VERSION)
        throw new RangeError("Version value out of range");
      if (msk < -1 || msk > 7)
        throw new RangeError("Mask value out of range");
      this.size = version * 4 + 17;
      const row = Array.from({ length: this.size }).fill(false);
      for (let i = 0; i < this.size; i++) {
        this.modules.push(row.slice());
        this.types.push(row.map(() => 0));
      }
      this.drawFunctionPatterns();
      const allCodewords = this.addEccAndInterleave(dataCodewords);
      this.drawCodewords(allCodewords);
      if (msk === -1) {
        let minPenalty = 1e9;
        for (let i = 0; i < 8; i++) {
          this.applyMask(i);
          this.drawFormatBits(i);
          const penalty = this.getPenaltyScore();
          if (penalty < minPenalty) {
            msk = i;
            minPenalty = penalty;
          }
          this.applyMask(i);
        }
      }
      this.mask = msk;
      this.applyMask(msk);
      this.drawFormatBits(msk);
    }
    /* -- Fields -- */
    // The width and height of this QR Code, measured in modules, between
    // 21 and 177 (inclusive). This is equal to version * 4 + 17.
    size;
    // The index of the mask pattern used in this QR Code, which is between 0 and 7 (inclusive).
    // Even if a QR Code is created with automatic masking requested (mask = -1),
    // the resulting object still has a mask value between 0 and 7.
    mask;
    // The modules of this QR Code (false = light, true = dark).
    // Immutable after constructor finishes. Accessed through getModule().
    modules = [];
    types = [];
    /* -- Accessor methods -- */
    // Returns the color of the module (pixel) at the given coordinates, which is false
    // for light or true for dark. The top left corner has the coordinates (x=0, y=0).
    // If the given coordinates are out of bounds, then false (light) is returned.
    getModule(x, y) {
      return x >= 0 && x < this.size && y >= 0 && y < this.size && this.modules[y][x];
    }
    /* -- Private helper methods for constructor: Drawing function modules -- */
    // Reads this object's version field, and draws and marks all function modules.
    drawFunctionPatterns() {
      for (let i = 0; i < this.size; i++) {
        this.setFunctionModule(6, i, i % 2 === 0, QrCodeDataType.Timing);
        this.setFunctionModule(i, 6, i % 2 === 0, QrCodeDataType.Timing);
      }
      this.drawFinderPattern(3, 3);
      this.drawFinderPattern(this.size - 4, 3);
      this.drawFinderPattern(3, this.size - 4);
      const alignPatPos = this.getAlignmentPatternPositions();
      const numAlign = alignPatPos.length;
      for (let i = 0; i < numAlign; i++) {
        for (let j = 0; j < numAlign; j++) {
          if (!(i === 0 && j === 0 || i === 0 && j === numAlign - 1 || i === numAlign - 1 && j === 0))
            this.drawAlignmentPattern(alignPatPos[i], alignPatPos[j]);
        }
      }
      this.drawFormatBits(0);
      this.drawVersion();
    }
    // Draws two copies of the format bits (with its own error correction code)
    // based on the given mask and this object's error correction level field.
    drawFormatBits(mask) {
      const data = this.ecc[1] << 3 | mask;
      let rem = data;
      for (let i = 0; i < 10; i++)
        rem = rem << 1 ^ (rem >>> 9) * 1335;
      const bits = (data << 10 | rem) ^ 21522;
      for (let i = 0; i <= 5; i++)
        this.setFunctionModule(8, i, getBit(bits, i));
      this.setFunctionModule(8, 7, getBit(bits, 6));
      this.setFunctionModule(8, 8, getBit(bits, 7));
      this.setFunctionModule(7, 8, getBit(bits, 8));
      for (let i = 9; i < 15; i++)
        this.setFunctionModule(14 - i, 8, getBit(bits, i));
      for (let i = 0; i < 8; i++)
        this.setFunctionModule(this.size - 1 - i, 8, getBit(bits, i));
      for (let i = 8; i < 15; i++)
        this.setFunctionModule(8, this.size - 15 + i, getBit(bits, i));
      this.setFunctionModule(8, this.size - 8, true);
    }
    // Draws two copies of the version bits (with its own error correction code),
    // based on this object's version field, iff 7 <= version <= 40.
    drawVersion() {
      if (this.version < 7)
        return;
      let rem = this.version;
      for (let i = 0; i < 12; i++)
        rem = rem << 1 ^ (rem >>> 11) * 7973;
      const bits = this.version << 12 | rem;
      for (let i = 0; i < 18; i++) {
        const color = getBit(bits, i);
        const a = this.size - 11 + i % 3;
        const b = Math.floor(i / 3);
        this.setFunctionModule(a, b, color);
        this.setFunctionModule(b, a, color);
      }
    }
    // Draws a 9*9 finder pattern including the border separator,
    // with the center module at (x, y). Modules can be out of bounds.
    drawFinderPattern(x, y) {
      for (let dy = -4; dy <= 4; dy++) {
        for (let dx = -4; dx <= 4; dx++) {
          const dist = Math.max(Math.abs(dx), Math.abs(dy));
          const xx = x + dx;
          const yy = y + dy;
          if (xx >= 0 && xx < this.size && yy >= 0 && yy < this.size)
            this.setFunctionModule(xx, yy, dist !== 2 && dist !== 4, QrCodeDataType.Position);
        }
      }
    }
    // Draws a 5*5 alignment pattern, with the center module
    // at (x, y). All modules must be in bounds.
    drawAlignmentPattern(x, y) {
      for (let dy = -2; dy <= 2; dy++) {
        for (let dx = -2; dx <= 2; dx++) {
          this.setFunctionModule(
            x + dx,
            y + dy,
            Math.max(Math.abs(dx), Math.abs(dy)) !== 1,
            QrCodeDataType.Alignment
          );
        }
      }
    }
    // Sets the color of a module and marks it as a function module.
    // Only used by the constructor. Coordinates must be in bounds.
    setFunctionModule(x, y, isDark, type = QrCodeDataType.Function) {
      this.modules[y][x] = isDark;
      this.types[y][x] = type;
    }
    /* -- Private helper methods for constructor: Codewords and masking -- */
    // Returns a new byte string representing the given data with the appropriate error correction
    // codewords appended to it, based on this object's version and error correction level.
    addEccAndInterleave(data) {
      const ver = this.version;
      const ecl = this.ecc;
      if (data.length !== getNumDataCodewords(ver, ecl))
        throw new RangeError("Invalid argument");
      const numBlocks = NUM_ERROR_CORRECTION_BLOCKS[ecl[0]][ver];
      const blockEccLen = ECC_CODEWORDS_PER_BLOCK[ecl[0]][ver];
      const rawCodewords = Math.floor(getNumRawDataModules(ver) / 8);
      const numShortBlocks = numBlocks - rawCodewords % numBlocks;
      const shortBlockLen = Math.floor(rawCodewords / numBlocks);
      const blocks = [];
      const rsDiv = reedSolomonComputeDivisor(blockEccLen);
      for (let i = 0, k = 0; i < numBlocks; i++) {
        const dat = data.slice(k, k + shortBlockLen - blockEccLen + (i < numShortBlocks ? 0 : 1));
        k += dat.length;
        const ecc = reedSolomonComputeRemainder(dat, rsDiv);
        if (i < numShortBlocks)
          dat.push(0);
        blocks.push(dat.concat(ecc));
      }
      const result = [];
      for (let i = 0; i < blocks[0].length; i++) {
        blocks.forEach((block, j) => {
          if (i !== shortBlockLen - blockEccLen || j >= numShortBlocks)
            result.push(block[i]);
        });
      }
      return result;
    }
    // Draws the given sequence of 8-bit codewords (data and error correction) onto the entire
    // data area of this QR Code. Function modules need to be marked off before this is called.
    drawCodewords(data) {
      if (data.length !== Math.floor(getNumRawDataModules(this.version) / 8))
        throw new RangeError("Invalid argument");
      let i = 0;
      for (let right = this.size - 1; right >= 1; right -= 2) {
        if (right === 6)
          right = 5;
        for (let vert = 0; vert < this.size; vert++) {
          for (let j = 0; j < 2; j++) {
            const x = right - j;
            const upward = (right + 1 & 2) === 0;
            const y = upward ? this.size - 1 - vert : vert;
            if (!this.types[y][x] && i < data.length * 8) {
              this.modules[y][x] = getBit(data[i >>> 3], 7 - (i & 7));
              i++;
            }
          }
        }
      }
    }
    // XORs the codeword modules in this QR Code with the given mask pattern.
    // The function modules must be marked and the codeword bits must be drawn
    // before masking. Due to the arithmetic of XOR, calling applyMask() with
    // the same mask value a second time will undo the mask. A final well-formed
    // QR Code needs exactly one (not zero, two, etc.) mask applied.
    applyMask(mask) {
      if (mask < 0 || mask > 7)
        throw new RangeError("Mask value out of range");
      for (let y = 0; y < this.size; y++) {
        for (let x = 0; x < this.size; x++) {
          let invert;
          switch (mask) {
            case 0:
              invert = (x + y) % 2 === 0;
              break;
            case 1:
              invert = y % 2 === 0;
              break;
            case 2:
              invert = x % 3 === 0;
              break;
            case 3:
              invert = (x + y) % 3 === 0;
              break;
            case 4:
              invert = (Math.floor(x / 3) + Math.floor(y / 2)) % 2 === 0;
              break;
            case 5:
              invert = x * y % 2 + x * y % 3 === 0;
              break;
            case 6:
              invert = (x * y % 2 + x * y % 3) % 2 === 0;
              break;
            case 7:
              invert = ((x + y) % 2 + x * y % 3) % 2 === 0;
              break;
            default:
              throw new Error("Unreachable");
          }
          if (!this.types[y][x] && invert)
            this.modules[y][x] = !this.modules[y][x];
        }
      }
    }
    // Calculates and returns the penalty score based on state of this QR Code's current modules.
    // This is used by the automatic mask choice algorithm to find the mask pattern that yields the lowest score.
    getPenaltyScore() {
      let result = 0;
      for (let y = 0; y < this.size; y++) {
        let runColor = false;
        let runX = 0;
        const runHistory = [0, 0, 0, 0, 0, 0, 0];
        for (let x = 0; x < this.size; x++) {
          if (this.modules[y][x] === runColor) {
            runX++;
            if (runX === 5)
              result += PENALTY_N1;
            else if (runX > 5)
              result++;
          } else {
            this.finderPenaltyAddHistory(runX, runHistory);
            if (!runColor)
              result += this.finderPenaltyCountPatterns(runHistory) * PENALTY_N3;
            runColor = this.modules[y][x];
            runX = 1;
          }
        }
        result += this.finderPenaltyTerminateAndCount(runColor, runX, runHistory) * PENALTY_N3;
      }
      for (let x = 0; x < this.size; x++) {
        let runColor = false;
        let runY = 0;
        const runHistory = [0, 0, 0, 0, 0, 0, 0];
        for (let y = 0; y < this.size; y++) {
          if (this.modules[y][x] === runColor) {
            runY++;
            if (runY === 5)
              result += PENALTY_N1;
            else if (runY > 5)
              result++;
          } else {
            this.finderPenaltyAddHistory(runY, runHistory);
            if (!runColor)
              result += this.finderPenaltyCountPatterns(runHistory) * PENALTY_N3;
            runColor = this.modules[y][x];
            runY = 1;
          }
        }
        result += this.finderPenaltyTerminateAndCount(runColor, runY, runHistory) * PENALTY_N3;
      }
      for (let y = 0; y < this.size - 1; y++) {
        for (let x = 0; x < this.size - 1; x++) {
          const color = this.modules[y][x];
          if (color === this.modules[y][x + 1] && color === this.modules[y + 1][x] && color === this.modules[y + 1][x + 1]) {
            result += PENALTY_N2;
          }
        }
      }
      let dark = 0;
      for (const row of this.modules)
        dark = row.reduce((sum, color) => sum + (color ? 1 : 0), dark);
      const total = this.size * this.size;
      const k = Math.ceil(Math.abs(dark * 20 - total * 10) / total) - 1;
      result += k * PENALTY_N4;
      return result;
    }
    /* -- Private helper functions -- */
    // Returns an ascending list of positions of alignment patterns for this version number.
    // Each position is in the range [0,177), and are used on both the x and y axes.
    // This could be implemented as lookup table of 40 variable-length lists of integers.
    getAlignmentPatternPositions() {
      if (this.version === 1) {
        return [];
      } else {
        const numAlign = Math.floor(this.version / 7) + 2;
        const step = this.version === 32 ? 26 : Math.ceil((this.version * 4 + 4) / (numAlign * 2 - 2)) * 2;
        const result = [6];
        for (let pos = this.size - 7; result.length < numAlign; pos -= step)
          result.splice(1, 0, pos);
        return result;
      }
    }
    // Can only be called immediately after a light run is added, and
    // returns either 0, 1, or 2. A helper function for getPenaltyScore().
    finderPenaltyCountPatterns(runHistory) {
      const n = runHistory[1];
      const core = n > 0 && runHistory[2] === n && runHistory[3] === n * 3 && runHistory[4] === n && runHistory[5] === n;
      return (core && runHistory[0] >= n * 4 && runHistory[6] >= n ? 1 : 0) + (core && runHistory[6] >= n * 4 && runHistory[0] >= n ? 1 : 0);
    }
    // Must be called at the end of a line (row or column) of modules. A helper function for getPenaltyScore().
    finderPenaltyTerminateAndCount(currentRunColor, currentRunLength, runHistory) {
      if (currentRunColor) {
        this.finderPenaltyAddHistory(currentRunLength, runHistory);
        currentRunLength = 0;
      }
      currentRunLength += this.size;
      this.finderPenaltyAddHistory(currentRunLength, runHistory);
      return this.finderPenaltyCountPatterns(runHistory);
    }
    // Pushes the given value to the front and drops the last value. A helper function for getPenaltyScore().
    finderPenaltyAddHistory(currentRunLength, runHistory) {
      if (runHistory[0] === 0)
        currentRunLength += this.size;
      runHistory.pop();
      runHistory.unshift(currentRunLength);
    }
  };
  function appendBits(val, len, bb) {
    if (len < 0 || len > 31 || val >>> len !== 0)
      throw new RangeError("Value out of range");
    for (let i = len - 1; i >= 0; i--)
      bb.push(val >>> i & 1);
  }
  function getBit(x, i) {
    return (x >>> i & 1) !== 0;
  }
  var QrSegment = class {
    // Creates a new QR Code segment with the given attributes and data.
    // The character count (numChars) must agree with the mode and the bit buffer length,
    // but the constraint isn't checked. The given bit buffer is cloned and stored.
    constructor(mode, numChars, bitData) {
      this.mode = mode;
      this.numChars = numChars;
      this.bitData = bitData;
      if (numChars < 0)
        throw new RangeError("Invalid argument");
      this.bitData = bitData.slice();
    }
    /* -- Methods -- */
    // Returns a new copy of the data bits of this segment.
    getData() {
      return this.bitData.slice();
    }
  };
  var MODE_NUMERIC = [1, 10, 12, 14];
  var MODE_ALPHANUMERIC = [2, 9, 11, 13];
  var MODE_BYTE = [4, 8, 16, 16];
  function numCharCountBits(mode, ver) {
    return mode[Math.floor((ver + 7) / 17) + 1];
  }
  function makeBytes(data) {
    const bb = [];
    for (const b of data)
      appendBits(b, 8, bb);
    return new QrSegment(MODE_BYTE, data.length, bb);
  }
  function makeNumeric(digits) {
    if (!isNumeric(digits))
      throw new RangeError("String contains non-numeric characters");
    const bb = [];
    for (let i = 0; i < digits.length; ) {
      const n = Math.min(digits.length - i, 3);
      appendBits(Number.parseInt(digits.substring(i, i + n), 10), n * 3 + 1, bb);
      i += n;
    }
    return new QrSegment(MODE_NUMERIC, digits.length, bb);
  }
  function makeAlphanumeric(text) {
    if (!isAlphanumeric(text))
      throw new RangeError("String contains unencodable characters in alphanumeric mode");
    const bb = [];
    let i;
    for (i = 0; i + 2 <= text.length; i += 2) {
      let temp = ALPHANUMERIC_CHARSET.indexOf(text.charAt(i)) * 45;
      temp += ALPHANUMERIC_CHARSET.indexOf(text.charAt(i + 1));
      appendBits(temp, 11, bb);
    }
    if (i < text.length)
      appendBits(ALPHANUMERIC_CHARSET.indexOf(text.charAt(i)), 6, bb);
    return new QrSegment(MODE_ALPHANUMERIC, text.length, bb);
  }
  function makeSegments(text) {
    if (text === "")
      return [];
    else if (isNumeric(text))
      return [makeNumeric(text)];
    else if (isAlphanumeric(text))
      return [makeAlphanumeric(text)];
    else
      return [makeBytes(toUtf8ByteArray(text))];
  }
  function isNumeric(text) {
    return NUMERIC_REGEX.test(text);
  }
  function isAlphanumeric(text) {
    return ALPHANUMERIC_REGEX.test(text);
  }
  function getTotalBits(segs, version) {
    let result = 0;
    for (const seg of segs) {
      const ccbits = numCharCountBits(seg.mode, version);
      if (seg.numChars >= 1 << ccbits)
        return Number.POSITIVE_INFINITY;
      result += 4 + ccbits + seg.bitData.length;
    }
    return result;
  }
  function toUtf8ByteArray(str) {
    str = encodeURI(str);
    const result = [];
    for (let i = 0; i < str.length; i++) {
      if (str.charAt(i) !== "%") {
        result.push(str.charCodeAt(i));
      } else {
        result.push(Number.parseInt(str.substring(i + 1, i + 3), 16));
        i += 2;
      }
    }
    return result;
  }
  function getNumRawDataModules(ver) {
    if (ver < MIN_VERSION || ver > MAX_VERSION)
      throw new RangeError("Version number out of range");
    let result = (16 * ver + 128) * ver + 64;
    if (ver >= 2) {
      const numAlign = Math.floor(ver / 7) + 2;
      result -= (25 * numAlign - 10) * numAlign - 55;
      if (ver >= 7)
        result -= 36;
    }
    return result;
  }
  function getNumDataCodewords(ver, ecl) {
    return Math.floor(getNumRawDataModules(ver) / 8) - ECC_CODEWORDS_PER_BLOCK[ecl[0]][ver] * NUM_ERROR_CORRECTION_BLOCKS[ecl[0]][ver];
  }
  function reedSolomonComputeDivisor(degree) {
    if (degree < 1 || degree > 255)
      throw new RangeError("Degree out of range");
    const result = [];
    for (let i = 0; i < degree - 1; i++)
      result.push(0);
    result.push(1);
    let root = 1;
    for (let i = 0; i < degree; i++) {
      for (let j = 0; j < result.length; j++) {
        result[j] = reedSolomonMultiply(result[j], root);
        if (j + 1 < result.length)
          result[j] ^= result[j + 1];
      }
      root = reedSolomonMultiply(root, 2);
    }
    return result;
  }
  function reedSolomonComputeRemainder(data, divisor) {
    const result = divisor.map((_) => 0);
    for (const b of data) {
      const factor = b ^ result.shift();
      result.push(0);
      divisor.forEach((coef, i) => result[i] ^= reedSolomonMultiply(coef, factor));
    }
    return result;
  }
  function reedSolomonMultiply(x, y) {
    if (x >>> 8 !== 0 || y >>> 8 !== 0)
      throw new RangeError("Byte out of range");
    let z = 0;
    for (let i = 7; i >= 0; i--) {
      z = z << 1 ^ (z >>> 7) * 285;
      z ^= (y >>> i & 1) * x;
    }
    return z;
  }
  function encodeSegments(segs, ecl, minVersion = 1, maxVersion = 40, mask = -1, boostEcl = true) {
    if (!(MIN_VERSION <= minVersion && minVersion <= maxVersion && maxVersion <= MAX_VERSION) || mask < -1 || mask > 7) {
      throw new RangeError("Invalid value");
    }
    let version;
    let dataUsedBits;
    for (version = minVersion; ; version++) {
      const dataCapacityBits2 = getNumDataCodewords(version, ecl) * 8;
      const usedBits = getTotalBits(segs, version);
      if (usedBits <= dataCapacityBits2) {
        dataUsedBits = usedBits;
        break;
      }
      if (version >= maxVersion)
        throw new RangeError("Data too long");
    }
    for (const newEcl of [MEDIUM, QUARTILE, HIGH]) {
      if (boostEcl && dataUsedBits <= getNumDataCodewords(version, newEcl) * 8)
        ecl = newEcl;
    }
    const bb = [];
    for (const seg of segs) {
      appendBits(seg.mode[0], 4, bb);
      appendBits(seg.numChars, numCharCountBits(seg.mode, version), bb);
      for (const b of seg.getData())
        bb.push(b);
    }
    const dataCapacityBits = getNumDataCodewords(version, ecl) * 8;
    appendBits(0, Math.min(4, dataCapacityBits - bb.length), bb);
    appendBits(0, (8 - bb.length % 8) % 8, bb);
    for (let padByte = 236; bb.length < dataCapacityBits; padByte ^= 236 ^ 17)
      appendBits(padByte, 8, bb);
    const dataCodewords = Array.from({ length: Math.ceil(bb.length / 8) }, () => 0);
    bb.forEach((b, i) => dataCodewords[i >>> 3] |= b << 7 - (i & 7));
    return new QrCode(version, ecl, dataCodewords, mask);
  }
  function encode(data, options) {
    const {
      ecc = "L",
      boostEcc = false,
      minVersion = 1,
      maxVersion = 40,
      maskPattern = -1,
      border = 1
    } = options || {};
    const segment = typeof data === "string" ? makeSegments(data) : Array.isArray(data) ? [makeBytes(data)] : void 0;
    if (!segment)
      throw new Error(`uqr only supports encoding string and binary data, but got: ${typeof data}`);
    const qr = encodeSegments(
      segment,
      EccMap[ecc],
      minVersion,
      maxVersion,
      maskPattern,
      boostEcc
    );
    const result = addBorder({
      version: qr.version,
      maskPattern: qr.mask,
      size: qr.size,
      data: qr.modules,
      types: qr.types
    }, border);
    if (options?.invert)
      result.data = result.data.map((row) => row.map((mod) => !mod));
    options?.onEncoded?.(result);
    return result;
  }
  function addBorder(input, border = 1) {
    if (!border)
      return input;
    const { size } = input;
    const newSize = size + border * 2;
    input.size = newSize;
    input.data.forEach((row) => {
      for (let i = 0; i < border; i++) {
        row.unshift(false);
        row.push(false);
      }
    });
    for (let i = 0; i < border; i++) {
      input.data.unshift(Array.from({ length: newSize }, (_) => false));
      input.data.push(Array.from({ length: newSize }, (_) => false));
    }
    const b = QrCodeDataType.Border;
    input.types.forEach((row) => {
      for (let i = 0; i < border; i++) {
        row.unshift(b);
        row.push(b);
      }
    });
    for (let i = 0; i < border; i++) {
      input.types.unshift(Array.from({ length: newSize }, (_) => b));
      input.types.push(Array.from({ length: newSize }, (_) => b));
    }
    return input;
  }

  // src/pairing-qr.ts
  function drawPairing(canvas, url) {
    const { size, data } = encode(url, { ecc: "M", border: 4 });
    canvas.width = canvas.height = size * 8;
    const ctx = canvas.getContext("2d");
    if (!ctx) throw Error("Use the pairing link.");
    ctx.fillStyle = "#fff";
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.fillStyle = "#091a29";
    data.forEach((row, y) => row.forEach((black, x) => {
      if (black) ctx.fillRect(x * 8, y * 8, 8, 8);
    }));
  }

  // src/plus-scan.ts
  var prefix = "#plus-scan=";
  var valid = (id) => /^[A-Za-z0-9_-]{24}$/.test(id);
  function takeScan() {
    if (!location.hash.startsWith(prefix)) return;
    const id = location.hash.slice(prefix.length);
    history.replaceState(null, "", location.pathname);
    return valid(id) ? id : "";
  }
  function createPlusScan(origin2, typed, refresh) {
    const get = (id) => document.getElementById("scan-" + id);
    const dialog = document.getElementById("scan");
    const canvas = get("qr"), title = get("title"), text = get("text"), note = get("note"), digits = get("digits");
    const action = get("action"), fallback = get("typed"), status = get("state");
    let session;
    function clear(s) {
      clearTimeout(s.timer);
      clearTimeout(s.expiry);
      canvas.width = canvas.height = 0;
      canvas.hidden = true;
      digits.textContent = "";
      digits.removeAttribute("aria-label");
      digits.hidden = true;
    }
    function end(withdraw = true) {
      const s = session;
      if (!s) return;
      session = void 0;
      clear(s);
      action.onclick = null;
      dialog.close();
      if (withdraw && !s.finished && s.id && s.pass) {
        void plusCall(origin2, { action: "stop-scan", pass: s.pass, scanId: s.id }).then((reply) => {
          if (reply.state === "linked" && !session) refresh();
        }).catch(() => {
        });
      }
    }
    function show(heading, copy, detail = "", label = "", click) {
      title.textContent = heading;
      text.textContent = copy;
      note.textContent = detail;
      note.hidden = !detail;
      status.textContent = "";
      action.hidden = !click;
      action.textContent = label;
      action.disabled = false;
      action.onclick = click ?? null;
      fallback.hidden = !session?.owner;
      if (!dialog.open) dialog.showModal();
      dialog.scrollTop = 0;
      title.focus({ preventScroll: true });
    }
    function unavailable(s, message) {
      if (session !== s) return;
      clear(s);
      s.finished = true;
      show(
        "Couldn\u2019t link this device",
        message,
        "",
        s.owner ? "Show a new QR code" : "Close",
        s.owner ? start : () => end()
      );
    }
    function expire(s) {
      if (session !== s || s.finished) return;
      if (s.busy) return;
      if (!s.owner && s.digits) refresh();
      unavailable(s, "This QR code has expired. Check My Plus or show a new code on your first device.");
    }
    function deadline(s, until) {
      if (!Number.isSafeInteger(until) || until <= Date.now()) {
        unavailable(s, "This code has expired. Check your device clock and try a new code.");
        return false;
      }
      s.until = until;
      clearTimeout(s.expiry);
      s.expiry = window.setTimeout(() => expire(s), Math.min(3e5, until - Date.now()));
      return true;
    }
    function schedule(s, delay = Date.now() - s.started > 6e4 ? 5e3 : 2e3) {
      clearTimeout(s.timer);
      if (!document.hidden && session === s && !s.finished) {
        s.timer = window.setTimeout(() => void send(s, "scan-status"), delay);
      }
    }
    function update(s, r) {
      if (r.state === "linked") {
        clear(s);
        s.finished = true;
        show(s.owner ? "Phone linked" : "You\u2019re linked", "Your devices now share one Plus membership and the same end date.", "", "Done", () => end(false));
        fallback.hidden = true;
        refresh();
        return;
      }
      if (!deadline(s, r.until)) return;
      if (r.state === "match" && r.digits && /^\d{4}$/.test(r.digits)) {
        if (s.digits !== r.digits) {
          s.digits = r.digits;
          canvas.hidden = true;
          canvas.width = canvas.height = 0;
          if (s.owner) {
            show(
              "Check the number",
              "Only approve if your phone shows this number.",
              "If it\u2019s different or you didn\u2019t scan the code, close this window.",
              "Approve phone",
              () => void send(s, "approve-scan")
            );
          } else {
            show(
              "Check your first device",
              "If it shows the same number, choose Approve phone there.",
              "Leave this page open. We\u2019ll let you know when you\u2019re linked."
            );
          }
          digits.textContent = r.digits;
          digits.setAttribute("aria-label", r.digits.split("").join(" "));
          digits.hidden = false;
        }
        if (s.owner) return;
      } else if (r.state !== "waiting" || !s.owner) {
        unavailable(s, "Show a new QR code and try again.");
        return;
      }
      schedule(s);
    }
    async function send(s, method) {
      if (session !== s || s.busy || s.finished) return;
      if (s.until && s.until <= Date.now()) {
        expire(s);
        return;
      }
      s.busy = true;
      action.disabled = true;
      status.textContent = "";
      try {
        const request2 = () => {
          if (method === "scan") s.pass = deviceKey();
          if (!s.pass || readPass() !== s.pass) throw Error("Reopen Same End in the browser where you started.");
          return plusCall(origin2, { action: method, pass: s.pass, scanId: s.id, ...method === "approve-scan" ? { digits: s.digits } : {} });
        };
        const response = method === "scan" && navigator.locks ? await navigator.locks.request("same-end.plus.enrol", request2) : await request2();
        if (session === s && !s.finished) update(s, response);
      } catch (error) {
        if (session !== s || s.finished) return;
        const message = error.message;
        const retry = error instanceof PlusRequestError && error.retryable;
        if (method === "scan-status" && retry) {
          status.textContent = "Reconnecting\u2026";
          schedule(s, 4e3);
        } else if (method === "approve-scan" && retry) {
          status.textContent = "Checking whether the phone was linked\u2026";
          schedule(s, 1e3);
        } else if (method === "scan" && retry) {
          status.textContent = "Check your connection and tap Link this phone again.";
        } else unavailable(s, message);
      } finally {
        s.busy = false;
        if (session === s) action.disabled = false;
        if (s.until && s.until <= Date.now()) expire(s);
      }
    }
    async function start() {
      end();
      const s = { owner: true, id: "", pass: readPass(), started: Date.now() };
      session = s;
      show("Link a phone", "Getting your QR code\u2026");
      fallback.hidden = true;
      try {
        if (!s.pass) throw Error("Open My Plus in the browser you used to join.");
        const plan = await plusCall(origin2, { action: "pair", pass: s.pass, qr: true });
        if (session !== s) return;
        if (plan.state !== "plus" || !plan.scanId || !valid(plan.scanId) || !plan.pairUntil) throw Error("Try a device code instead.");
        s.id = plan.scanId;
        if (!deadline(s, plan.pairUntil)) return;
        try {
          drawPairing(canvas, location.origin + "/plans/" + prefix + s.id);
        } catch {
          throw Error("This browser couldn\u2019t display the QR code. You can still type a device code.");
        }
        canvas.hidden = false;
        show(
          "Scan to link your phone",
          "Use your phone\u2019s camera to scan the QR code. Open the link and tap Link this phone.",
          "Valid for up to five minutes. You\u2019ll approve the phone here."
        );
        schedule(s);
      } catch (error) {
        unavailable(s, error.message);
      }
    }
    function receive(id, active) {
      end();
      const s = { id, owner: false, started: Date.now() };
      session = s;
      if (active) {
        s.finished = true;
        show("Plus is already active", "This browser already has Plus. You don\u2019t need to link it again.", "", "View My Plus", () => end(false));
      } else if (!valid(id)) {
        unavailable(s, "Scan the complete QR code on your first device.");
      } else {
        show(
          "Link this phone?",
          "Continue only if you just scanned a QR code on your own device.",
          "You\u2019ll share your existing Plus membership. No promo code or payment needed.",
          "Link this phone",
          () => void send(s, "scan")
        );
      }
    }
    get("close").onclick = () => end();
    dialog.addEventListener("cancel", (event) => {
      event.preventDefault();
      end();
    });
    fallback.onclick = () => {
      end();
      typed();
    };
    document.addEventListener("visibilitychange", () => {
      const s = session;
      if (!s || s.finished || !s.until) return;
      if (document.hidden) {
        clearTimeout(s.timer);
        return;
      }
      if (s.until <= Date.now()) {
        expire(s);
        return;
      }
      if (!s.busy) schedule(s, 0);
    });
    window.addEventListener("pagehide", () => end());
    return { start, receive };
  }

  // src/plans.ts
  var incomingScan = takeScan();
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
  var scan = createPlusScan(origin, () => {
    el("share-device").open = true;
    void run("pair");
  }, () => check());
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
    el("show-qr").hidden = plan.state !== "plus" || el("share-device").hidden;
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
    for (const b of document.querySelectorAll("header button,main button")) b.disabled = on;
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
    if (incomingScan !== void 0) {
      if (!el("retry").hidden) return;
      const id = incomingScan;
      incomingScan = void 0;
      if (managed || !el("chooser").hidden) scan.receive(id, managed);
      return;
    }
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
  button("show-qr").onclick = () => {
    if (!working && managed) {
      clearPair();
      void scan.start();
    }
  };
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
  window.addEventListener("hashchange", () => {
    const id = takeScan();
    if (id === void 0) return;
    incomingScan = id;
    if (!checking && !working) check();
  });
  window.addEventListener("storage", (e) => {
    if (e.key === "same-end.plus.until.v1" && el("redeem").hidden && !working) check();
  });
  check();
  checkout.load();
})();
