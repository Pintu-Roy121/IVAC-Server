import type { Request, Response } from "express";
import { readFile } from "node:fs/promises";
import { basename, resolve } from "node:path";
import {
  Builder,
  By,
  Key,
  logging,
  until,
  type WebDriver,
  type WebElement,
} from "selenium-webdriver";
import { Options as ChromeOptions } from "selenium-webdriver/chrome.js";

/* ============================================================================
 * SECTION 1 — CONFIG
 * ----------------------------------------------------------------------------
 * HYBRID MODE:
 *   - Chrome (visible) is kept for every HUMAN gate: Turnstile, OTP, payment.
 *     The Turnstile checkbox lives in a closed shadow root + cross-origin
 *     iframe: it cannot be scripted, by design. YOU click it with the mouse.
 *   - After login, work is done as direct API calls FROM INSIDE the page
 *     (executeAsyncScript + fetch) so cookies / TLS / origin stay authentic.
 *   - Nothing here solves, forges, or bypasses Turnstile.
 *
 * ANTI-RECHALLENGE (legitimate persistence, not evasion):
 *   - Persistent Chrome profile (IVAC_PROFILE_DIR) keeps history + cookies.
 *   - signOutOrReset() keeps cf_clearance / __cf* cookies you earned with a
 *     real manual solve, so queue jobs don't each trigger a fresh challenge.
 *
 * IMPORTANT: ENDPOINTS below are intentionally EMPTY (no public API docs).
 * Run ScrapService.discoverEndpoints() while performing login / upload /
 * booking manually once, then fill them in (or set the IVAC_EP_* env vars).
 * ==========================================================================*/

const TARGET_URL = "https://appointment.ivacbd.com/";
const SIGNIN_URL = "https://appointment.ivacbd.com/signin";

const PHONE_CSS = 'input[name="phone"]';
const PASS_CSS = 'input[name="password"]';

const HEADLESS = process.env.HEADLESS === "true"; // must be false for manual gates
const TS_TIMEOUT = Number(process.env.TURNSTILE_TIMEOUT || 180_000);
const SELECT_ALL = process.platform === "darwin" ? Key.COMMAND : Key.CONTROL;

/* Dedicated, persistent profile. Do NOT point this at your everyday Chrome's
 * profile directory — Chrome locks a profile to one running instance. */
const PROFILE_DIR = process.env.IVAC_PROFILE_DIR || resolve(".chrome-profile");

/* --- pacing: keep in-page API calls at ~human pace --- */
const API_GAP_MS = Number(process.env.IVAC_API_GAP_MS || 2_000);
const API_JITTER_MS = Number(process.env.IVAC_API_JITTER_MS || 800);

/* --- auth header used by the SPA (verify in DevTools → Network → request headers) --- */
const AUTH_HEADER = process.env.IVAC_AUTH_HEADER || "Authorization";
const AUTH_SCHEME = process.env.IVAC_AUTH_SCHEME ?? "Bearer"; // "" = raw token

/* --- FILL THESE AFTER RUNNING discoverEndpoints() --- */
const ENDPOINTS = {
  upload: process.env.IVAC_EP_UPLOAD || "", // e.g. "/api/...." observed in discovery
  uploadMethod: process.env.IVAC_EP_UPLOAD_METHOD || "POST",
  uploadFieldName: process.env.IVAC_UPLOAD_FIELD || "file", // multipart field name
  uploadWebFileField: process.env.IVAC_UPLOAD_WEBFILE_FIELD || "webFileNumber",
  slots: process.env.IVAC_EP_SLOTS || "",
  slotsMethod: process.env.IVAC_EP_SLOTS_METHOD || "POST",
  book: process.env.IVAC_EP_BOOK || "",
  bookMethod: process.env.IVAC_EP_BOOK_METHOD || "POST",
};

/* --- text markers: adjust to the real site wording after one manual run --- */
const DASHBOARD_MARKERS = [
  "book your appointment",
  "upload webfile",
  "sign out",
  "logout",
  "dashboard",
];
const UPLOAD_DONE_MARKERS = [
  "uploaded successfully",
  "upload successful",
  "file uploaded",
  "webfile uploaded",
];
const PAYMENT_DONE_MARKERS = [
  "payment successful",
  "payment complete",
  "appointment confirmed",
  "booking confirmed",
  "appointment details",
];

const t0 = () => Date.now();
const lap = (l: string, s: number) =>
  console.log(`[timing] ${l}: ${Date.now() - s}ms`);
const mask = (s: string) =>
  s.length <= 2 ? "**" : s[0] + "*".repeat(s.length - 2) + s[s.length - 1];
const showSecret = (s: string) => mask(s);

const normalizeUrl = (u: string): string => {
  try {
    const x = new URL(u);
    return (x.origin + x.pathname).replace(/\/+$/, "");
  } catch {
    return u.replace(/[?#].*$/, "").replace(/\/+$/, "");
  }
};

const requireEndpoint = (name: keyof typeof ENDPOINTS): string => {
  const v = ENDPOINTS[name];
  if (typeof v !== "string" || !v)
    throw new Error(
      `ENDPOINTS.${name} is not configured. Run ScrapService.discoverEndpoints() ` +
        `while performing this step manually in the Chrome window, then set the ` +
        `observed path in ENDPOINTS (or the matching IVAC_EP_* env var).`,
    );
  return v;
};

const assertAllowedPath = (p: string): void => {
  if (p.startsWith("/")) return;
  let u: URL;
  try {
    u = new URL(p);
  } catch {
    throw new Error(`Invalid API path: ${p}`);
  }
  if (u.hostname === "ivacbd.com" || u.hostname.endsWith(".ivacbd.com")) return;
  throw new Error(`Refusing non-IVAC URL: ${p}`);
};

/* ============================================================================
 * SECTION 2 — DRIVER (persistent profile + performance logging for discovery)
 * ==========================================================================*/

const buildDriver = async (): Promise<WebDriver> => {
  const o = new ChromeOptions();
  if (HEADLESS) o.addArguments("--headless=new");
  o.addArguments(
    "--window-size=1366,900",
    "--disable-notifications",
    "--disable-dev-shm-usage",
    "--lang=en-US",
    "--no-first-run",
    "--no-default-browser-check",
    `--user-data-dir=${PROFILE_DIR}`,
  );
  const prefs = new logging.Preferences();
  prefs.setLevel(logging.Type.PERFORMANCE, logging.Level.ALL);
  o.setLoggingPrefs(prefs);

  const d = await new Builder()
    .forBrowser("chrome")
    .setChromeOptions(o)
    .build();
  await d
    .manage()
    .setTimeouts({ implicit: 0, pageLoad: 60_000, script: 120_000 }); // uploads can be slow
  return d;
};

/* ============================================================================
 * SECTION 3 — IN-PAGE HELPERS (popups + exact field lookup + fill primitives)
 * ==========================================================================*/

const HELPERS = `
  const PHONE_SEL = 'input[name="phone"]';
  const PASS_SEL  = 'input[name="password"]';
  const CLOSE_WORDS = ["×","✕","✖","✗","x","close","ok","okay","got it","dismiss","no thanks","later","skip","cancel","বন্ধ"];

  const q = (s) => document.querySelector(s);

  const allEls = () => {
    const out = [];
    const walk = (r) => r.querySelectorAll("*").forEach((el) => { out.push(el); if (el.shadowRoot) walk(el.shadowRoot); });
    walk(document);
    return out;
  };

  const shown = (el) => {
    const s = getComputedStyle(el);
    return s.display !== "none" && s.visibility !== "hidden" && parseFloat(s.opacity || "1") > 0.05;
  };

  const vis = (el) => {
    const r = el.getBoundingClientRect();
    const s = getComputedStyle(el);
    return r.width > 0 && r.height > 0 && s.display !== "none" && s.visibility !== "hidden";
  };

  const isChrome = (el) => {
    const t = el.tagName.toLowerCase();
    if (t === "header" || t === "nav" || t === "footer") return true;
    return /(header|navbar|footer|toast|snackbar|tooltip|marquee|ticker)/.test(String(el.getAttribute("class") || "").toLowerCase());
  };

  const isOverlay = (el) => {
    if (el.closest(".cf-turnstile,[data-sitekey]")) return false; // NEVER touch the challenge widget
    if (!shown(el) || isChrome(el)) return false;
    const r = el.getBoundingClientRect();
    if (r.width < 200 || r.height < 120) return false;
    if (r.bottom <= 0 || r.top >= innerHeight || r.right <= 0 || r.left >= innerWidth) return false;
    if (el.matches("[role='dialog'],[aria-modal='true']")) return true;
    if (/(modal|dialog|popup|overlay|backdrop)/.test(String(el.getAttribute("class") || "").toLowerCase())) return true;
    const s = getComputedStyle(el);
    if (s.position !== "fixed" && s.position !== "absolute") return false;
    const z = parseInt(s.zIndex, 10);
    if (!isNaN(z) && z >= 10) return true;
    if (s.position === "fixed" && r.width >= innerWidth * 0.6 && r.height >= innerHeight * 0.6) return true;
    let n = el.parentElement, h = 0;
    while (n && n !== document.body && h < 4) {
      const ps = getComputedStyle(n);
      const pz = parseInt(ps.zIndex, 10);
      if (!isNaN(pz) && pz >= 10 && (ps.position === "fixed" || ps.position === "absolute")) return true;
      n = n.parentElement; h++;
    }
    return false;
  };

  const zOf = (el) => {
    let n = el, z = 0, h = 0;
    while (n && n !== document.body && h < 6) {
      const v = parseInt(getComputedStyle(n).zIndex, 10);
      if (!isNaN(v)) z = Math.max(z, v);
      n = n.parentElement; h++;
    }
    return z;
  };

  const overlays = () => {
    const hits = allEls().filter(isOverlay);
    const outer = hits.filter((el) => !hits.some((o) => o !== el && o.contains(el)));
    return outer.sort((a, b) => zOf(b) - zOf(a));
  };

  const hasForm = (el) => !!el.querySelector("input:not([type='hidden']),select,textarea");
  const noticeOverlays = () => overlays().filter((el) => !hasForm(el));
  const sig = (el) => el ? String(el.getAttribute("class") || "") + "|" + (el.innerText || "").trim().slice(0, 80) : "";

  const fireClick = (el) => {
    const t = el.closest("button,[role='button'],a") || el;
    ["pointerdown","mousedown","pointerup","mouseup","click"].forEach((ty) =>
      t.dispatchEvent(new MouseEvent(ty, { bubbles: true, cancelable: true, view: window })));
    return t;
  };

  const findClose = (root) => {
    const dlg = root.querySelector("[role='dialog']") || root;
    const d = dlg.getBoundingClientRect();
    let best = null, score = 0;
    for (const b of root.querySelectorAll("button,[role='button'],a,svg,i,span,div")) {
      if (!shown(b)) continue;
      const r = b.getBoundingClientRect();
      if (!r.width || !r.height) continue;
      const lab = ((b.getAttribute("aria-label") || "") + " " + (b.getAttribute("title") || "")).toLowerCase();
      const txt = (b.textContent || "").trim().toLowerCase();
      const cls = String(b.getAttribute("class") || "").toLowerCase();
      const small = r.width <= 90 && r.height <= 90;
      const tr = (r.top - d.top) < d.height * 0.35 && (d.right - r.right) < d.width * 0.35;
      let s = 0;
      if (lab.includes("close") || lab.includes("dismiss")) s = 100;
      else if (CLOSE_WORDS.includes(txt)) s = 95;
      else if (cls.includes("close") && small) s = 90;
      else if (small && tr && b.querySelector("svg,path,img,i")) s = 80;
      else if (small && tr && getComputedStyle(b).cursor === "pointer") s = 75;
      else if (b.tagName === "BUTTON" && tr && txt.length > 0 && txt.length <= 14) s = 60;
      if (s > score) { best = b; score = s; }
    }
    return best;
  };

  const clearBlockers = () => {
    document.documentElement.style.overflow = "";
    document.body.style.overflow = "";
    document.body.style.position = "";
    document.body.style.top = "";
    document.body.style.width = "";
    document.body.style.paddingRight = "";
    document.body.style.pointerEvents = "";
    document.body.classList.remove("modal-open", "ant-scrolling-effect", "overflow-hidden");
    document.querySelectorAll("[inert]").forEach((el) => el.removeAttribute("inert"));
    [...document.body.children].forEach((el) => { if (!isOverlay(el)) el.removeAttribute("aria-hidden"); });
  };

  const removeRoot = (root) => {
    if (root.closest(".cf-turnstile,[data-sitekey]") || root.querySelector(".cf-turnstile,[data-sitekey]")) return "";
    const text = (root.innerText || "").trim().slice(0, 4000);
    const parent = root.parentElement;
    const sibs = parent ? [...parent.children] : [];
    root.remove();
    for (const s of sibs) {
      if (!s.isConnected) continue;
      if (s.closest(".cf-turnstile,[data-sitekey]")) continue;
      const st = getComputedStyle(s);
      const r = s.getBoundingClientRect();
      if (st.position === "fixed" && r.width >= innerWidth * 0.9 && r.height >= innerHeight * 0.9 && !(s.textContent || "").trim()) s.remove();
    }
    if (parent && parent !== document.body && parent.children.length === 0) parent.remove();
    clearBlockers();
    return text;
  };

  const phoneInput = () => {
    const exact = q(PHONE_SEL);
    if (exact) return exact;
    const sels = ['input[placeholder^="01"]', 'input[type="tel"]', 'input[name*="phone" i]',
                  'input[name*="contact" i]', 'input[name*="mobile" i]', 'input[inputmode="numeric"]'];
    for (const s of sels) { const el = q(s); if (el && vis(el)) return el; }
    return [...document.querySelectorAll("input")].filter(vis)
      .filter((el) => (el.type || "text").toLowerCase() !== "password")[0] || null;
  };

  const passwordInput = () => {
    const exact = q(PASS_SEL);
    if (exact) return exact;
    const sels = ['input[type="password"]', 'input[placeholder*="password" i]', 'input[name*="password" i]'];
    for (const s of sels) { const el = q(s); if (el && vis(el)) return el; }
    return null;
  };

  const signInButton = () => {
    const list = [...document.querySelectorAll("button,[role='button'],input[type='submit']")].filter(vis);
    return list.find((b) => (b.innerText || b.value || "").toLowerCase().includes("sign in now"))
        || list.find((b) => (b.innerText || b.value || "").toLowerCase().includes("sign in")) || null;
  };

  const describeEl = (el) => el
    ? el.tagName.toLowerCase() + "[name=" + (el.getAttribute("name") || "") +
      " type=" + (el.getAttribute("type") || "(none→text)") +
      " ph=" + (el.getAttribute("placeholder") || "") + "]"
    : "(NOT FOUND)";

  const prep = (el) => { el.removeAttribute("readonly"); el.scrollIntoView({ block: "center" }); el.focus(); };

  const nativeSet = (el, v) => {
    const proto = el.tagName.toLowerCase() === "textarea" ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
    const d = Object.getOwnPropertyDescriptor(proto, "value");
    prep(el);
    if (d && d.set) d.set.call(el, v); else el.value = v;
    el.dispatchEvent(new Event("input", { bubbles: true }));
    el.dispatchEvent(new Event("change", { bubbles: true }));
    el.dispatchEvent(new FocusEvent("blur", { bubbles: true }));
  };

  const insertText = (el, v) => {
    prep(el);
    if (el.select) el.select();
    document.execCommand("selectAll", false, null);
    document.execCommand("insertText", false, v);
    el.dispatchEvent(new FocusEvent("blur", { bubbles: true }));
  };
`;

/* ============================================================================
 * SECTION 4 — POPUP CLOSING
 * ==========================================================================*/

const FAST_CLOSE_JS = `
  const done = arguments[arguments.length - 1];
  const budget = typeof arguments[0] === "number" ? arguments[0] : 3500;
  const grace  = typeof arguments[1] === "number" ? arguments[1] : 1200;
  const start = Date.now(); const notices = [];
  let closed = 0, clean = 0, saw = false, last = "";
  const finish = () => { clearBlockers(); done({ closed, notices, ms: Date.now() - start }); };
  const tick = () => {
    const list = noticeOverlays();
    if (list.length) {
      saw = true; clean = 0;
      const root = list[0], s = sig(root), text = (root.innerText || "").trim().slice(0, 4000), before = list.length;
      if (s === last) removeRoot(root);
      else { const b = findClose(root); if (b) fireClick(b); else removeRoot(root); }
      last = s;
      const after = noticeOverlays().length;
      if (after < before) closed += before - after;
      if (text && !notices.includes(text)) notices.push(text);
    } else { clean++; last = ""; }
    const e = Date.now() - start;
    if (clean >= 2 && (saw || e >= grace)) return finish();
    if (!saw && e >= grace) return finish();
    if (e >= budget) return finish();
    setTimeout(tick, 60);
  };
  tick();
`;

const PROBE_JS = `const l = noticeOverlays(); return { count: l.length, top: sig(l[0]) };`;

const SWEEP_JS = `
  const texts = []; let removed = 0;
  for (let i = 0; i < 20; i++) { const l = noticeOverlays(); if (!l.length) break; texts.push(removeRoot(l[0])); removed++; }
  clearBlockers(); return { removed, texts };
`;

const closePopupsFast = (d: WebDriver, budget = 3500, grace = 1200) =>
  d.executeAsyncScript<{ closed: number; notices: string[]; ms: number }>(
    HELPERS + FAST_CLOSE_JS,
    budget,
    grace,
  );

const probePopups = (d: WebDriver) =>
  d.executeScript<{ count: number; top: string }>(HELPERS + PROBE_JS);

const sweepPopups = (d: WebDriver) =>
  d.executeScript<{ removed: number; texts: string[] }>(HELPERS + SWEEP_JS);

/* ============================================================================
 * SECTION 5 — NAVIGATION → /signin
 * ==========================================================================*/

const passInterstitialIfAny = async (d: WebDriver): Promise<void> => {
  const t = (await d.getTitle()).toLowerCase();
  if (!t.includes("just a moment") && !t.includes("attention required")) return;
  if (HEADLESS)
    throw new Error(
      "Verification page. Run HEADLESS=false and solve manually.",
    );
  console.log("Verification page — solve manually (max 120s).");
  await d.wait(
    async () => {
      const x = (await d.getTitle()).toLowerCase();
      return !x.includes("just a moment") && !x.includes("attention required");
    },
    120_000,
    "verification timeout",
    250,
  );
};

const TAKE_XPATH =
  "//*[self::a or self::button][contains(normalize-space(.), 'Take Your Appointment')]";

const gotoSignIn = async (d: WebDriver): Promise<void> => {
  const cur = await d.getCurrentUrl().catch(() => "");
  if (cur.toLowerCase().includes("/signin")) return;

  if (normalizeUrl(cur) !== normalizeUrl(TARGET_URL)) await d.get(TARGET_URL);
  await passInterstitialIfAny(d);

  await d.wait(
    async () =>
      d.executeScript<boolean>(
        "return !!document.body && document.body.innerText.indexOf('Welcome to Indian Visa Application Center') !== -1",
      ),
    8_000,
    "home not rendered",
    50,
  );

  const pop = await closePopupsFast(d, 3000, 800);
  console.log(`Closed ${pop.closed} notice(s) in ${pop.ms}ms.`);

  const btn = await d.wait(
    until.elementLocated(By.xpath(TAKE_XPATH)),
    5_000,
    "Take Your Appointment missing",
    50,
  );
  await d.executeScript(
    "arguments[0].scrollIntoView({block:'center'}); arguments[0].click();",
    btn,
  );

  try {
    await d.wait(
      async () => (await d.getCurrentUrl()).toLowerCase().includes("/signin"),
      5_000,
      "",
      50,
    );
  } catch {
    await d.get(SIGNIN_URL);
  }
};

const READY_JS = `return !!phoneInput() && !!passwordInput() && !!signInButton();`;

const waitSignInRendered = async (d: WebDriver): Promise<void> => {
  await d.wait(
    async () => d.executeScript<boolean>(HELPERS + READY_JS),
    10_000,
    "sign-in form not rendered",
    50,
  );
  console.log("Sign-in page rendered.");
};

/* ============================================================================
 * SECTION 6 — PAYLOAD
 * ==========================================================================*/

interface Payload {
  phone: string;
  password: string;
  file: string; // legacy field (path or reference) — kept for logging
  filePath: string; // local path to the BGD/webfile PDF (DOM fallback or API)
  fileBase64: string; // OR the file content as base64 (preferred for API upload)
  fileName: string; // e.g. "BGD1234567.pdf"
  webFileNumber: string; // if the upload endpoint also wants the webfile number
  slotQuery: unknown; // body for the slots endpoint (shape = what you discover)
  bookPayload: unknown; // body for the book endpoint (only used if autoBook)
  autoBook: boolean; // default false — booking click stays MANUAL
  manual: boolean;
  forceSubmit: boolean;
  turnstileTimeout: number;
  otpTimeout: number;
  paymentTimeout: number; // 0 = do not wait for payment completion
}

const readPayload = (body: unknown): Payload => {
  const b = (body ?? {}) as Record<string, unknown>;
  const pick = (...keys: string[]): string => {
    for (const k of keys) {
      const v = b[k];
      if (typeof v === "string" && v.trim()) return v.trim();
      if (typeof v === "number") return String(v);
    }
    return "";
  };
  const phone = pick(
    "phone",
    "phoneNumber",
    "contactNumber",
    "mobile",
    "username",
  );
  const password = pick("password", "pass", "pwd");
  if (!phone || !password)
    throw new Error("payload must contain phone and password");
  return {
    phone,
    password,
    file: pick("file", "bgd", "webfile"),
    filePath: pick("filePath", "file"),
    fileBase64: pick("fileBase64"),
    fileName: pick("fileName"),
    webFileNumber: pick("webFileNumber", "bgdNumber"),
    slotQuery: typeof b.slotQuery === "object" ? b.slotQuery : undefined,
    bookPayload: typeof b.bookPayload === "object" ? b.bookPayload : undefined,
    autoBook: b.autoBook === true,
    manual: b.manual === true,
    forceSubmit: b.forceSubmit === true,
    turnstileTimeout: Number(b.turnstileTimeout) || TS_TIMEOUT,
    otpTimeout: Number(b.otpTimeout) || 180_000,
    paymentTimeout:
      b.paymentTimeout === 0 ? 0 : Number(b.paymentTimeout) || 300_000,
  };
};

/* ============================================================================
 * SECTION 7 — FILL (real keystrokes first, verified fallbacks)
 * ==========================================================================*/

const VALUES_JS = `
  const p = phoneInput(), w = passwordInput(), b = signInButton();
  return {
    phoneValue: p ? (p.value || "") : "",
    passValue: w ? (w.value || "") : "",
    phoneDesc: describeEl(p), passDesc: describeEl(w),
    phoneVisible: p ? vis(p) : false, passVisible: w ? vis(w) : false,
    buttonEnabled: !!b && !b.disabled && b.getAttribute("aria-disabled") !== "true"
  };
`;

const SET_JS = `
  const p = phoneInput(), w = passwordInput();
  const fn = arguments[2] === "insert" ? insertText : nativeSet;
  if (p) fn(p, arguments[0]);
  if (w) fn(w, arguments[1]);
  return true;
`;

interface Values {
  phoneValue: string;
  passValue: string;
  phoneDesc: string;
  passDesc: string;
  phoneVisible: boolean;
  passVisible: boolean;
  buttonEnabled: boolean;
}

const readValues = (d: WebDriver) =>
  d.executeScript<Values>(HELPERS + VALUES_JS);

const typeReal = async (
  d: WebDriver,
  css: string,
  value: string,
): Promise<void> => {
  const el: WebElement = await d.findElement(By.css(css));
  await d.executeScript("arguments[0].scrollIntoView({block:'center'});", el);
  try {
    await el.click();
  } catch {
    await d.executeScript("arguments[0].focus();", el);
  }
  await el.sendKeys(Key.chord(SELECT_ALL, "a"), Key.BACK_SPACE);
  await el.sendKeys(value);
  await el.sendKeys(Key.TAB);
};

const fillCredentials = async (
  d: WebDriver,
  phone: string,
  password: string,
) => {
  const used: string[] = [];

  let v = await readValues(d);
  console.log("[fields] phone:", v.phoneDesc, "visible:", v.phoneVisible);
  console.log("[fields] pass :", v.passDesc, "visible:", v.passVisible);
  if (v.phoneDesc === "(NOT FOUND)" || v.passDesc === "(NOT FOUND)")
    throw new Error(
      "input[name=phone] / input[name=password] not found — is the page on /signin?",
    );

  used.push("sendKeys");
  await typeReal(d, PHONE_CSS, phone);
  await typeReal(d, PASS_CSS, password);
  await d.sleep(200);
  v = await readValues(d);

  if (v.phoneValue !== phone || v.passValue !== password) {
    console.log("↻ keystrokes didn't stick → native setter");
    used.push("nativeSet");
    await d.executeScript(HELPERS + SET_JS, phone, password, "native");
    await d.sleep(200);
    v = await readValues(d);
  }

  if (v.phoneValue !== phone || v.passValue !== password) {
    console.log("↻ still not stuck → execCommand insertText");
    used.push("insertText");
    await d.executeScript(HELPERS + SET_JS, phone, password, "insert");
    await d.sleep(200);
    v = await readValues(d);
  }

  const ok = v.phoneValue === phone && v.passValue === password;
  console.log(
    `[filled] phone="${v.phoneValue}" password="${showSecret(v.passValue)}" (${v.passValue.length} chars)`,
  );
  console.log(
    `[filled] strategies=${used.join("→")} buttonEnabled=${v.buttonEnabled} → ${ok ? "OK" : "FAILED"}`,
  );
  if (!ok)
    throw new Error(
      `Fill failed (phone="${v.phoneValue}", passLen=${v.passValue.length}). Check debugFields().`,
    );

  return {
    strategies: used,
    phoneValue: v.phoneValue,
    passLen: v.passValue.length,
    buttonEnabled: v.buttonEnabled,
  };
};

/* ============================================================================
 * SECTION 8 — CLOUDFLARE TURNSTILE: MANUAL VERIFICATION ONLY
 * ==========================================================================*/

interface GateResult {
  solved: boolean;
  via: string;
  waitedMs: number;
  alreadyIn: boolean;
}

interface TsState {
  present: boolean;
  solved: boolean;
  tokenLen: number;
  buttonEnabled: boolean;
  leftSignIn: boolean;
}

const TS_READ_JS = `
  const widget = q(".cf-turnstile,[data-sitekey],iframe[src*='challenges.cloudflare.com']");
  const response = q("input[name='cf-turnstile-response'],textarea[name='cf-turnstile-response']");
  let token = (response && response.value ? response.value : "").trim();
  if (!token && window.turnstile && typeof window.turnstile.getResponse === "function") {
    try { token = window.turnstile.getResponse() || ""; } catch (error) {}
  }
  const button = signInButton();
  const buttonEnabled = !!button && !button.disabled &&
    button.getAttribute("aria-disabled") !== "true" &&
    getComputedStyle(button).pointerEvents !== "none";
  return {
    present: !!widget || !!response,
    solved: token.length > 0,
    tokenLen: token.length,
    buttonEnabled,
    leftSignIn: location.href.toLowerCase().indexOf("/signin") === -1
  };
`;

/** Waits for the USER to complete the real challenge. Never solves it.
 *  The widget is in a closed shadow root + cross-origin iframe: unreachable
 *  by script. The hidden response input is in the light DOM — that's what
 *  we poll. */
const waitForGate = async (
  d: WebDriver,
  timeoutMs: number,
): Promise<GateResult> => {
  const start = Date.now();
  const widgetDetectionTimeout = 10_000;
  let lastLog = 0;
  let widgetSeen = false;

  console.log("⏳ Waiting for Cloudflare Turnstile verification...");
  console.log(
    'Click the "Verify you are human" checkbox WITH YOUR MOUSE in the open Chrome window.',
  );

  while (Date.now() - start < timeoutMs) {
    const state = await d.executeScript<TsState>(HELPERS + TS_READ_JS);
    const waitedMs = Date.now() - start;

    if (state.leftSignIn)
      return {
        solved: true,
        via: "navigation-after-manual-sign-in",
        waitedMs,
        alreadyIn: true,
      };

    if (state.present) widgetSeen = true;

    if (!widgetSeen && waitedMs >= widgetDetectionTimeout)
      return {
        solved: false,
        via: "turnstile-widget-not-detected",
        waitedMs,
        alreadyIn: false,
      };

    if (widgetSeen && state.solved) {
      console.log(
        `✔ Turnstile response detected (${state.tokenLen} chars) after ${Math.round(waitedMs / 1000)}s.`,
      );
      return {
        solved: true,
        via: "turnstile-response",
        waitedMs,
        alreadyIn: false,
      };
    }

    if (waitedMs - lastLog >= 5000) {
      lastLog = waitedMs;
      console.log(
        `… Waiting ${Math.round(waitedMs / 1000)}s | widget=${state.present} | response=${state.solved} | signInEnabled=${state.buttonEnabled}`,
      );
    }
    await d.sleep(500);
  }
  return {
    solved: false,
    via: "timeout",
    waitedMs: Date.now() - start,
    alreadyIn: false,
  };
};

/* ============================================================================
 * SECTION 9 — PAGE STATE + SUBMIT
 * ==========================================================================*/

interface State {
  url: string;
  title: string;
  errors: string[];
  otpPage: boolean;
  dashboard: boolean;
  hit: string | null;
}

const STATE_JS = `
  const markers = (arguments[0] || []).map(function (m) { return String(m).toLowerCase(); });
  const bodyText = ((document.body && document.body.innerText) || "").toLowerCase();
  const url = location.href;
  const errors = [...document.querySelectorAll("[role='alert'],[class*='error' i],[class*='invalid' i],[class*='text-red' i]")]
    .filter(vis).map((e) => (e.innerText || "").trim()).filter(Boolean);
  const dash = ${JSON.stringify(DASHBOARD_MARKERS)};
  const dashboard = dash.some((m) => bodyText.includes(m.toLowerCase()));
  const hit = markers.find((m) => bodyText.includes(m) || url.toLowerCase().includes(m)) || null;
  return {
    url, title: document.title,
    errors: [...new Set(errors)].slice(0, 5),
    otpPage: bodyText.includes("otp") || bodyText.includes("verification code"),
    dashboard, hit
  };
`;

const readState = (d: WebDriver, markers: string[] = []) =>
  d.executeScript<State>(HELPERS + STATE_JS, markers);

const clickSignInNow = async (d: WebDriver): Promise<void> => {
  const btn = await d.executeScript<WebElement | null>(
    HELPERS + `return signInButton();`,
  );
  if (!btn) throw new Error('"Sign In Now" not found');
  await d.executeScript("arguments[0].scrollIntoView({block:'center'});", btn);
  try {
    await btn.click();
  } catch {
    await d.executeScript("arguments[0].click();", btn);
  }
  console.log("🖱 Clicked Sign In Now");
};

/* ============================================================================
 * SECTION 10 — NETWORK DISCOVERY (find the real API endpoints)
 * ----------------------------------------------------------------------------
 * Call discoverEndpoints(), then do login → OTP → upload → booking MANUALLY
 * in the Chrome window. Every XHR/fetch the SPA makes is recorded (secrets
 * redacted) so you can fill ENDPOINTS above with the observed paths/bodies.
 * ==========================================================================*/

interface PerfEvent {
  method?: string;
  params?: {
    requestId?: string;
    type?: string;
    request?: {
      url?: string;
      method?: string;
      postData?: string;
      headers?: Record<string, string>;
    };
    response?: { mimeType?: string; status?: number };
  };
}

interface DiscoveredCall {
  method: string;
  url: string;
  type: string;
  mime: string;
  status: number;
  count: number;
  samplePostData?: string | undefined;
  requestHeaderNames: string[];
}

const NOISE_HOSTS =
  /(challenges\.cloudflare\.com|static\.cloudflareinsights\.com|google-analytics|googletagmanager|doubleclick|facebook\.)/i;
const STATIC_EXT =
  /\.(js|mjs|css|png|jpe?g|gif|svg|webp|ico|woff2?|ttf|map)(\?|#|$)/i;

const redactPostData = (s?: string): string | undefined => {
  if (!s) return undefined;
  try {
    const j = JSON.parse(s) as Record<string, unknown>;
    for (const k of Object.keys(j)) {
      if (/pass|pwd|secret|token|turnstile|otp|authorization/i.test(k)) {
        const v = j[k];
        j[k] = `***redacted(len=${typeof v === "string" ? v.length : "?"})***`;
      }
    }
    return JSON.stringify(j).slice(0, 600);
  } catch {
    return s
      .replace(/(eyJ[A-Za-z0-9_-]+\.){2}[A-Za-z0-9_-]+/g, "***jwt***")
      .slice(0, 600);
  }
};

const drainNetwork = async (d: WebDriver): Promise<PerfEvent[]> => {
  const entries = await d
    .manage()
    .logs()
    .get(logging.Type.PERFORMANCE)
    .catch(() => []);
  const out: PerfEvent[] = [];
  for (const e of entries) {
    try {
      const outer = JSON.parse(e.message) as { message?: PerfEvent };
      if (outer.message) out.push(outer.message);
    } catch {
      /* ignore */
    }
  }
  return out;
};

const discoverEndpointsCore = async (d: WebDriver, timeoutMs: number) => {
  await drainNetwork(d); // flush old buffer
  console.log(
    `🔎 Recording network for ${Math.round(timeoutMs / 1000)}s — perform login/upload/booking MANUALLY in the Chrome window now.`,
  );

  const reqs = new Map<
    string,
    {
      method: string;
      url: string;
      type: string;
      postData?: string | undefined;
      headerNames: string[];
    }
  >();
  const responses = new Map<string, { mime: string; status: number }>();
  const start = Date.now();
  let lastLog = 0;

  while (Date.now() - start < timeoutMs) {
    for (const evt of await drainNetwork(d)) {
      const p = evt.params;
      if (!p?.requestId) continue;
      if (evt.method === "Network.requestWillBeSent" && p.request?.url) {
        reqs.set(p.requestId, {
          method: p.request.method || "GET",
          url: p.request.url,
          type: p.type || "",
          postData: p.request.postData,
          headerNames: Object.keys(p.request.headers || {}),
        });
      } else if (evt.method === "Network.responseReceived" && p.response) {
        responses.set(p.requestId, {
          mime: p.response.mimeType || "",
          status: p.response.status || 0,
        });
      }
    }
    const el = Date.now() - start;
    if (el - lastLog >= 10_000) {
      lastLog = el;
      console.log(
        `… recording ${Math.round(el / 1000)}s | ${reqs.size} requests seen`,
      );
    }
    await d.sleep(1000);
  }

  const merged = new Map<string, DiscoveredCall>();
  for (const [id, r] of reqs) {
    if (NOISE_HOSTS.test(r.url) || STATIC_EXT.test(r.url)) continue;
    const resp = responses.get(id) || { mime: "", status: 0 };
    const isApi =
      /json/i.test(resp.mime) ||
      r.type === "XHR" ||
      r.type === "Fetch" ||
      r.method !== "GET";
    if (!isApi) continue;
    let key: string;
    try {
      const u = new URL(r.url);
      key = r.method + " " + u.origin + u.pathname;
    } catch {
      key = r.method + " " + r.url;
    }
    const prev = merged.get(key);
    if (prev) {
      prev.count++;
      if (!prev.samplePostData && r.postData)
        prev.samplePostData = redactPostData(r.postData);
    } else {
      merged.set(key, {
        method: r.method,
        url: r.url,
        type: r.type,
        mime: resp.mime,
        status: resp.status,
        count: 1,
        samplePostData: redactPostData(r.postData),
        requestHeaderNames: r.headerNames,
      });
    }
  }

  const calls = [...merged.values()].sort((a, b) =>
    a.method === b.method ? b.count - a.count : a.method === "GET" ? 1 : -1,
  );
  console.log(`✔ Discovery finished: ${calls.length} distinct API calls.`);
  return { recordedMs: timeoutMs, calls };
};

/* ============================================================================
 * SECTION 11 — IN-PAGE API CLIENT (Option A: fetch inside the real session)
 * ==========================================================================*/

interface ApiResult {
  status: number;
  ok: boolean;
  json: unknown;
  text: string | null;
  challenged: boolean; // Cloudflare interstitial instead of JSON
  tokenKey: string | null;
}

const API_HELPERS = `
  const AUTH_HEADER = ${JSON.stringify(AUTH_HEADER)};
  const AUTH_SCHEME = ${JSON.stringify(AUTH_SCHEME)};

  const findToken = () => {
    const jwt = /eyJ[A-Za-z0-9_-]+\\.[A-Za-z0-9_-]+\\.[A-Za-z0-9_-]+/;
    const stores = [];
    try { stores.push(localStorage); } catch (e) {}
    try { stores.push(sessionStorage); } catch (e) {}
    const keyRe = /(token|auth|jwt|access)/i;
    for (const st of stores) {
      for (let i = 0; i < st.length; i++) {
        const k = st.key(i) || ""; const v = st.getItem(k) || "";
        if (!keyRe.test(k)) continue;
        const m = v.match(jwt); if (m) return { key: k, token: m[0] };
        if (v && v.length < 2000 && v[0] !== "{" && v[0] !== "[") return { key: k, token: v };
      }
    }
    for (const st of stores) {
      for (let i = 0; i < st.length; i++) {
        const v = st.getItem(st.key(i)) || ""; const m = v.match(jwt);
        if (m) return { key: st.key(i) || "", token: m[0] };
      }
    }
    return null;
  };

  const authHeaders = (extra) => {
    const headers = Object.assign({}, extra || {});
    const t = findToken();
    if (t) headers[AUTH_HEADER] = (AUTH_SCHEME ? AUTH_SCHEME + " " : "") + t.token;
    return { headers, tokenKey: t ? t.key : null };
  };

  const finishFetch = (r, done, tokenKey) =>
    r.text().then((text) => {
      let json = null; try { json = JSON.parse(text); } catch (e) {}
      const challenged = (r.status === 403 || r.status === 503) &&
        /just a moment|attention required|cf-chl|challenge/i.test(text.slice(0, 800));
      done({ status: r.status, ok: r.ok, json, text: json ? null : text.slice(0, 1500), challenged, tokenKey });
    });
`;

const API_FETCH_JS = `
  const done = arguments[arguments.length - 1];
  const path = arguments[0], method = arguments[1], body = arguments[2], extra = arguments[3] || {};
  const a = authHeaders(extra);
  let payload = null;
  if (body !== null && body !== undefined) {
    if (!a.headers["Content-Type"] && !a.headers["content-type"]) a.headers["Content-Type"] = "application/json";
    payload = JSON.stringify(body);
  }
  fetch(path, { method, credentials: "include", headers: a.headers, body: payload })
    .then((r) => finishFetch(r, done, a.tokenKey))
    .catch((e) => done({ status: 0, ok: false, json: null, text: String(e), challenged: false, tokenKey: a.tokenKey }));
`;

const UPLOAD_JS = `
  const done = arguments[arguments.length - 1];
  const path = arguments[0], method = arguments[1], field = arguments[2],
        fileName = arguments[3], mime = arguments[4], b64 = arguments[5],
        extraFields = arguments[6] || {}, extra = arguments[7] || {};
  const a = authHeaders(extra);
  try {
    const bin = atob(b64); const u8 = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) u8[i] = bin.charCodeAt(i);
    const fd = new FormData();
    fd.append(field, new Blob([u8], { type: mime || "application/pdf" }), fileName || "webfile.pdf");
    Object.keys(extraFields).forEach((k) => fd.append(k, String(extraFields[k])));
    fetch(path, { method, credentials: "include", headers: a.headers, body: fd })
      .then((r) => finishFetch(r, done, a.tokenKey))
      .catch((e) => done({ status: 0, ok: false, json: null, text: String(e), challenged: false, tokenKey: a.tokenKey }));
  } catch (e) {
    done({ status: 0, ok: false, json: null, text: String(e), challenged: false, tokenKey: a.tokenKey });
  }
`;

/* --- pacing (single serialized driver → no races) --- */
let lastApiAt = 0;
const pace = async () => {
  const gap = API_GAP_MS + Math.random() * API_JITTER_MS;
  const wait = lastApiAt + gap - Date.now();
  if (wait > 0) await new Promise((r) => setTimeout(r, wait));
  lastApiAt = Date.now();
};

const apiFetch = async (
  d: WebDriver,
  path: string,
  method = "GET",
  body?: unknown,
  extraHeaders?: Record<string, string>,
): Promise<ApiResult> => {
  assertAllowedPath(path);
  await pace();
  const res = await d.executeAsyncScript<ApiResult>(
    API_HELPERS + API_FETCH_JS,
    path,
    method,
    body ?? null,
    extraHeaders ?? {},
  );
  if (res.challenged)
    console.log(
      `⚠ Cloudflare challenged API call ${method} ${path} — re-verify in the Chrome window.`,
    );
  if (res.status === 401)
    console.log(`⚠ 401 on ${method} ${path} — session expired, sign in again.`);
  return res;
};

const uploadViaApi = async (
  d: WebDriver,
  opts: {
    fileName: string;
    base64: string;
    webFileNumber?: string | undefined;
  },
): Promise<ApiResult> => {
  const path = requireEndpoint("upload");
  assertAllowedPath(path);
  await pace();
  const extraFields: Record<string, string> = {};
  if (opts.webFileNumber)
    extraFields[ENDPOINTS.uploadWebFileField] = opts.webFileNumber;
  return d.executeAsyncScript<ApiResult>(
    API_HELPERS + UPLOAD_JS,
    path,
    ENDPOINTS.uploadMethod,
    ENDPOINTS.uploadFieldName,
    opts.fileName,
    "application/pdf",
    opts.base64,
    extraFields,
    {},
  );
};

/** DOM fallback when the upload endpoint is not configured yet. */
const uploadViaDom = async (d: WebDriver, filePath: string) => {
  const abs = resolve(filePath);
  await readFile(abs); // existence check
  const input = await d.findElement(By.css('input[type="file"]'));
  await d
    .executeScript(
      "arguments[0].removeAttribute('hidden'); arguments[0].style.display='block'; arguments[0].style.visibility='visible';",
      input,
    )
    .catch(() => {});
  await input.sendKeys(abs);
  console.log(`📎 Sent file to input[type=file]: ${abs}`);
  const start = Date.now();
  while (Date.now() - start < 45_000) {
    const st = await readState(d, UPLOAD_DONE_MARKERS);
    if (st.hit)
      return { via: "dom", completed: true, marker: st.hit, url: st.url };
    await d.sleep(700);
  }
  return {
    via: "dom",
    completed: false,
    marker: null,
    url: await d.getCurrentUrl(),
  };
};

const checkSlotsCore = (d: WebDriver, query: unknown) =>
  apiFetch(d, requireEndpoint("slots"), ENDPOINTS.slotsMethod, query ?? {});

const bookCore = (d: WebDriver, payload: unknown) =>
  apiFetch(d, requireEndpoint("book"), ENDPOINTS.bookMethod, payload ?? {});

/* ============================================================================
 * SECTION 12 — MANUAL GATES (OTP / payment) + SESSION EXPORT
 * ==========================================================================*/

interface ManualStep {
  completed: boolean;
  via: string;
  url: string;
  waitedMs: number;
}

const waitForManualStep = async (
  d: WebDriver,
  name: string,
  markers: string[],
  timeoutMs: number,
): Promise<ManualStep> => {
  const start = Date.now();
  let lastLog = 0;
  console.log(
    `⏳ ${name}: complete it in the Chrome window (max ${Math.round(timeoutMs / 1000)}s).`,
  );
  while (Date.now() - start < timeoutMs) {
    const st = await readState(d, markers);
    if (st.hit) {
      const waitedMs = Date.now() - start;
      console.log(
        `✔ ${name} done after ${Math.round(waitedMs / 1000)}s (marker: "${st.hit}") → ${st.url}`,
      );
      return { completed: true, via: st.hit, url: st.url, waitedMs };
    }
    const el = Date.now() - start;
    if (el - lastLog >= 10_000) {
      lastLog = el;
      console.log(`… ${name} ${Math.round(el / 1000)}s | ${st.url}`);
    }
    await d.sleep(700);
  }
  return {
    completed: false,
    via: "timeout",
    url: await d.getCurrentUrl().catch(() => ""),
    waitedMs: timeoutMs,
  };
};

/** Block until YOU have signed in (Turnstile + OTP) and reached the dashboard. */
const waitForSession = async (timeoutMs = 300_000) => {
  const d = await getDriver();
  const start = Date.now();
  console.log(
    "⏳ Sign in yourself in the open window (tick the box + OTP). Waiting...",
  );
  for (;;) {
    const st = await readState(d, DASHBOARD_MARKERS);
    const onSignIn = st.url.toLowerCase().includes("/signin");
    if (!onSignIn && (st.dashboard || st.hit)) {
      console.log(`✔ Session active after ${Date.now() - start}ms → ${st.url}`);
      const cookies = await d.manage().getCookies();
      const userAgent = await d.executeScript<string>(
        "return navigator.userAgent",
      );
      return {
        loggedIn: true,
        url: st.url,
        waitedMs: Date.now() - start,
        cookies,
        userAgent,
      };
    }
    if (Date.now() - start > timeoutMs)
      return {
        loggedIn: false,
        url: st.url,
        waitedMs: Date.now() - start,
        cookies: [],
        userAgent: "",
      };
    await d.sleep(500);
  }
};

/** Export your OWN session (cookies + storage). Contains live credentials — never log/share. */
const exportSessionCore = async (d: WebDriver) => {
  const cookies = await d.manage().getCookies();
  const userAgent = await d.executeScript<string>("return navigator.userAgent");
  const storage = await d.executeScript<Record<string, string>>(
    `const o = {}; for (let i = 0; i < localStorage.length; i++) { const k = localStorage.key(i); o[k] = localStorage.getItem(k) || ""; } return o;`,
  );
  const token = await d.executeScript<{ key: string; len: number } | null>(
    API_HELPERS +
      `const t = findToken(); return t ? { key: t.key, len: t.token.length } : null;`,
  );
  return {
    capturedAt: new Date().toISOString(),
    url: await d.getCurrentUrl(),
    userAgent,
    cookies,
    localStorage: storage,
    token,
  };
};

/* ============================================================================
 * SECTION 13 — SESSION MANAGEMENT
 * ==========================================================================*/

let activeDriver: WebDriver | null = null;
let starting: Promise<WebDriver> | null = null;
let queue: Promise<unknown> = Promise.resolve();

const isAlive = async (d: WebDriver | null) => {
  if (!d) return false;
  try {
    await d.getTitle();
    return true;
  } catch {
    return false;
  }
};

const getDriver = async (): Promise<WebDriver> => {
  if (await isAlive(activeDriver)) return activeDriver!;
  activeDriver = null;
  if (!starting)
    starting = buildDriver().finally(() => {
      starting = null;
    });
  activeDriver = await starting;
  return activeDriver;
};

const serialized = <T>(fn: () => Promise<T>): Promise<T> => {
  const run = queue.then(fn);
  queue = run.catch(() => {});
  return run;
};

/* ============================================================================
 * SECTION 14 — FLOWS
 * ==========================================================================*/

interface SignInResult {
  phone: string;
  passwordLogged: string;
  file: string;
  fill: {
    strategies: string[];
    phoneValue: string;
    passLen: number;
    buttonEnabled: boolean;
  } | null;
  gate: GateResult;
  submitted: boolean;
  url: string;
  errors: string[];
  otpPage: boolean;
  dashboard: boolean;
  timings: Record<string, number>;
}

const doSignIn = async (p: Payload): Promise<SignInResult> => {
  const timings: Record<string, number> = {};
  const total = t0();
  console.log("[payload] phone received:", Boolean(p.phone));
  console.log("[payload] password received:", Boolean(p.password));
  console.log("[payload] file:", p.filePath || p.file || "(none)");

  const d = await getDriver();

  // 0) Persistent profile may already carry a signed-in session.
  const pre = await readState(d).catch(() => null);
  if (pre && pre.dashboard && !pre.url.toLowerCase().includes("/signin")) {
    console.log(
      "✔ Existing session detected (persistent profile) — skipping sign-in.",
    );
    timings.total = Date.now() - total;
    return {
      phone: p.phone,
      passwordLogged: showSecret(p.password),
      file: p.filePath || p.file,
      fill: null,
      gate: {
        solved: true,
        via: "existing-session",
        waitedMs: 0,
        alreadyIn: true,
      },
      submitted: false,
      url: pre.url,
      errors: pre.errors,
      otpPage: pre.otpPage,
      dashboard: pre.dashboard,
      timings,
    };
  }

  let s = t0();
  await gotoSignIn(d);
  await waitSignInRendered(d);
  if ((await probePopups(d)).count > 0) await closePopupsFast(d, 1500, 200);
  timings.navigate = Date.now() - s;
  lap("navigate", s);

  s = t0();
  const gate = await waitForGate(d, p.turnstileTimeout);
  timings.gate = Date.now() - s;
  lap("gate", s);

  let fill: SignInResult["fill"] = null;
  let submitted = false;

  if (gate.solved && !gate.alreadyIn) {
    s = t0();
    fill = await fillCredentials(d, p.phone, p.password);
    timings.fill = Date.now() - s;
    lap("fill", s);

    const before = await d.getCurrentUrl();
    await clickSignInNow(d);
    submitted = true;

    try {
      await d.wait(
        async () => {
          const st = await readState(d);
          return (
            normalizeUrl(st.url) !== normalizeUrl(before) ||
            st.errors.length > 0 ||
            st.otpPage ||
            st.dashboard
          );
        },
        20_000,
        "",
        200,
      );
    } catch {
      /* report state below */
    }
  } else if (gate.alreadyIn) {
    console.log("✔ Browser has already navigated away from the sign-in page.");
  } else {
    console.log(
      `⚠ Cloudflare was not confirmed (${gate.via}). Credentials were not filled.`,
    );
  }

  const state = await readState(d);
  timings.total = Date.now() - total;
  lap("TOTAL", total);
  console.log(
    `➡ ${state.url} | otp=${state.otpPage} dashboard=${state.dashboard} errors=${state.errors.join(" | ") || "none"}`,
  );

  return {
    phone: p.phone,
    passwordLogged: showSecret(p.password),
    file: p.filePath || p.file,
    fill,
    gate,
    submitted,
    url: state.url,
    errors: state.errors,
    otpPage: state.otpPage,
    dashboard: state.dashboard,
    timings,
  };
};

/** Sign out + clear the ACCOUNT session, but KEEP Cloudflare cookies
 *  (cf_clearance, __cf_bm, ...). You earned that clearance with a real manual
 *  solve — keeping it is what a normal browser does, and it stops every queue
 *  job from re-triggering the challenge. Clearance is IP+UA-bound, so this
 *  only helps on the same machine/connection. */
const signOutOrReset = async (d: WebDriver): Promise<void> => {
  try {
    const btn = await d.executeScript<WebElement | null>(
      HELPERS +
        `const els = [...document.querySelectorAll("button,a,[role='button']")].filter(vis);
         return els.find((e) => /sign out|log out|logout/i.test(e.innerText || "")) || null;`,
    );
    if (btn) {
      await d.executeScript("arguments[0].click();", btn);
      await d.sleep(1500);
    }
  } catch {
    /* ignore */
  }
  const cookies = await d.manage().getCookies();
  for (const c of cookies) {
    if (
      c.name === "cf_clearance" ||
      c.name.startsWith("cf_") ||
      c.name.startsWith("__cf")
    )
      continue;
    await d.manage().deleteCookie(c.name);
  }
  await d.executeScript(
    "try { localStorage.clear(); sessionStorage.clear(); } catch (e) {}",
  );
  await d.get(TARGET_URL);
};

interface JobResult {
  index: number;
  phone: string;
  status: string;
  steps: Record<string, unknown>;
  error?: string;
}

const processJob = async (
  d: WebDriver,
  p: Payload,
  index: number,
): Promise<JobResult> => {
  const steps: Record<string, unknown> = {};
  const res: JobResult = { index, phone: p.phone, status: "started", steps };

  // 1) Sign-in: browser + MANUAL Turnstile click (or existing session).
  const signIn = await doSignIn(p);
  steps.signIn = signIn;
  if (!signIn.gate.solved && !signIn.dashboard) {
    res.status = "gate-failed";
    return res;
  }

  // 2) OTP: MANUAL, in the window.
  if (signIn.otpPage || !signIn.dashboard) {
    const otp = await waitForManualStep(
      d,
      "OTP",
      DASHBOARD_MARKERS,
      p.otpTimeout,
    );
    steps.otp = otp;
    if (!otp.completed) {
      res.status = "otp-timeout";
      return res;
    }
  }

  // 3) Upload BGD/webfile: API if configured, otherwise DOM fallback.
  if (p.fileBase64 || p.filePath) {
    if (ENDPOINTS.upload) {
      const base64 =
        p.fileBase64 ||
        (await readFile(resolve(p.filePath))).toString("base64");
      const fileName =
        p.fileName || (p.filePath ? basename(p.filePath) : "webfile.pdf");
      steps.upload = await uploadViaApi(d, {
        fileName,
        base64,
        webFileNumber: p.webFileNumber || undefined,
      });
    } else if (p.filePath) {
      steps.upload = await uploadViaDom(d, p.filePath);
    } else {
      steps.upload = {
        skipped:
          "ENDPOINTS.upload not configured and no local filePath for DOM fallback",
      };
    }
  } else {
    steps.upload = { skipped: "no file provided" };
  }

  // 4) Slots (optional, read-only).
  if (ENDPOINTS.slots && p.slotQuery !== undefined) {
    steps.slots = await checkSlotsCore(d, p.slotQuery);
  }

  // 5) Booking: MANUAL by default. autoBook only fires the book endpoint you
  //    discovered; payment itself always stays manual in the window.
  if (p.autoBook && ENDPOINTS.book && p.bookPayload !== undefined) {
    steps.book = await bookCore(d, p.bookPayload);
  } else {
    steps.book = { manual: "click Book / pay in the Chrome window" };
  }

  // 6) Payment/confirmation gate: MANUAL.
  if (p.paymentTimeout > 0) {
    const pay = await waitForManualStep(
      d,
      "booking + payment",
      PAYMENT_DONE_MARKERS,
      p.paymentTimeout,
    );
    steps.payment = pay;
    res.status = pay.completed ? "completed" : "awaiting-payment-timeout";
  } else {
    steps.payment = { skipped: "paymentTimeout=0" };
    res.status = "uploaded";
  }
  return res;
};

const processQueueCore = async (
  jobs: Payload[],
  opts: { continueOnError: boolean; resetBetween: boolean },
) => {
  const d = await getDriver();
  const results: JobResult[] = [];
  for (let i = 0; i < jobs.length; i++) {
    const job = jobs[i];
    if (!job) continue; // ← narrow to Payload
    if (i > 0 && opts.resetBetween) await signOutOrReset(d);
    try {
      results.push(await processJob(d, job, i)); // ← now Payload, not Payload|undefined
    } catch (e) {
      results.push({
        index: i,
        phone: job.phone,
        status: "error",
        steps: {},
        error: String(e),
      });
      if (!opts.continueOnError) break;
    }
  }
  return { count: jobs.length, results };
};

/* ============================================================================
 * SECTION 15 — PUBLIC SCRAPE (MODE A) + DEBUG
 * ==========================================================================*/

const scrapePublic = async (): Promise<string> => {
  const d = await getDriver();
  await d.get(TARGET_URL);
  await d.wait(
    async () =>
      d.executeScript<boolean>(
        "return !!document.body && document.body.innerText.indexOf('Welcome to Indian Visa Application Center') !== -1",
      ),
    10_000,
    "home not rendered",
    50,
  );
  const pop = await closePopupsFast(d, 3500, 1000);
  const data = await d.executeScript<{
    headings: string[];
    paragraphs: string[];
    links: { text: string; href: string }[];
  }>(
    HELPERS +
      `
      const uniq = (a) => [...new Set(a.filter(Boolean))];
      return {
        headings: uniq([...document.querySelectorAll("h1,h2,h3,h4")].filter(vis).map((e) => (e.innerText||"").trim())),
        paragraphs: uniq([...document.querySelectorAll("p,li")].filter(vis).map((e) => (e.innerText||"").trim())),
        links: [...document.querySelectorAll("a[href]")].filter(vis).map((a) => ({ text:(a.innerText||"").trim(), href:a.href })),
      };
    `,
  );
  return JSON.stringify({
    url: await d.getCurrentUrl(),
    scrapedAt: new Date().toISOString(),
    notices: pop.notices,
    ...data,
  });
};

const debugFields = async (): Promise<unknown> => {
  if (!(await isAlive(activeDriver))) return null;
  return activeDriver!.executeScript(
    HELPERS +
      API_HELPERS +
      `
    const t = findToken();
    return {
      url: location.href,
      exactSelectors: {
        phone: !!q(PHONE_SEL), password: !!q(PASS_SEL),
        phoneDesc: describeEl(q(PHONE_SEL)), passDesc: describeEl(q(PASS_SEL))
      },
      picked: { phone: describeEl(phoneInput()), pass: describeEl(passwordInput()), btn: describeEl(signInButton()) },
      inputs: [...document.querySelectorAll("input,textarea")].map((el) => {
        const r = el.getBoundingClientRect();
        return {
          name: el.getAttribute("name") || "", type: el.getAttribute("type") || "(none)",
          placeholder: el.getAttribute("placeholder") || "",
          visible: vis(el), disabled: el.disabled, readOnly: el.readOnly,
          valueLen: (el.value || "").length,
          value: el.type === "password" ? "(hidden)" : (el.value || ""),
          rect: { w: Math.round(r.width), h: Math.round(r.height) }
        };
      }),
      turnstile: {
        hiddenInput: !!q("input[name='cf-turnstile-response']"),
        widget: !!q(".cf-turnstile,[data-sitekey],iframe[src*='challenges.cloudflare.com']"),
        webdriver: navigator.webdriver
      },
      auth: { tokenKey: t ? t.key : null, tokenLen: t ? t.token.length : 0, localStorageKeys: Object.keys(localStorage) }
    };
  `,
  );
};

/* ============================================================================
 * SECTION 16 — SERVICE EXPORT
 * ==========================================================================*/

const crateScrap = async (_req: Request, _res: Response): Promise<string> =>
  serialized(async () => {
    const d = await getDriver();
    await gotoSignIn(d);
    await waitSignInRendered(d);
    return JSON.stringify({ url: await d.getCurrentUrl(), ready: true });
  });

const signIn = async (req: Request): Promise<string> => {
  const p = readPayload(req.body);
  return JSON.stringify(await serialized(() => doSignIn(p)));
};

const processQueue = async (req: Request): Promise<string> => {
  const b = (req.body ?? {}) as Record<string, unknown>;
  const raw = Array.isArray(b.jobs) ? b.jobs : [b];
  const jobs = raw.map(readPayload);
  const opts = {
    continueOnError: b.continueOnError !== false,
    resetBetween: b.resetBetween !== false,
  };
  return JSON.stringify(await serialized(() => processQueueCore(jobs, opts)));
};

/** Generic in-page API call for testing discovered endpoints: { path, method, body, headers } */
const apiCall = async (req: Request): Promise<string> => {
  const b = (req.body ?? {}) as Record<string, unknown>;
  const path = typeof b.path === "string" ? b.path : "";
  if (!path)
    throw new Error(
      "body.path is required (e.g. the path you saw in discoverEndpoints)",
    );
  const method = String(b.method || "GET").toUpperCase();
  if (!["GET", "POST", "PUT", "PATCH", "DELETE"].includes(method))
    throw new Error("unsupported method");
  const headers =
    typeof b.headers === "object" && b.headers
      ? (b.headers as Record<string, string>)
      : {};
  return serialized(async () => {
    const d = await getDriver();
    return JSON.stringify(await apiFetch(d, path, method, b.body, headers));
  });
};

const uploadWebfile = async (req: Request): Promise<string> => {
  const b = (req.body ?? {}) as Record<string, unknown>;
  const pick = (...keys: string[]): string => {
    for (const k of keys) {
      const v = b[k];
      if (typeof v === "string" && v.trim()) return v.trim();
    }
    return "";
  };
  const filePath = pick("filePath", "file");
  const fileBase64 = pick("fileBase64");
  const fileName =
    pick("fileName") || (filePath ? basename(filePath) : "webfile.pdf");
  const webFileNumber = pick("webFileNumber", "bgdNumber") || undefined;
  if (!filePath && !fileBase64)
    throw new Error("provide filePath or fileBase64");
  return serialized(async () => {
    const d = await getDriver();
    if (ENDPOINTS.upload) {
      const base64 =
        fileBase64 || (await readFile(resolve(filePath))).toString("base64");
      return JSON.stringify(
        await uploadViaApi(d, { fileName, base64, webFileNumber }),
      );
    }
    if (!filePath)
      throw new Error(
        "ENDPOINTS.upload not configured — DOM fallback needs a local filePath",
      );
    return JSON.stringify(await uploadViaDom(d, filePath));
  });
};

const checkSlots = async (req: Request): Promise<string> =>
  serialized(async () => {
    const d = await getDriver();
    return JSON.stringify(await checkSlotsCore(d, req.body));
  });

/** Explicit, user-triggered booking call. Payment remains manual on the site. */
const bookSlot = async (req: Request): Promise<string> =>
  serialized(async () => {
    const d = await getDriver();
    return JSON.stringify(await bookCore(d, req.body));
  });

const discoverEndpoints = async (req: Request): Promise<string> => {
  const b = (req.body ?? {}) as Record<string, unknown>;
  const timeoutMs = Math.min(Number(b.timeoutMs) || 120_000, 600_000);
  return serialized(async () => {
    const d = await getDriver();
    return JSON.stringify(await discoverEndpointsCore(d, timeoutMs));
  });
};

const waitForOtp = async () => {
  const d = await getDriver();
  return serialized(() =>
    waitForManualStep(d, "OTP", DASHBOARD_MARKERS, 180_000),
  );
};

const waitForPayment = async () => {
  const d = await getDriver();
  return serialized(() =>
    waitForManualStep(d, "booking + payment", PAYMENT_DONE_MARKERS, 300_000),
  );
};

const exportSession = async () =>
  serialized(async () => exportSessionCore(await getDriver()));

const confirmHuman = async () => ({
  confirmed: false,
  message:
    "A confirmation request cannot prove Turnstile success. Complete the challenge in Chrome; the service detects its response automatically.",
});

const closePopups = async () => {
  if (!(await isAlive(activeDriver)))
    return { closed: 0, notices: [] as string[] };
  const { removed, texts } = await sweepPopups(activeDriver!);
  return { closed: removed, notices: texts.filter(Boolean) };
};

const closeBrowser = async (): Promise<boolean> => {
  if (!activeDriver) return false;
  try {
    await activeDriver.quit();
    return true;
  } catch {
    return false;
  } finally {
    activeDriver = null;
  }
};

const isBrowserOpen = async () => isAlive(activeDriver);

const shutdown = async () => {
  await closeBrowser();
  process.exit(0);
};
process.once("SIGINT", shutdown);
process.once("SIGTERM", shutdown);

export const ScrapService = {
  crateScrap,
  signIn,
  processQueue,
  apiCall,
  uploadWebfile,
  checkSlots,
  bookSlot,
  discoverEndpoints,
  waitForOtp,
  waitForPayment,
  waitForSession,
  exportSession,
  scrapePublic: () => serialized(scrapePublic),
  confirmHuman,
  closePopups,
  closeBrowser,
  isBrowserOpen,
  debugFields,
};
