// ==UserScript==
// @name         IVAC Prep Companion — File Credential Manager
// @namespace    ivac-prep-companion
// @version      4.15.0
// @description  File-based credential manager for IVAC BD. v4.15.0: NEW phone banner shows the active phone number ABOVE the OTP field on the Verify OTP page. Auto-Slot clicks ALL enabled dates. Confirm/Save&Continue detection fixed.
// @require      https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.min.js
// @require      https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js
// @match        https://appointment.ivacbd.com/*
// @run-at       document-idle
// @inject-into  content
// @grant        GM_getValue
// @grant        GM_setValue
// @grant        GM_addStyle
// @grant        GM_registerMenuCommand
// @noframes
// ==/UserScript==

(() => {
  "use strict";

  /* =============================================================================
   * SECTION 1: INITIALIZATION & STATE MANAGEMENT
   * ============================================================================= */
  if (window.__IVAC_PREP_V4__ || document.getElementById("ivacprep-root"))
    return;
  window.__IVAC_PREP_V4__ = true;

  const KEY = "ivacPrep.v4";
  const defaults = {
    pos: null,
    collapsed: false,
    theme: "dark",
    scale: 100,
    opacity: 100,
    entries: [],
    activeId: null,
    learned: null,
    autoSignIn: true,
    autoOtp: true,
    autoAppt: true,
    autoSlot: true,
  };

  let saved = null;
  try {
    if (typeof GM_getValue === "function") saved = GM_getValue(KEY, null);
  } catch (e) {}
  if (!saved) {
    try {
      saved = JSON.parse(localStorage.getItem(KEY) || "null");
    } catch (e) {}
  }

  let state = Object.assign({}, defaults, saved || {});
  if (!Array.isArray(state.entries)) state.entries = [];
  if ("size" in state) delete state.size;

  const save = () => {
    try {
      if (typeof GM_setValue === "function") GM_setValue(KEY, state);
    } catch (e) {}
    try {
      localStorage.setItem(KEY, JSON.stringify(state));
    } catch (e) {}
  };

  let saveT = null;
  const saveSoon = () => {
    if (saveT) clearTimeout(saveT);
    saveT = setTimeout(save, 350);
  };

  function uid(prefix) {
    return (
      prefix +
      "_" +
      Date.now().toString(36) +
      "_" +
      Math.random().toString(36).slice(2, 8)
    );
  }

  /* =============================================================================
   * SECTION 2: CSS INJECTION
   * ============================================================================= */
  const CSS = `
#ivacprep-root{--bg:#0A1220;--bg2:#0F1B30;--card:#12213A;--line:#22355A;--ink:#EAF1FF;--mut:#9FB0CC;--dim:#6B7FA3;--saff:#FF9A3D;--green:#00C285;--greenT:#2FD08F;--blue:#4D7CFE;--red:#FF5A6E;--amber:#FFC53D;--grad:linear-gradient(90deg,#FF9A3D,#FFD9A0 48%,#00C285);color-scheme:dark;font-family:ui-sans-serif,system-ui,"Segoe UI",Roboto,"Noto Sans Bengali",sans-serif;color:var(--ink);}
#ivacprep-root[data-iptheme="light"]{--bg:#F7F3EA;--bg2:#EFE8D8;--card:#FFFFFF;--line:#E0D7C2;--ink:#1C2537;--mut:#54658A;--dim:#8B94A8;--saff:#E07F1F;--green:#009A6B;--greenT:#00875E;--blue:#2F5FE0;--red:#DE3A50;--amber:#B8860B;--grad:linear-gradient(90deg,#E07F1F,#F2C989 48%,#009A6B);color-scheme:light;}
#ivacprep-root,#ivacprep-root *{box-sizing:border-box;margin:0;padding:0;}
#ivacprep-root button{font:inherit;color:inherit;background:none;border:0;cursor:pointer;text-align:inherit;}
#ivacprep-root input{font:inherit;}
#ivacprep-root .ip-panel{width:28em;max-width:calc(100vw - 16px);background:var(--bg);border:1px solid var(--line);border-radius:1em;overflow:hidden;box-shadow:0 18px 50px rgba(4,10,24,.55);text-align:left;line-height:1.45;}
#ivacprep-root .ip-hd{display:flex;align-items:center;gap:.7em;padding:.75em .9em .7em;cursor:grab;user-select:none;touch-action:none;background:linear-gradient(160deg,var(--bg2),var(--bg));}
#ivacprep-root .ip-hd:active{cursor:grabbing;}
#ivacprep-root .ip-grip{display:grid;grid-template-columns:repeat(2,4px);gap:3px;opacity:.55;}
#ivacprep-root .ip-grip i{width:4px;height:4px;border-radius:50%;background:var(--mut);}
#ivacprep-root .ip-title{flex:1;min-width:0;}
#ivacprep-root .ip-title b{display:block;font-size:1.02em;letter-spacing:.02em;color:var(--ink);}
#ivacprep-root .ip-title b em{font-style:normal;color:var(--saff);}
#ivacprep-root .ip-title span{font-size:.78em;color:var(--mut);}
#ivacprep-root .ip-clock{font-family:ui-monospace,"Cascadia Mono",Consolas,monospace;font-size:.8em;color:var(--greenT);background:var(--card);border:1px solid var(--line);border-radius:.6em;padding:.25em .55em;white-space:nowrap;}
#ivacprep-root .ip-ibtn{width:2em;height:2em;border-radius:.55em;border:1px solid var(--line);background:var(--card);color:var(--mut);font-size:1em;line-height:1;display:grid;place-items:center;transition:color .15s,border-color .15s,transform .1s;}
#ivacprep-root .ip-ibtn:hover{color:var(--saff);border-color:var(--saff);}
#ivacprep-root .ip-ibtn:active{transform:scale(.92);}
#ivacprep-root .ip-flagbar{height:3px;background:var(--grad);}
#ivacprep-root .ip-body{max-height:min(62vh,40em);overflow-y:auto;padding:.9em;display:flex;flex-direction:column;gap:.85em;scrollbar-width:thin;scrollbar-color:var(--saff) var(--bg2);}
#ivacprep-root .ip-body::-webkit-scrollbar{width:10px;}
#ivacprep-root .ip-body::-webkit-scrollbar-track{background:var(--bg2);border-radius:8px;}
#ivacprep-root .ip-body::-webkit-scrollbar-thumb{background:linear-gradient(var(--saff),var(--green));border-radius:8px;border:2px solid var(--bg2);}
#ivacprep-root .ip-card{background:var(--card);border:1px solid var(--line);border-radius:.8em;padding:.8em .9em;}
#ivacprep-root .ip-lbl{font-size:.72em;letter-spacing:.14em;text-transform:uppercase;color:var(--dim);margin-bottom:.5em;}
#ivacprep-root .ip-status{text-align:center;display:flex;align-items:center;justify-content:center;flex-wrap:wrap;gap:.5em;row-gap:.15em;padding:.35em .5em;}
#ivacprep-root .ip-state{display:inline-flex;align-items:center;gap:.4em;font-size:.62em;font-weight:700;letter-spacing:.06em;padding:.2em .6em;border-radius:2em;border:1px solid var(--line);color:var(--mut);background:var(--bg2);white-space:nowrap;}
#ivacprep-root .ip-state i{width:.55em;height:.55em;border-radius:50%;background:var(--dim);}
#ivacprep-root .ip-status.open .ip-state{color:var(--greenT);border-color:var(--green);}
#ivacprep-root .ip-status.open .ip-state i{background:var(--green);animation:ippulse 1.2s infinite;}
#ivacprep-root .ip-status.ready .ip-state{color:var(--amber);border-color:var(--amber);}
#ivacprep-root .ip-status.ready .ip-state i{background:var(--amber);animation:ippulse .8s infinite;}
@keyframes ippulse{50%{opacity:.25;transform:scale(.7);}}
#ivacprep-root .ip-count{font-family:ui-monospace,"Cascadia Mono",Consolas,monospace;font-size:1.15em;font-weight:700;letter-spacing:.02em;margin:0;font-variant-numeric:tabular-nums;color:var(--ink);white-space:nowrap;}
#ivacprep-root .ip-status.open .ip-count{color:var(--greenT);}
#ivacprep-root .ip-status.ready .ip-count{color:var(--amber);}
#ivacprep-root .ip-sub,#ivacprep-root .ip-hours{display:none;}
#ivacprep-root .ip-srow{display:flex;align-items:center;gap:.7em;font-size:.8em;color:var(--mut);margin-bottom:.5em;}
#ivacprep-root .ip-srow label{flex:none;width:5.5em;}
#ivacprep-root .ip-srow input[type="text"],#ivacprep-root .ip-srow input[type="password"]{flex:1;color:var(--ink);background:var(--bg2);border:1px solid var(--line);border-radius:.55em;padding:.45em .6em;outline:none;}
#ivacprep-root .ip-srow input[type="text"]:focus,#ivacprep-root .ip-srow input[type="password"]:focus{border-color:var(--blue);}
#ivacprep-root .ip-fillbtn{width:100%;font-size:.9em;font-weight:600;padding:.6em .8em;border-radius:.6em;border:1px solid var(--green);background:linear-gradient(90deg,#00C285,#2FD08F);color:#04140C;margin-top:.3em;transition:all .15s;}
#ivacprep-root .ip-fillbtn:hover{filter:brightness(1.1);transform:translateY(-1px);}
#ivacprep-root .ip-fillbtn:active{transform:translateY(0);}
#ivacprep-root .ip-fillbtn.waiting{background:linear-gradient(90deg,#B8860B,#FFC53D);border-color:var(--amber);color:#2A2000;}
#ivacprep-root .ip-hint{margin-top:.55em;font-size:.74em;color:var(--mut);min-height:1.2em;}
#ivacprep-root .ip-autolbl{font-size:.62em;letter-spacing:.14em;text-transform:uppercase;color:var(--dim);margin:.7em 0 .35em;}
#ivacprep-root .ip-autorow{margin-top:0;}
#ivacprep-root .ip-autorow .ip-tbtn{font-size:.72em;padding:.5em .3em;}
#ivacprep-root .ip-set{display:flex;flex-direction:column;gap:.6em;}
#ivacprep-root input[type="range"]{flex:1;accent-color:var(--saff);height:1.1em;cursor:pointer;}
#ivacprep-root .ip-btnrow{display:flex;gap:.5em;flex-wrap:wrap;}
#ivacprep-root .ip-tbtn{flex:1;font-size:.78em;padding:.5em .6em;border-radius:.55em;border:1px solid var(--line);background:var(--bg2);color:var(--mut);text-align:center;transition:all .15s;white-space:nowrap;}
#ivacprep-root .ip-tbtn:hover{color:var(--ink);border-color:var(--saff);}
#ivacprep-root .ip-tbtn.on{color:var(--greenT);border-color:var(--green);}
#ivacprep-root .ip-pill{align-items:center;gap:.6em;background:var(--bg);border:1px solid var(--line);border-radius:2em;padding:.5em .95em;cursor:grab;user-select:none;touch-action:none;box-shadow:0 10px 30px rgba(4,10,24,.5);color:var(--ink);display:none;}
#ivacprep-root .ip-pill:active{cursor:grabbing;}
#ivacprep-root .ip-pill i{width:.65em;height:.65em;border-radius:50%;background:var(--dim);flex:none;}
#ivacprep-root .ip-pill.open i{background:var(--green);animation:ippulse 1.2s infinite;}
#ivacprep-root .ip-pill.ready i{background:var(--amber);animation:ippulse .8s infinite;}
#ivacprep-root .ip-pc{font-family:ui-monospace,monospace;font-weight:700;font-variant-numeric:tabular-nums;}
#ivacprep-root .ip-pill.open .ip-pc{color:var(--greenT);}
#ivacprep-root .ip-pill.ready .ip-pc{color:var(--amber);}
#ivacprep-root .ip-pl{font-size:.75em;color:var(--dim);}
#ivacprep-root button:focus-visible,#ivacprep-root a:focus-visible,#ivacprep-root input:focus-visible{outline:2px solid var(--blue);outline-offset:2px;}
#ivacprep-root .ip-filelist{display:flex;flex-direction:column;gap:.4em;max-height:12em;overflow-y:auto;margin-bottom:.6em;}
#ivacprep-root .ip-fileitem{display:flex;align-items:center;gap:.5em;padding:.5em .7em;background:var(--bg2);border:1px solid var(--line);border-radius:.55em;cursor:pointer;transition:all .15s;font-size:.85em;}
#ivacprep-root .ip-fileitem:hover{border-color:var(--saff);background:var(--bg);}
#ivacprep-root .ip-fileitem.active{border-color:var(--green);background:rgba(0,194,133,.1);}
#ivacprep-root .ip-fileitem .ip-fname{flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;color:var(--ink);}
#ivacprep-root .ip-fileitem .ip-fdel{flex:none;width:1.6em;height:1.6em;border-radius:.4em;border:1px solid var(--line);background:var(--card);color:var(--mut);font-size:.9em;display:grid;place-items:center;transition:all .15s;}
#ivacprep-root .ip-fileitem .ip-fdel:hover{color:var(--red);border-color:var(--red);}
#ivacprep-root .ip-addbtn{width:100%;font-size:.85em;font-weight:600;padding:.5em .7em;border-radius:.55em;border:1px dashed var(--line);background:var(--bg2);color:var(--mut);transition:all .15s;}
#ivacprep-root .ip-addbtn:hover{border-color:var(--saff);color:var(--saff);}
#ivacprep-root .ip-empty{text-align:center;color:var(--dim);font-size:.85em;padding:1em .5em;}
#ivacprep-root .ip-creds{display:none;}
#ivacprep-root .ip-creds.show{display:block;}
`;

  let cssOK = false;
  try {
    if (typeof GM_addStyle === "function") {
      GM_addStyle(CSS);
      cssOK = true;
    }
  } catch (e) {}

  if (!cssOK) {
    const s = document.createElement("style");
    s.textContent = CSS;
    (document.head || document.documentElement).appendChild(s);
  }

  /* =============================================================================
   * SECTION 3: UI CONSTRUCTION
   * ============================================================================= */
  const root = document.createElement("div");
  root.id = "ivacprep-root";
  root.innerHTML = `
<div class="ip-panel">
  <div class="ip-hd" id="ip-hd">
    <span class="ip-grip"><i></i><i></i><i></i><i></i><i></i><i></i></span>
    <div class="ip-title"><b>IVAC <em>CHANDAN</em></b><span></span></div>
    <span class="ip-clock" id="ip-clock">--:--:--</span>
    <button class="ip-ibtn" id="ip-theme" title="Toggle theme" aria-label="Toggle theme">◐</button>
    <button class="ip-ibtn" id="ip-min" title="Collapse to pill" aria-label="Collapse">–</button>
  </div>
  <div class="ip-flagbar"></div>
  <div class="ip-body">
<!--     <div class="ip-card ip-status" id="ip-status">
      <span class="ip-state"><i></i><span id="ip-stateTxt">CHECKING…</span></span>
      <div class="ip-count" id="ip-count">--:--:--</div>
      <div class="ip-sub" id="ip-sub"></div>
    </div> -->

    <div class="ip-card">
      <div class="ip-lbl">BGD Files</div>
      <div class="ip-filelist" id="ip-filelist"></div>
      <button class="ip-addbtn" id="ip-addbtn">+ Upload BGD PDF</button>
      <input type="file" id="ip-fileinput" accept=".pdf" style="display:none">
    </div>

    <div class="ip-card ip-creds" id="ip-creds">
      <div class="ip-lbl">Active file: <span id="ip-activeName">—</span></div>
      <div class="ip-srow">
        <label for="ip-refPhone">Phone</label>
        <input type="text" id="ip-refPhone" placeholder="01XXXXXXXXX" autocomplete="off">
      </div>
      <div class="ip-srow">
        <label for="ip-refPass">Password</label>
        <input type="text" id="ip-refPass" placeholder="Password" autocomplete="off">
      </div>
      <div class="ip-srow">
        <label for="ip-refOtp">OTP</label>
        <input type="text" id="ip-refOtp" placeholder="6-digit code" autocomplete="off" maxlength="6" inputmode="numeric">
      </div>

      <button class="ip-fillbtn" id="ip-fillBtn">⚡ Fill into IVAC form</button>
      <div class="ip-hint" id="ip-fillHint"></div>

      <div class="ip-autolbl">Auto actions</div>
      <div class="ip-btnrow ip-autorow">
        <button class="ip-tbtn" id="ip-autosign" title="Auto Sign-In: fills phone + password, then clicks Sign In after Cloudflare">⚡ Sign-In</button>
        <button class="ip-tbtn" id="ip-autootp" title="Auto OTP: typing a 6-digit code fills OTP and clicks Verify">🔢 OTP</button>
        <button class="ip-tbtn" id="ip-autoappt" title="Auto Appointment chain">🎯 Appt</button>
        <button class="ip-tbtn" id="ip-autoslot" title="Auto Slot: clicks ALL enabled dates (ignores disabled)">📅 Slot</button>
      </div>
    </div>

    <div class="ip-card ip-set">
      <div class="ip-lbl">Panel settings</div>
      <div class="ip-srow"><label for="ip-scale">Text size</label><input type="range" id="ip-scale" min="85" max="125" step="1"><output id="ip-scaleOut"></output></div>
      <div class="ip-srow"><label for="ip-opac">Opacity</label><input type="range" id="ip-opac" min="55" max="100" step="1"><output id="ip-opacOut"></output></div>
      <div class="ip-btnrow">
        <button class="ip-tbtn" id="ip-recenter">⌖ Re-center panel</button>
      </div>
    </div>
  </div>
</div>

<div class="ip-pill" id="ip-pill" role="button" tabindex="0" aria-label="Expand IVAC Prep Companion">
  <i></i>
  <span class="ip-pc" id="ip-pillCount">--:--:--</span>
  <span class="ip-pl" id="ip-pillLbl">window</span>
  <span class="ip-pl">⌃</span>
</div>`;

  const $ = (id) => root.querySelector("#" + id);
  const panel = root.querySelector(".ip-panel");
  const pill = $("ip-pill");
  const body = root.querySelector(".ip-body");
  const attach = () => document.documentElement.appendChild(root);

  /* =============================================================================
   * SECTION 4: FILE LIST MANAGEMENT
   * ============================================================================= */
  const filelist = $("ip-filelist");
  const credsPanel = $("ip-creds");
  const activeName = $("ip-activeName");
  const refPhone = $("ip-refPhone");
  const refPass = $("ip-refPass");
  const refOtp = $("ip-refOtp");
  const fileinput = $("ip-fileinput");
  const addbtn = $("ip-addbtn");
  const fillBtn = $("ip-fillBtn");
  const fillHint = $("ip-fillHint");

  function extractBGDName(filename) {
    const match = String(filename || "").match(/BGD\d+/i);
    return match
      ? match[0].toUpperCase()
      : String(filename || "").replace(/\.pdf$/i, "");
  }

  function activeEntry() {
    return state.entries.find((e) => e.id === state.activeId) || null;
  }

  function renderFileList() {
    filelist.innerHTML = "";

    if (!state.entries.length) {
      filelist.innerHTML = '<div class="ip-empty">No files uploaded yet</div>';
      credsPanel.classList.remove("show");
      return;
    }

    state.entries.forEach((entry) => {
      const item = document.createElement("div");
      item.className =
        "ip-fileitem" + (state.activeId === entry.id ? " active" : "");

      const nm = document.createElement("span");
      nm.className = "ip-fname";
      nm.textContent =
        entry.bgdName +
        ".pdf" +
        (entry.fileData ? " 📎" : "") +
        (entry.phone ? " 📞" : "");
      nm.title =
        (entry.filename || entry.bgdName) +
        (entry.fileData
          ? " · stored for auto-upload"
          : " · re-add PDF to enable auto-upload") +
        (entry.phone ? " · phone: " + entry.phone : "");

      const del = document.createElement("button");
      del.className = "ip-fdel";
      del.title = "Delete";
      del.textContent = "✕";

      item.appendChild(nm);
      item.appendChild(del);

      item.addEventListener("click", (e) => {
        if (e.target === del || e.target.closest(".ip-fdel")) return;
        loadEntry(entry.id);
      });

      del.addEventListener("click", (e) => {
        e.stopPropagation();
        deleteEntry(entry.id);
      });

      filelist.appendChild(item);
    });
  }

  function loadEntry(id) {
    state.activeId = id;
    const entry = state.entries.find((e) => e.id === id);
    if (!entry) return;

    if (!entry.password) entry.password = "Abc1111@";

    activeName.textContent = entry.bgdName;
    refPhone.value = entry.phone || "";
    if (refPass) refPass.value = entry.password || "";
    refOtp.value = entry.otp || "";

    credsPanel.classList.add("show");
    save();
    renderFileList();
    ensurePhoneBanner();

    if (!entry.phone && entry.fileData) readPhoneFromPdf(entry, false);
  }

  function deleteEntry(id) {
    state.entries = state.entries.filter((e) => e.id !== id);

    if (state.activeId === id) {
      state.activeId = state.entries.length ? state.entries[0].id : null;
      if (state.activeId) loadEntry(state.activeId);
      else credsPanel.classList.remove("show");
    }

    save();
    renderFileList();
  }

  addbtn.addEventListener("click", () => fileinput.click());

  const MAX_STORE_BYTES = 4 * 1024 * 1024;
  const SITE_MAX_BYTES = 500 * 1024;

  fileinput.addEventListener("change", () => {
    if (!fileinput.files.length) return;

    const file = fileinput.files[0];
    if (!file.name.toLowerCase().endsWith(".pdf")) {
      alert("Please select a PDF file");
      return;
    }

    const bgdName = extractBGDName(file.name);
    const existing = state.entries.find((e) => e.bgdName === bgdName);

    if (existing && !confirm(`File "${bgdName}" already exists. Replace it?`)) {
      fileinput.value = "";
      return;
    }

    if (existing) {
      state.entries = state.entries.filter((e) => e.bgdName !== bgdName);
    }

    const newEntry = {
      id: uid("entry"),
      bgdName,
      filename: file.name,
      phone: existing?.phone || "",
      password: existing?.password || "Abc1111@",
      otp: "",
    };

    state.entries.push(newEntry);
    state.activeId = newEntry.id;

    save();
    renderFileList();
    loadEntry(newEntry.id);
    fileinput.value = "";

    if (file.size > SITE_MAX_BYTES) {
      toast(
        "⚠ IVAC limit is 500KB — this PDF (" +
          Math.round(file.size / 1024) +
          " KB) may be rejected",
      );
    }

    if (file.size <= MAX_STORE_BYTES) {
      const reader = new FileReader();

      reader.onload = () => {
        newEntry.fileData = String(reader.result || "");
        newEntry.fileMime = file.type || "application/pdf";
        newEntry.fileSize = file.size;

        save();
        renderFileList();
        toast(
          "PDF stored for auto-upload ✓ (" +
            Math.round(file.size / 1024) +
            " KB)",
        );

        readPhoneFromPdf(newEntry, false);

        if (
          onFileUploadPage() &&
          state.autoAppt &&
          !UPLOAD_AUTO.timer &&
          !UPLOAD_AUTO.waitTimer
        ) {
          startUploadRunner(0);
        }
      };

      reader.onerror = () =>
        toast("⚠ Could not read PDF for auto-upload — re-add the file");
      reader.readAsDataURL(file);
    } else {
      toast("⚠ PDF larger than 4 MB — saved WITHOUT auto-upload data");
    }
  });

  /* =============================================================================
   * SECTION 4.5: PDF PHONE READER
   * ============================================================================= */
  const PHONE_READ_BUSY = new Set();

  function pdfLib() {
    return window.pdfjsLib || window["pdfjs-dist/build/pdf"] || null;
  }

  function pdfEngineName() {
    const lib = pdfLib();
    if (lib && lib.getDocument) return "PDF.js";
    if (typeof DecompressionStream !== "undefined") return "built-in";
    return "none";
  }

  function dataURLToBytes(dataURL) {
    const comma = String(dataURL || "").indexOf(",");
    const bin = atob(String(dataURL || "").slice(comma + 1));
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    return bytes;
  }

  function bytesToLatin1(bytes) {
    let s = "";
    const CH = 0x8000;
    for (let i = 0; i < bytes.length; i += CH) {
      s += String.fromCharCode.apply(
        null,
        bytes.subarray(i, Math.min(i + CH, bytes.length)),
      );
    }
    return s;
  }

  async function inflatePdfBytes(bytes) {
    for (const fmt of ["deflate", "deflate-raw"]) {
      try {
        const ds = new DecompressionStream(fmt);
        const stream = new Blob([bytes]).stream().pipeThrough(ds);
        const buf = await new Response(stream).arrayBuffer();
        return new Uint8Array(buf);
      } catch (e) {}
    }
    return null;
  }

  function unescapePdfLiteral(s) {
    return s.replace(/\\([nrtbf()\\]|[0-7]{1,3}|\r?\n)/g, (m, g) => {
      if (g === "n" || g === "r") return "\n";
      if (g === "t") return "\t";
      if (g === "b") return "\b";
      if (g === "f") return "\f";
      if (g === "\n" || g === "\r" || g === "\r\n") return "";
      if (/^[0-7]{1,3}$/.test(g)) return String.fromCharCode(parseInt(g, 8));
      return g;
    });
  }

  function pdfHexStringToStr(h) {
    h = h.replace(/[^0-9A-Fa-f]/g, "");
    if (h.length % 2) h += "0";
    if (h.length > 8000) h = h.slice(0, 8000);

    const b = [];
    for (let i = 0; i < h.length; i += 2)
      b.push(parseInt(h.slice(i, i + 2), 16));

    let be = b.length >= 4 && b.length % 2 === 0;
    if (be) {
      for (let i = 0; i < b.length; i += 2) {
        if (b[i] !== 0) {
          be = false;
          break;
        }
      }
    }

    let out = "";
    if (be) {
      for (let i = 1; i < b.length; i += 2) out += String.fromCharCode(b[i]);
    } else {
      for (const x of b) out += String.fromCharCode(x);
    }

    return out;
  }

  async function naivePdfText(bytes) {
    if (typeof DecompressionStream === "undefined")
      throw new Error("no PDF engine available");

    const raw = bytesToLatin1(bytes);
    const pieces = [];
    const re = /stream\r?\n/g;
    let m;

    while ((m = re.exec(raw))) {
      if (raw.slice(Math.max(0, m.index - 3), m.index) === "end") continue;

      const start = m.index + m[0].length;
      const end = raw.indexOf("endstream", start);
      if (end < 0) break;

      re.lastIndex = end + 9;
      if (end - start > 2 * 1024 * 1024) continue;

      let seg = raw.slice(start, end);

      if (bytes[start] === 0x78) {
        const inf = await inflatePdfBytes(bytes.subarray(start, end));
        if (!inf) continue;
        seg = bytesToLatin1(inf);
      }

      if (!/(Tj|TJ)/.test(seg)) continue;

      const sre = /\((?:\\[\s\S]|[^\\()])*\)|<[0-9A-Fa-f\s]{2,}>/g;
      let sm;
      let line = "";

      while ((sm = sre.exec(seg))) {
        const tok = sm[0];
        if (tok[0] === "(") line += unescapePdfLiteral(tok.slice(1, -1)) + " ";
        else line += pdfHexStringToStr(tok.slice(1, -1)) + " ";
      }

      if (line.trim()) pieces.push(line);
    }

    return pieces.join("\n");
  }

  async function pdfTextFromDataURL(dataURL) {
    const bytes = dataURLToBytes(dataURL);
    const lib = pdfLib();

    if (lib && lib.getDocument) {
      try {
        const doc = await lib.getDocument({
          data: bytes.slice(),
          isEvalSupported: false,
          disableFontFace: true,
        }).promise;

        let out = "";

        try {
          const n = Math.min(doc.numPages || 1, 3);
          for (let p = 1; p <= n; p++) {
            const page = await doc.getPage(p);
            const tc = await page.getTextContent();
            out += tc.items.map((it) => (it && it.str) || "").join(" ") + "\n";
          }
        } finally {
          try {
            doc.destroy();
          } catch (e) {}
        }

        if (out.replace(/\s/g, "").length >= 20) return out;
      } catch (e) {
        console.warn(
          "[IVAC Prep] PDF.js read failed — trying built-in reader:",
          e,
        );
      }
    }

    return await naivePdfText(bytes);
  }

  function extractPhoneFromText(raw) {
    if (!raw) return "";

    const t = String(raw)
      .replace(/[০-৯]/g, (d) => String("০১২৩৪৫৬৭৮৯".indexOf(d)))
      .replace(/[\u00a0\u2007\u202f]/g, " ");

    const re = /((?:\+|00)?\s*880[\s-]*|0)?1[3-9](?:[\s-]*\d){8}/g;
    const found = [];
    let m;

    while ((m = re.exec(t))) {
      const i = m.index;
      const end = i + m[0].length;

      if (i > 0 && /\d/.test(t[i - 1])) continue;
      if (end < t.length && /\d/.test(t[end])) continue;

      let digits = m[0].replace(/\D/g, "").replace(/^00/, "");

      if (digits.startsWith("880")) {
        digits = digits.slice(3);
        if (!digits.startsWith("0")) digits = "0" + digits;
      } else if (!digits.startsWith("0")) {
        digits = "0" + digits;
      }

      if (!/^01[3-9]\d{8}$/.test(digits)) continue;

      const before = t.slice(Math.max(0, i - 48), i).toLowerCase();
      let score = 0;

      if (/mobile|cell\s*phone|phone|contact|tel\b/.test(before)) score += 5;
      if (/applicant|your\s+(?:mobile|phone|contact)/.test(before)) score += 2;
      if (
        /reference|emergency|relative|friend|father|mother|spouse|hotel/.test(
          before,
        )
      )
        score -= 6;

      found.push({ digits, score, i });
    }

    if (!found.length) return "";

    found.sort((a, b) => b.score - a.score || a.i - b.i);
    return found[0].digits;
  }

  async function readPhoneFromPdf(entry, force) {
    if (!entry) {
      if (force) toast("⚠ Select a BGD file first");
      return;
    }

    if (!entry.fileData) {
      if (force) toast("⚠ No stored PDF (📎) — re-add the file");
      return;
    }

    if (PHONE_READ_BUSY.has(entry.id)) return;
    PHONE_READ_BUSY.add(entry.id);

    try {
      if (force) toast("📖 Reading phone from " + entry.bgdName + "…");

      const text = await pdfTextFromDataURL(entry.fileData);
      const phone = extractPhoneFromText(text);

      if (phone) {
        if (force || !entry.phone) {
          const old = entry.phone || "";
          entry.phone = phone;
          save();

          if (state.activeId === entry.id) {
            refPhone.value = phone;
            renderFileList();
            fillSitePhoneIfAny(phone, entry);
            ensurePhoneBanner();
          }

          toast(
            "📞 Phone from PDF: " +
              phone +
              " ✓" +
              (old && old !== phone ? " (replaced " + old + ")" : ""),
          );
        }
      } else {
        if (force) {
          const scanned = text.replace(/\s/g, "").length < 20;
          toast(
            "⚠ No BD mobile found in PDF" +
              (scanned ? " (scanned/image PDF?)" : "") +
              " — type Phone manually",
          );
        }
      }
    } catch (e) {
      console.warn("[IVAC Prep] PDF phone read failed:", e);
      if (force) toast("⚠ Could not read PDF text — type Phone manually");
    } finally {
      PHONE_READ_BUSY.delete(entry.id);
    }
  }

  /* =============================================================================
   * SECTION 5: FORM HELPERS
   * ============================================================================= */
  [refPhone, refPass, refOtp].forEach((el) => {
    if (!el) return;
    el.addEventListener("input", () => {
      const entry = activeEntry();
      if (!entry) return;

      entry.phone = refPhone.value;
      if (refPass) entry.password = refPass.value;
      entry.otp = refOtp.value;

      saveSoon();
      ensurePhoneBanner();
    });
  });

  function setReactValue(input, value) {
    if (!input) return;

    let proto = Object.getPrototypeOf(input);
    let desc = null;

    while (proto) {
      desc = Object.getOwnPropertyDescriptor(proto, "value");
      if (desc && desc.set) break;
      proto = Object.getPrototypeOf(proto);
    }

    try {
      input.focus({ preventScroll: true });
    } catch (e) {}

    try {
      input.dispatchEvent(
        new KeyboardEvent("keydown", { bubbles: true, cancelable: true }),
      );
      input.dispatchEvent(
        new KeyboardEvent("keypress", { bubbles: true, cancelable: true }),
      );
    } catch (e) {}

    if (desc && desc.set) desc.set.call(input, value);
    else input.value = value;

    input.dispatchEvent(new Event("input", { bubbles: true }));
    input.dispatchEvent(new Event("change", { bubbles: true }));

    try {
      input.dispatchEvent(
        new KeyboardEvent("keyup", { bubbles: true, cancelable: true }),
      );
      input.dispatchEvent(new Event("blur", { bubbles: true }));
    } catch (e) {}
  }

  function visibleEl(el) {
    if (!el || !el.isConnected) return false;
    if (el.disabled || el.getAttribute("aria-disabled") === "true")
      return false;

    const r = el.getBoundingClientRect();
    if (r.width < 3 || r.height < 3) return false;

    const cs = getComputedStyle(el);
    if (
      cs.display === "none" ||
      cs.visibility === "hidden" ||
      Number(cs.opacity) === 0
    )
      return false;
    if (cs.pointerEvents === "none") return false;

    return true;
  }

  function visibleElAny(el) {
    if (!el || !el.isConnected) return false;

    const r = el.getBoundingClientRect();
    if (r.width < 3 || r.height < 3) return false;

    const cs = getComputedStyle(el);
    if (
      cs.display === "none" ||
      cs.visibility === "hidden" ||
      Number(cs.opacity) === 0
    )
      return false;

    return true;
  }

  function resetFillBtnLater(ms) {
    setTimeout(() => {
      fillBtn.textContent = "⚡ Fill into IVAC form";
      fillBtn.style.background = "";
    }, ms || 3000);
  }

  function looksLikeOtp(inp) {
    if (!inp || inp.closest("#ivacprep-root")) return false;

    const hay = (
      (inp.name || "") +
      " " +
      (inp.id || "") +
      " " +
      (inp.placeholder || "") +
      " " +
      (inp.getAttribute("aria-label") || "") +
      " " +
      (inp.getAttribute("autocomplete") || "") +
      " " +
      (inp.getAttribute("data-testid") || "")
    ).toLowerCase();

    if (/otp|one[-\s]?time|verification\s*code|verify\s*code/.test(hay))
      return true;
    if (inp.getAttribute("autocomplete") === "one-time-code") return true;

    if (
      (inp.maxLength === 6 || inp.getAttribute("maxlength") === "6") &&
      (inp.inputMode === "numeric" || /\bcode\b/.test(hay))
    ) {
      return true;
    }

    return false;
  }

  function phoneScore(inp) {
    if (!inp || inp.closest("#ivacprep-root")) return -100;

    const hay = (
      (inp.name || "") +
      " " +
      (inp.id || "") +
      " " +
      (inp.placeholder || "") +
      " " +
      (inp.getAttribute("aria-label") || "") +
      " " +
      (inp.getAttribute("data-testid") || "") +
      " " +
      (inp.className || "")
    ).toLowerCase();

    let s = 0;

    if (inp.type === "tel") s += 5;
    if (/mobile|phone|cell|telephone|tel\b/.test(hay)) s += 6;
    if (/contact|number|no\.|mob\b/.test(hay)) s += 3;
    if (/username|login|user|userid|account|email/.test(hay)) s += 2;
    if (/01[3-9]|11 digits|bangladeshi/.test(hay)) s += 2;

    if (
      /otp|code|verification|captcha|search|reference|emergency|father|mother|spouse|hotel/.test(
        hay,
      )
    )
      s -= 12;
    if (inp.maxLength === 6 || inp.getAttribute("maxlength") === "6") s -= 8;

    return s;
  }

  function findSitePhoneInput() {
    const candidates = Array.from(
      document.querySelectorAll(
        'input[type="text"], input[type="tel"], input[type="number"], input:not([type])',
      ),
    ).filter(
      (i) => !i.closest("#ivacprep-root") && visibleEl(i) && !looksLikeOtp(i),
    );

    let best = null;
    let bestScore = 0;

    for (const inp of candidates) {
      const s = phoneScore(inp);
      if (s > bestScore) {
        bestScore = s;
        best = inp;
      }
    }

    return best;
  }

  function findSitePasswordInput() {
    const passInputs = Array.from(
      document.querySelectorAll('input[type="password"]'),
    ).filter((i) => !i.closest("#ivacprep-root") && visibleEl(i));

    if (passInputs.length) return passInputs[0];

    const textInputs = Array.from(
      document.querySelectorAll('input[type="text"], input:not([type])'),
    ).filter(
      (i) => !i.closest("#ivacprep-root") && visibleEl(i) && !looksLikeOtp(i),
    );

    let best = null;
    let bestScore = 0;

    for (const inp of textInputs) {
      const hay = (
        (inp.name || "") +
        " " +
        (inp.id || "") +
        " " +
        (inp.placeholder || "") +
        " " +
        (inp.getAttribute("aria-label") || "")
      ).toLowerCase();

      let s = 0;
      if (/pass|pwd|password/.test(hay)) s += 8;
      if (/secret|pin/.test(hay)) s += 2;
      if (/otp|code|phone|mobile|email|username/.test(hay)) s -= 6;

      if (s > bestScore) {
        bestScore = s;
        best = inp;
      }
    }

    return best;
  }

  function fillSitePhoneIfAny(phone, entry) {
    try {
      const passInput = findSitePasswordInput();
      if (!passInput) return;

      let phoneInput = findSitePhoneInput();

      if (!phoneInput) {
        const candidates = Array.from(
          document.querySelectorAll(
            'input[type="text"], input[type="tel"], input:not([type])',
          ),
        ).filter(
          (i) =>
            !i.closest("#ivacprep-root") && visibleEl(i) && !looksLikeOtp(i),
        );
        phoneInput = candidates[0] || null;
      }

      if (!phoneInput) return;

      setReactValue(phoneInput, phone);

      if (entry && entry.password && !passInput.value) {
        setReactValue(passInput, entry.password);
      }

      if (state.autoSignIn && !AUTO.armed) setTimeout(armAutoSignIn, 200);
    } catch (e) {}
  }

  /* =============================================================================
   * SECTION 6: OTP PAGE LOGIC
   * ============================================================================= */
  function otpInputs() {
    const all = Array.from(
      document.querySelectorAll(
        'input[type="text"], input[type="tel"], input[type="number"], input:not([type])',
      ),
    ).filter((inp) => !inp.closest("#ivacprep-root") && visibleEl(inp));

    const named = all.filter(looksLikeOtp);
    if (named.length) return named;

    const singles = all.filter(
      (i) => i.maxLength === 1 || i.getAttribute("maxlength") === "1",
    );
    if (singles.length >= 4 && singles.length <= 8) return singles;

    return [];
  }

  function fillOtp(code) {
    const boxes = otpInputs();
    if (!boxes.length) return 0;

    if (boxes.length === 1) {
      setReactValue(boxes[0], code);
      return 1;
    }

    try {
      const dt = new DataTransfer();
      dt.setData("text/plain", code);
      boxes[0].focus();
      boxes[0].dispatchEvent(
        new ClipboardEvent("paste", {
          bubbles: true,
          cancelable: true,
          clipboardData: dt,
        }),
      );
    } catch (e) {}

    let n = 0;
    boxes.forEach((b, i) => {
      if (code[i] != null && !b.value) {
        setReactValue(b, code[i]);
        n++;
      }
    });

    return n || boxes.length;
  }

  function onOtpPageNow() {
    const boxes = otpInputs();
    const hasPass = Array.from(
      document.querySelectorAll('input[type="password"]'),
    ).some(visibleEl);
    return /otp/i.test(location.pathname) || (boxes.length > 0 && !hasPass);
  }

  const OTP_AUTO = { timer: null, waitTimer: null, lastCode: "", lastTs: 0 };

  function findVerifyOtpBtn() {
    const BAD =
      /resend|cancel|back|sign|log\s*in|book|pay|register|forgot|reset|next|skip/i;
    let best = null;
    let bestScore = 0;

    document
      .querySelectorAll('button, input[type="submit"], [role="button"]')
      .forEach((el) => {
        if (el.closest("#ivacprep-root")) return;

        const txt = String(
          el.textContent || el.value || el.getAttribute("aria-label") || "",
        ).trim();
        if (!txt || txt.length > 40) return;
        if (BAD.test(txt)) return;
        if (!/verify/i.test(txt)) return;
        if (!visibleEl(el)) return;

        let s = 1;
        if (/verify\s*otp/i.test(txt)) s += 6;
        if (
          el.tagName === "BUTTON" ||
          (el.type || "").toLowerCase() === "submit"
        )
          s += 3;
        if (el.closest("form")) s += 1;

        if (s > bestScore) {
          bestScore = s;
          best = el;
        }
      });

    return best;
  }

  function btnEnabled(el) {
    return el && !el.disabled && el.getAttribute("aria-disabled") !== "true";
  }

  function cancelOtpAuto(silent) {
    if (OTP_AUTO.timer) {
      clearTimeout(OTP_AUTO.timer);
      OTP_AUTO.timer = null;
    }

    if (OTP_AUTO.waitTimer) {
      clearTimeout(OTP_AUTO.waitTimer);
      OTP_AUTO.waitTimer = null;
    }

    if (!silent) {
      fillBtn.textContent = "⚡ Fill into IVAC form";
      fillBtn.style.background = "";
      fillHint.textContent = "Auto OTP cancelled.";
    }
  }

  function clickVerifyWhenReady(entry, code) {
    fillBtn.textContent = "✓ OTP filled — waiting for Verify…";
    fillBtn.style.background = "linear-gradient(90deg,#B8860B,#FFC53D)";
    fillHint.textContent =
      "Auto OTP: Verify OTP will be clicked once ready. Esc cancels.";

    let tries = 0;

    const step = () => {
      OTP_AUTO.waitTimer = null;
      if (!state.autoOtp) return;

      const btn = findVerifyOtpBtn();

      if (btn && btnEnabled(btn) && cfReady()) {
        try {
          btn.click();
          fillBtn.textContent = "✓ Verify OTP clicked";
          fillBtn.style.background = "linear-gradient(90deg,#009A6B,#00875E)";
          fillHint.textContent = "Verification submitted.";

          if (entry) {
            entry.otp = "";
            refOtp.value = "";
            save();
          }
        } catch (e) {
          fillBtn.textContent = "⚠ Click failed — press Verify OTP manually";
          fillBtn.style.background = "linear-gradient(90deg,#B3323F,#DE3A50)";
        }

        resetFillBtnLater(4000);
        return;
      }

      if (++tries >= 20) {
        fillBtn.textContent = "⚠ Verify not ready — click Verify OTP manually";
        fillBtn.style.background = "linear-gradient(90deg,#B3323F,#DE3A50)";
        fillHint.textContent = "Verify OTP button stayed disabled.";
        resetFillBtnLater(4000);
        return;
      }

      OTP_AUTO.waitTimer = setTimeout(step, 250);
    };

    OTP_AUTO.waitTimer = setTimeout(step, 250);
  }

  function runAutoOtp() {
    OTP_AUTO.timer = null;

    if (!state.autoOtp || !state.activeId) return;

    const entry = activeEntry();
    if (!entry) return;

    const code = (entry.otp || "").replace(/\D/g, "");
    if (!/^\d{6}$/.test(code)) return;
    if (!onOtpPageNow()) return;
    if (code === OTP_AUTO.lastCode && Date.now() - OTP_AUTO.lastTs < 60000)
      return;

    const n = fillOtp(code);

    if (n > 0) {
      OTP_AUTO.lastCode = code;
      OTP_AUTO.lastTs = Date.now();
      clickVerifyWhenReady(entry, code);
    } else {
      fillBtn.textContent = "⚠ No OTP field found";
      resetFillBtnLater(3000);
    }
  }

  refOtp.addEventListener("input", () => {
    if (OTP_AUTO.timer) {
      clearTimeout(OTP_AUTO.timer);
      OTP_AUTO.timer = null;
    }

    if (!state.autoOtp) return;

    const v = (refOtp.value || "").replace(/\D/g, "");
    if (v.length === 6 && onOtpPageNow()) {
      OTP_AUTO.timer = setTimeout(runAutoOtp, 350);
    }
  });

  /* =============================================================================
   * SECTION 6.5: OTP PAGE PHONE BANNER  (NEW v4.15.0)
   * Shows the active file's phone number ABOVE the OTP boxes on the
   * "Verify OTP" page — exactly in the strip between the subtitle text
   * and the OTP card (the red-boxed area).
   * ============================================================================= */
  const PHONE_BANNER_ID = "ivacprep-phonebanner";

  function otpPageActive() {
    return /otp/i.test(location.pathname) || otpInputs().length > 0;
  }

  function findOtpAnchor() {
    // 1) The subtitle paragraph: "Your data is secure with us…"
    const leaves = Array.from(document.querySelectorAll("p, div, span"));
    const sub = leaves.find(
      (el) =>
        !el.closest("#ivacprep-root") &&
        el.children.length === 0 &&
        /your data is secure with us|by signing in/i.test(
          String(el.textContent || ""),
        ),
    );
    if (sub) return { target: sub, where: "afterend" };

    // 2) The "Verify OTP" heading
    const head = Array.from(document.querySelectorAll("h1,h2,h3,h4")).find(
      (el) =>
        !el.closest("#ivacprep-root") &&
        /verify\s*otp/i.test(String(el.textContent || "")),
    );
    if (head) return { target: head, where: "afterend" };

    // 3) Fallback: the card that wraps the OTP boxes (insert before it)
    const boxes = otpInputs();
    if (boxes.length) {
      let card = boxes[0].parentElement;
      let guard = 0;
      while (card && guard++ < 8 && card !== document.body) {
        const inside = card.querySelectorAll("input").length;
        if (inside >= boxes.length && inside <= boxes.length + 2) break;
        card = card.parentElement;
      }
      if (card && card !== document.body)
        return { target: card, where: "beforebegin" };
    }

    return null;
  }

  function ensurePhoneBanner() {
    const entry = activeEntry();
    const phone = (
      entry && entry.phone ? entry.phone : refPhone.value || ""
    ).trim();
    let banner = document.getElementById(PHONE_BANNER_ID);

    // Not on OTP page or no phone → remove banner
    if (!otpPageActive() || !phone) {
      if (banner) banner.remove();
      return;
    }

    const anchor = findOtpAnchor();
    if (!anchor) return;

    if (!banner) {
      banner = document.createElement("div");
      banner.id = PHONE_BANNER_ID;
      banner.style.cssText =
        "display:flex;align-items:center;gap:.55em;background:#FFF7ED;border:2px solid #FF671F;" +
        "color:#7C2D12;border-radius:10px;padding:.6em .9em;margin:.6em 0;" +
        "font:700 14px/1.3 system-ui,sans-serif;box-shadow:0 4px 14px rgba(255,103,31,.25);";
    }

    const label =
      "📞 OTP phone: " + phone + "  ·  " + (entry ? entry.bgdName : "—");
    if (banner.textContent !== label) banner.textContent = label;

    const inPlace =
      (anchor.where === "afterend" &&
        banner.previousElementSibling === anchor.target) ||
      (anchor.where === "beforebegin" &&
        banner.nextElementSibling === anchor.target);

    if (!inPlace || !banner.isConnected) {
      if (anchor.where === "afterend")
        anchor.target.insertAdjacentElement("afterend", banner);
      else anchor.target.insertAdjacentElement("beforebegin", banner);
    }
  }

  /* =============================================================================
   * SECTION 7: HOME PAGE LOGIC
   * ============================================================================= */
  const APPT_AUTO = { timer: null };
  const APPT_COOLDOWN_MS = 300000;

  function onHomePage() {
    const p = location.pathname.replace(/\/+$/, "") || "/";
    return p === "/" || p === "/home" || p === "/index.html";
  }

  function findTakeApptBtn() {
    const BAD = /payment|status|profile|logout|sign|feedback|video|question/i;
    let best = null;
    let bestScore = 0;

    document.querySelectorAll('a, button, [role="button"]').forEach((el) => {
      if (el.closest("#ivacprep-root")) return;
      if (!visibleEl(el)) return;

      const txt = String(
        el.textContent || el.getAttribute("aria-label") || "",
      ).trim();
      if (!txt || txt.length > 60) return;
      if (!/take\s+your\s+appointment/i.test(txt)) return;
      if (BAD.test(txt)) return;

      let s = 1;
      if (/^take\s+your\s+appointment$/i.test(txt)) s += 6;
      if (/appointment/i.test(el.getAttribute("href") || "")) s += 3;
      if (el.tagName === "A") s += 1;

      if (s > bestScore) {
        bestScore = s;
        best = el;
      }
    });

    return best;
  }

  function cancelApptAuto(silent) {
    if (APPT_AUTO.timer) {
      clearInterval(APPT_AUTO.timer);
      APPT_AUTO.timer = null;
    }

    if (!silent) {
      fillBtn.textContent = "⚡ Fill into IVAC form";
      fillBtn.style.background = "";
      fillHint.textContent = "Auto appointment cancelled.";
    }
  }

  function armAutoAppt() {
    if (!state.autoAppt || !onHomePage()) return;

    try {
      const ts = +sessionStorage.getItem("ip.apptTs") || 0;
      if (Date.now() - ts < APPT_COOLDOWN_MS) return;
    } catch (e) {}

    cancelApptAuto(true);

    const start = Date.now();
    const MAX = 15000;

    fillBtn.style.background = "linear-gradient(90deg,#B8860B,#FFC53D)";
    fillHint.textContent = "Auto Appointment: opening booking flow.";

    APPT_AUTO.timer = setInterval(() => {
      if (!state.autoAppt || !onHomePage()) {
        cancelApptAuto(true);
        resetFillBtnLater(100);
        return;
      }

      const el = Date.now() - start;
      const btn = findTakeApptBtn();

      if (!btn) {
        if (el > MAX) {
          cancelApptAuto(true);
          fillBtn.textContent = "⚠ Button not found";
          fillBtn.style.background = "linear-gradient(90deg,#B3323F,#DE3A50)";
          resetFillBtnLater(4000);
        } else {
          fillBtn.textContent = "🎯 Waiting for page…";
        }
        return;
      }

      clearInterval(APPT_AUTO.timer);
      APPT_AUTO.timer = null;

      try {
        try {
          sessionStorage.setItem("ip.apptTs", String(Date.now()));
        } catch (e) {}
        btn.click();

        fillBtn.textContent = "✓ Take Your Appointment clicked";
        fillBtn.style.background = "linear-gradient(90deg,#009A6B,#00875E)";
        fillHint.textContent = "Next steps automatic while Appt is ON.";
      } catch (e) {
        fillBtn.textContent = "⚠ Click failed";
        fillBtn.style.background = "linear-gradient(90deg,#B3323F,#DE3A50)";
      }

      resetFillBtnLater(4000);
    }, 250);
  }

  /* =============================================================================
   * SECTION 8: NOTICE PAGE LOGIC
   * ============================================================================= */
  const NOTICE_AUTO = { timer: null };
  const NOTICE_COOLDOWN_MS = 60000;

  function onNoticePage() {
    const p = location.pathname.replace(/\/+$/, "") || "/";
    return p === "/appointment/notice";
  }

  function findNextStepBtn() {
    const BAD =
      /pay|payment|status|profile|logout|sign|log\s*in|feedback|video|question|cancel|back|previous|skip|resend|verify|otp/i;
    let best = null;
    let bestScore = 0;

    document
      .querySelectorAll('button, a, [role="button"], input[type="submit"]')
      .forEach((el) => {
        if (el.closest("#ivacprep-root")) return;

        const txt = String(
          el.textContent || el.value || el.getAttribute("aria-label") || "",
        ).trim();
        if (!txt || txt.length > 60) return;

        const cleanTxt = txt.replace(/\s+/g, " ").trim();
        const isNextStep = /next\s*step/i.test(txt);
        const isSaveContinue = /save\s*&?\s*continue/i.test(txt);
        const isJustConfirm = /^confirm$/i.test(cleanTxt);

        if (!isNextStep && !isSaveContinue && !isJustConfirm) return;
        if (BAD.test(txt)) return;
        if (!visibleEl(el)) return;

        let s = 1;
        if (isNextStep) s += 6;
        if (isSaveContinue) s += 6;
        if (isJustConfirm) s += 5;

        if (
          el.tagName === "BUTTON" ||
          (el.type || "").toLowerCase() === "submit"
        )
          s += 3;
        if (el.closest("form")) s += 1;
        if (el.querySelector("svg.lucide-arrow-right")) s += 4;

        if (s > bestScore) {
          bestScore = s;
          best = el;
        }
      });

    return best;
  }

  function cancelNoticeAuto(silent) {
    if (NOTICE_AUTO.timer) {
      clearInterval(NOTICE_AUTO.timer);
      NOTICE_AUTO.timer = null;
    }

    if (!silent) {
      fillBtn.textContent = "⚡ Fill into IVAC form";
      fillBtn.style.background = "";
      fillHint.textContent = "Auto Next Step cancelled.";
    }
  }

  function armNoticeAuto() {
    if (!state.autoAppt || !onNoticePage()) return;

    try {
      const ts = +sessionStorage.getItem("ip.noticeTs") || 0;
      if (Date.now() - ts < NOTICE_COOLDOWN_MS) return;
    } catch (e) {}

    cancelNoticeAuto(true);

    const start = Date.now();
    const MAX = 15000;

    fillBtn.style.background = "linear-gradient(90deg,#B8860B,#FFC53D)";
    fillHint.textContent = "Auto Next Step: clicks after Cloudflare.";

    NOTICE_AUTO.timer = setInterval(() => {
      if (!state.autoAppt || !onNoticePage()) {
        cancelNoticeAuto(true);
        resetFillBtnLater(100);
        return;
      }

      const el = Date.now() - start;
      const btn = findNextStepBtn();

      if (!btn || !btnEnabled(btn) || !cfReady()) {
        if (el > MAX) {
          cancelNoticeAuto(true);
          fillBtn.textContent = "⚠ Next Step not ready";
          fillBtn.style.background = "linear-gradient(90deg,#B3323F,#DE3A50)";
          resetFillBtnLater(4000);
        } else {
          fillBtn.textContent = "📄 Waiting for Next Step / Cloudflare…";
        }
        return;
      }

      clearInterval(NOTICE_AUTO.timer);
      NOTICE_AUTO.timer = null;

      try {
        try {
          sessionStorage.setItem("ip.noticeTs", String(Date.now()));
        } catch (e) {}
        btn.click();

        fillBtn.textContent = "✓ Next Step clicked";
        fillBtn.style.background = "linear-gradient(90deg,#009A6B,#00875E)";
        fillHint.textContent = "Next: file-upload page.";
      } catch (e) {
        fillBtn.textContent = "⚠ Click failed";
        fillBtn.style.background = "linear-gradient(90deg,#B3323F,#DE3A50)";
      }

      resetFillBtnLater(4000);
    }, 250);
  }

  /* =============================================================================
   * SECTION 9: LOGIN PAGE / CLOUDFLARE AUTO SIGN-IN
   * ============================================================================= */
  const AUTO = { armed: false, timer: null, deadline: 0, tries: 0 };
  const CF_WAIT_MS = 120000;
  const CF_POLL_MS = 400;

  function cfWidgetPresent() {
    try {
      return !!document.querySelector(
        'iframe[src*="challenges.cloudflare.com"], .cf-turnstile, #cf-turnstile, ' +
          '[id^="cf-chl-widget"], .cf-turnstile-wrapper, [data-sitekey], ' +
          'iframe[src*="recaptcha"], .g-recaptcha',
      );
    } catch (e) {
      return false;
    }
  }

  function cfTokenPresent() {
    const sels = [
      'input[name="cf-turnstile-response"]',
      'textarea[name="cf-turnstile-response"]',
      'input[name="g-recaptcha-response"]',
      'textarea[name="g-recaptcha-response"]',
      'input[name="cf-chl-widget-response"]',
      'textarea[name="cf_challenge_response"]',
    ];

    for (const s of sels) {
      try {
        const els = document.querySelectorAll(s);
        for (const el of els) {
          if (el && typeof el.value === "string" && el.value.trim().length > 20)
            return true;
        }
      } catch (e) {}
    }

    return false;
  }

  function cfReady() {
    return !cfWidgetPresent() || cfTokenPresent();
  }

  function findSignInBtn() {
    const BAD =
      /otp|verify|verification|confirm|book|appointment|pay|payment|register|sign\s*up|forgot|reset|resend|cancel|back|next\s*step/i;
    const GOOD = /sign\s*in\s*now|sign\s*in|signin|log\s*in|login/i;

    let best = null;
    let bestScore = 0;

    document
      .querySelectorAll('button, input[type="submit"], [role="button"], a')
      .forEach((el) => {
        if (el.closest("#ivacprep-root")) return;
        if (!visibleEl(el)) return;

        const txt = String(
          el.textContent || el.value || el.getAttribute("aria-label") || "",
        ).trim();
        if (!txt || txt.length > 60) return;
        if (BAD.test(txt)) return;
        if (!GOOD.test(txt)) return;

        let s = 1;
        if (/sign\s*in\s*now/i.test(txt)) s += 6;
        if (
          el.tagName === "BUTTON" ||
          (el.type || "").toLowerCase() === "submit"
        )
          s += 3;
        if (el.closest("form")) s += 1;

        if (s > bestScore) {
          bestScore = s;
          best = el;
        }
      });

    return best;
  }

  function cancelAuto(silent) {
    AUTO.armed = false;

    if (AUTO.timer) {
      clearTimeout(AUTO.timer);
      AUTO.timer = null;
    }

    fillBtn.classList.remove("waiting");

    if (!silent) {
      fillBtn.textContent = "⚡ Fill into IVAC form";
      fillBtn.style.background = "";
      fillHint.textContent = "Auto sign-in cancelled.";
    }
  }

  function armAutoSignIn() {
    cancelAuto(true);

    AUTO.armed = true;
    AUTO.tries = 0;
    AUTO.deadline = Date.now() + CF_WAIT_MS;

    fillBtn.classList.add("waiting");
    fillBtn.textContent = "⏳ Waiting for Cloudflare…";
    fillHint.textContent =
      "Solve Cloudflare. Sign In will be clicked automatically. Esc cancels.";

    const step = () => {
      if (!AUTO.armed) return;

      if (Date.now() > AUTO.deadline) {
        cancelAuto(true);
        fillBtn.textContent = "⚠ Timed out — click Sign In manually";
        fillBtn.style.background = "linear-gradient(90deg,#B3323F,#DE3A50)";
        fillHint.textContent = "Cloudflare did not verify within 2 minutes.";
        resetFillBtnLater(4000);
        return;
      }

      const btn = findSignInBtn();

      if (!btn) {
        AUTO.timer = setTimeout(step, CF_POLL_MS);
        return;
      }

      if (!cfReady()) {
        AUTO.tries++;
        fillBtn.textContent =
          "⏳ Waiting for Cloudflare… " +
          Math.max(0, Math.ceil((AUTO.deadline - Date.now()) / 1000)) +
          "s";
        AUTO.timer = setTimeout(step, CF_POLL_MS);
        return;
      }

      AUTO.armed = false;
      AUTO.timer = null;
      fillBtn.classList.remove("waiting");

      try {
        btn.click();
        fillBtn.textContent = "✓ Sign In clicked";
        fillBtn.style.background = "linear-gradient(90deg,#009A6B,#00875E)";
        fillHint.textContent = "When OTP arrives, type it into the panel.";
      } catch (e) {
        fillBtn.textContent = "⚠ Click failed — press Sign In manually";
        fillBtn.style.background = "linear-gradient(90deg,#B3323F,#DE3A50)";
      }

      resetFillBtnLater(4000);
    };

    AUTO.timer = setTimeout(step, 200);
  }

  /* =============================================================================
   * SECTION 10: FILE UPLOAD PAGE LOGIC
   * ============================================================================= */
  const UPLOAD_AUTO = { timer: null, waitTimer: null };
  const UPLOAD_CF_WAIT_MS = 120000;
  const UPLOAD_ATTEMPTS = [
    { kind: "set", idx: 0 },
    { kind: "drop", idx: 0 },
    { kind: "set", idx: 1 },
    { kind: "drop", idx: 1 },
  ];

  function onFileUploadPage() {
    const p = location.pathname.replace(/\/+$/, "") || "/";
    return p === "/appointment/file-upload";
  }

  function dataURLToFile(dataURL, name, mime) {
    const comma = String(dataURL || "").indexOf(",");
    const b64 = String(dataURL || "").slice(comma + 1);
    const bin = atob(b64);
    const bytes = new Uint8Array(bin.length);

    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);

    return new File([bytes], name, { type: mime || "application/pdf" });
  }

  function siteFileInputs() {
    return Array.from(document.querySelectorAll('input[type="file"]'))
      .filter(
        (i) => !i.closest("#ivacprep-root") && i.isConnected && !i.disabled,
      )
      .filter((i) => {
        const a = (i.getAttribute("accept") || "").toLowerCase();
        return !a || /pdf/.test(a);
      });
  }

  function injectFileIntoSite(input, file) {
    try {
      const dt = new DataTransfer();
      dt.items.add(file);

      try {
        const desc = Object.getOwnPropertyDescriptor(
          HTMLInputElement.prototype,
          "files",
        );
        if (desc && desc.set) desc.set.call(input, dt.files);
        else input.files = dt.files;
      } catch (e) {
        input.files = dt.files;
      }

      input.dispatchEvent(new Event("input", { bubbles: true }));
      input.dispatchEvent(new Event("change", { bubbles: true }));

      return true;
    } catch (e) {
      return false;
    }
  }

  function findDropZone(input) {
    let el = input;

    for (let i = 0; i < 6 && el; i++) {
      el = el.parentElement;
      if (!el) break;

      const cls = String(el.className || "");
      if (/drop|upload|dashed/i.test(cls) || el.tagName === "LABEL") return el;
    }

    return (
      (input && (input.closest("label") || input.parentElement)) ||
      document.querySelector('[class*="drop" i],[class*="upload" i]')
    );
  }

  function fireDrop(zone, file) {
    try {
      const dt = new DataTransfer();
      dt.items.add(file);

      ["dragenter", "dragover", "drop"].forEach((t) => {
        let ev;
        try {
          ev = new DragEvent(t, {
            bubbles: true,
            cancelable: true,
            dataTransfer: dt,
          });
        } catch (e) {
          ev = new Event(t, { bubbles: true, cancelable: true });
          try {
            ev.dataTransfer = dt;
          } catch (e2) {}
        }
        zone.dispatchEvent(ev);
      });
    } catch (e) {}
  }

  function findModalConfirmBtn() {
    let dialogs = Array.from(
      document.querySelectorAll(
        '[role="dialog"], [role="alertdialog"], .modal, [class*="modal"]',
      ),
    );
    dialogs = dialogs.filter((d) => !d.closest("#ivacprep-root"));

    const searchAreas = dialogs.length ? dialogs : [document.body];

    for (const area of searchAreas) {
      const btns = Array.from(area.querySelectorAll('button, [role="button"]'));

      let best = null;
      let bestScore = 0;

      for (const b of btns) {
        if (b.closest("#ivacprep-root")) continue;
        if (!visibleEl(b) || !btnEnabled(b)) continue;

        const txt = String(b.textContent || "").trim();
        const cleanTxt = txt.replace(/\s+/g, " ").trim();

        let s = 0;
        if (/^confirm$/i.test(cleanTxt)) s += 10;
        if (/save\s*&?\s*continue/i.test(txt)) s += 10;
        if (
          /confirm to continue|confirm to proceed|proceed to uploading/i.test(
            txt,
          )
        )
          s += 8;
        if (/confirm\s+all/i.test(txt)) s += 6;

        if (s > 0) {
          if (b.querySelector("svg.lucide-arrow-right")) s += 4;
          if (b.className.includes("bg-[#FF671F]")) s += 3;

          if (s > bestScore) {
            bestScore = s;
            best = b;
          }
        }
      }

      if (best) return best;
    }

    return null;
  }

  function findConfirmInfoBtn() {
    const BAD =
      /pay|payment|logout|sign|log\s*in|profile|status|feedback|cancel|back|previous|skip|delete|remove|reupload|edit|resend|otp/i;

    let best = null;
    let bestScore = 0;

    document
      .querySelectorAll('button, [role="button"], input[type="submit"]')
      .forEach((el) => {
        if (el.closest("#ivacprep-root")) return;

        const txt = String(
          el.textContent || el.value || el.getAttribute("aria-label") || "",
        ).trim();
        if (!txt || txt.length > 80) return;

        const cleanTxt = txt.replace(/\s+/g, " ").trim();
        const isConfirmInfo =
          /confirm/i.test(txt) && /information|info|details/i.test(txt);
        const isSaveContinue = /save\s*&?\s*continue/i.test(txt);
        const isJustConfirm = /^confirm$/i.test(cleanTxt);
        const isConfirmAll = /confirm\s+all/i.test(txt);

        if (
          !isConfirmInfo &&
          !isSaveContinue &&
          !isJustConfirm &&
          !isConfirmAll
        )
          return;

        if (BAD.test(txt)) return;
        if (!visibleEl(el)) return;

        let s = 1;
        if (isConfirmInfo) s += 4;
        if (isSaveContinue) s += 6;
        if (isJustConfirm) s += 5;
        if (isConfirmAll) s += 4;

        if (
          el.tagName === "BUTTON" ||
          (el.type || "").toLowerCase() === "submit"
        )
          s += 2;
        if (el.closest("form")) s += 1;

        if (el.querySelector("svg.lucide-arrow-right")) s += 4;
        if (el.className.includes("bg-[#FF671F]")) s += 3;

        if (s > bestScore) {
          bestScore = s;
          best = el;
        }
      });

    return best;
  }

  function siteMainText() {
    try {
      const m = document.querySelector("main");
      return m ? m.textContent || "" : "";
    } catch (e) {
      return "";
    }
  }

  function uploadRegistered(entry) {
    try {
      const btn = findConfirmInfoBtn();
      if (btn && btnEnabled(btn)) return true;

      const t = siteMainText();
      if (/Total number of applicants:\s*[1-9]/i.test(t)) return true;

      if (entry) {
        const low = t.toLowerCase();
        if (entry.filename && low.includes(entry.filename.toLowerCase()))
          return true;
        if (low.includes(entry.bgdName.toLowerCase() + ".pdf")) return true;
      }

      if (/uploading|processing|uploaded successfully/i.test(t)) return true;
    } catch (e) {}

    return false;
  }

  function markUploadDone(entry) {
    try {
      sessionStorage.setItem("ip.uploadTs", String(Date.now()));
      if (entry) sessionStorage.setItem("ip.upDone." + entry.id, "1");
    } catch (e) {}
  }

  function cancelUploadAuto(silent) {
    if (UPLOAD_AUTO.timer) {
      clearInterval(UPLOAD_AUTO.timer);
      UPLOAD_AUTO.timer = null;
    }

    if (UPLOAD_AUTO.waitTimer) {
      clearTimeout(UPLOAD_AUTO.waitTimer);
      UPLOAD_AUTO.waitTimer = null;
    }

    if (!silent) {
      fillBtn.textContent = "⚡ Fill into IVAC form";
      fillBtn.style.background = "";
      fillHint.textContent = "Auto upload/confirm cancelled.";
    }
  }

  function clickConfirmWhenReady(entry) {
    fillBtn.textContent = "✓ PDF sent — waiting for Confirm…";
    fillBtn.style.background = "linear-gradient(90deg,#B8860B,#FFC53D)";
    fillHint.textContent = "Confirm will be clicked when ready. Esc cancels.";

    const deadline = Date.now() + UPLOAD_CF_WAIT_MS;

    const step = () => {
      UPLOAD_AUTO.waitTimer = null;

      if (!onFileUploadPage()) {
        resetFillBtnLater(100);
        return;
      }

      const mc = findModalConfirmBtn();
      if (mc) {
        try {
          mc.click();
        } catch (e) {}
      }

      const btn = findConfirmInfoBtn();
      const ready = btn && btnEnabled(btn);

      if (ready && cfReady()) {
        try {
          markUploadDone(entry);
          btn.click();

          fillBtn.textContent = "✓ Confirm clicked — next page";
          fillBtn.style.background = "linear-gradient(90deg,#009A6B,#00875E)";
          fillHint.textContent = "Information confirmed.";
        } catch (e) {
          fillBtn.textContent = "⚠ Click failed — press Confirm yourself";
          fillBtn.style.background = "linear-gradient(90deg,#B3323F,#DE3A50)";
        }

        resetFillBtnLater(4000);
        return;
      }

      if (Date.now() > deadline) {
        fillBtn.textContent = "⚠ Not ready in time";
        fillBtn.style.background = "linear-gradient(90deg,#B3323F,#DE3A50)";
        fillHint.textContent = "Cloudflare or Confirm button stayed pending.";
        resetFillBtnLater(5000);
        return;
      }

      fillBtn.textContent =
        ready && !cfReady()
          ? "⏳ Waiting for Cloudflare… " +
            Math.max(0, Math.ceil((deadline - Date.now()) / 1000)) +
            "s"
          : "📤 Waiting for Confirm button…";

      UPLOAD_AUTO.waitTimer = setTimeout(step, 250);
    };

    UPLOAD_AUTO.waitTimer = setTimeout(step, 250);
  }

  function startUploadRunner(graceMs) {
    cancelUploadAuto(true);

    const start = Date.now();
    const GRACE = graceMs || 0;
    const MAX_FIND = 20000;
    const MAX_CONFIRM = 30000;
    const ATTEMPT_WINDOW = 2500;
    const CF_DEADLINE = start + UPLOAD_CF_WAIT_MS;
    const HARD_DEADLINE = start + 180000;

    let injected = false;
    let injectedAt = 0;
    let file = null;
    let attempt = -1;
    let attemptAt = 0;

    fillBtn.style.background = "linear-gradient(90deg,#B8860B,#FFC53D)";
    fillHint.textContent =
      "Auto Upload: closes popup, waits Cloudflare, uploads BGD PDF, clicks Confirm.";

    const fail = (msg) => {
      cancelUploadAuto(true);
      fillBtn.textContent = "⚠ " + msg;
      fillBtn.style.background = "linear-gradient(90deg,#B3323F,#DE3A50)";
      fillHint.textContent = msg;
      resetFillBtnLater(5000);
    };

    const runAttempt = (i, inputs) => {
      const a = UPLOAD_ATTEMPTS[i];
      const inp = inputs[a.idx];
      if (!inp) return false;

      if (a.kind === "set") return injectFileIntoSite(inp, file);

      const zone = findDropZone(inp);
      if (zone) {
        fireDrop(zone, file);
        return true;
      }

      return injectFileIntoSite(inp, file);
    };

    UPLOAD_AUTO.timer = setInterval(() => {
      if (!state.autoAppt || !onFileUploadPage()) {
        cancelUploadAuto(true);
        resetFillBtnLater(100);
        return;
      }

      const now = Date.now();
      const el = now - start;

      if (now > HARD_DEADLINE) {
        fail("Timed out — finish this step manually");
        return;
      }

      if (el < GRACE) return;

      const mc = findModalConfirmBtn();
      if (mc) {
        try {
          mc.click();
          fillBtn.textContent = "✓ Popup closed — continuing…";
        } catch (e) {}
        return;
      }

      if (!cfReady()) {
        if (now > CF_DEADLINE) {
          fail("Cloudflare not verified in 2 min");
        } else {
          fillBtn.textContent =
            "⏳ Waiting for Cloudflare… " +
            Math.max(0, Math.ceil((CF_DEADLINE - now) / 1000)) +
            "s";
        }
        return;
      }

      const entry = activeEntry();
      if (!entry) {
        fail("Select a BGD file in the panel first");
        return;
      }

      if (!injected) {
        const cbtn = findConfirmInfoBtn();
        const inputs = siteFileInputs();
        const already = inputs.some((i) => i.files && i.files.length);

        let doneFlag = false;
        try {
          doneFlag = !!sessionStorage.getItem("ip.upDone." + entry.id);
        } catch (e) {}

        if (
          (cbtn && btnEnabled(cbtn)) ||
          already ||
          doneFlag ||
          uploadRegistered(entry)
        ) {
          injected = true;
          injectedAt = now;
          fillBtn.textContent = "✓ File already present — waiting for Confirm…";
          return;
        }

        if (!entry.fileData) {
          fail("No stored PDF (📎) — re-add the PDF");
          return;
        }

        if (!inputs.length) {
          if (el > MAX_FIND) fail("Upload field not found");
          else fillBtn.textContent = "📤 Waiting for upload field…";
          return;
        }

        if (!file) {
          try {
            file = dataURLToFile(
              entry.fileData,
              entry.filename || entry.bgdName + ".pdf",
              entry.fileMime || "application/pdf",
            );
          } catch (e) {
            fail("File decode failed — re-add PDF");
            return;
          }
        }

        if (uploadRegistered(entry)) {
          injected = true;
          injectedAt = now;
          markUploadDone(entry);
          fillBtn.textContent = "✓ PDF accepted — waiting for Confirm…";
          return;
        }

        if (attempt === -1 || now - attemptAt > ATTEMPT_WINDOW) {
          attempt++;
          attemptAt = now;

          if (attempt >= UPLOAD_ATTEMPTS.length) {
            fail(
              "Site did not accept PDF after " +
                UPLOAD_ATTEMPTS.length +
                " tries",
            );
            return;
          }

          const ok = runAttempt(attempt, inputs);
          fillBtn.textContent =
            "📤 Upload try " +
            (attempt + 1) +
            "/" +
            UPLOAD_ATTEMPTS.length +
            (ok ? " sent…" : " failed…");
          return;
        }

        fillBtn.textContent =
          "📤 Upload try " +
          (attempt + 1) +
          "/" +
          UPLOAD_ATTEMPTS.length +
          " — checking…";
        return;
      }

      const btn = findConfirmInfoBtn();

      if (btn && btnEnabled(btn)) {
        clearInterval(UPLOAD_AUTO.timer);
        UPLOAD_AUTO.timer = null;

        try {
          markUploadDone(entry);
          btn.click();

          fillBtn.textContent = "✓ Confirm clicked — next page";
          fillBtn.style.background = "linear-gradient(90deg,#009A6B,#00875E)";
          fillHint.textContent = "Information confirmed.";
        } catch (e) {
          fillBtn.textContent = "⚠ Click failed — press Confirm yourself";
          fillBtn.style.background = "linear-gradient(90deg,#B3323F,#DE3A50)";
        }

        resetFillBtnLater(4000);
        return;
      }

      if (now - injectedAt > MAX_CONFIRM) {
        fail("Confirm not ready — check PDF size and click Confirm yourself");
        return;
      }

      fillBtn.textContent = "📤 Waiting for Confirm button…";
    }, 250);
  }

  function armUploadAuto() {
    if (!state.autoAppt || !onFileUploadPage()) return;
    startUploadRunner(0);
  }

  let strayModalLast = 0;

  function watchStrayModal() {
    try {
      if (!state.autoAppt || !onFileUploadPage()) return;
      if (UPLOAD_AUTO.timer) return;

      const mc = findModalConfirmBtn();
      if (!mc) return;

      if (Date.now() - strayModalLast < 1200) return;
      strayModalLast = Date.now();

      mc.click();

      fillBtn.textContent = "✓ Popup closed — resuming…";
      fillBtn.style.background = "linear-gradient(90deg,#009A6B,#00875E)";
      resetFillBtnLater(2500);

      startUploadRunner(0);
    } catch (e) {}
  }

  /* =============================================================================
   * SECTION 10.5: MISSION PAGE LOGIC
   * ============================================================================= */
  const MISSION_AUTO = {
    timer: null,
    phase: "idle",
    pickedAt: 0,
    validateAt: 0,
    centerLabel: "",
  };
  const MISSION_COOLDOWN_MS = 60000;
  const MISSION_VALIDATE_MS = 3000;

  function onMissionPage() {
    const p = location.pathname.replace(/\/+$/, "") || "/";
    return p === "/appointment/mission";
  }

  function normCenter(s) {
    return String(s || "")
      .toUpperCase()
      .replace(/\bIVAC\b/g, "")
      .replace(/[^A-Z0-9]/g, "");
  }

  function missionValue() {
    const btns = Array.from(document.querySelectorAll("button"))
      .filter((b) => !b.closest("#ivacprep-root"))
      .filter((b) =>
        /select\s+a?\s*mission/i.test(String(b.textContent || "")),
      );

    for (const b of btns) {
      const spans = b.querySelectorAll("span");
      if (spans.length >= 2) {
        const v = String(spans[spans.length - 1].textContent || "").trim();
        if (v && !/select/i.test(v)) return v;
      }
    }

    return "";
  }

  function findCenterDropdownBtn() {
    let best = null;

    document.querySelectorAll("button").forEach((el) => {
      if (el.closest("#ivacprep-root")) return;
      if (!/select\s+your\s+ivac\s+center/i.test(String(el.textContent || "")))
        return;
      if (!visibleEl(el)) return;
      best = el;
    });

    return best;
  }

  function centerValue(btn) {
    if (!btn) return "";

    const spans = btn.querySelectorAll("span");
    if (spans.length >= 2) {
      const v = String(spans[spans.length - 1].textContent || "").trim();
      if (v && !/^select\b/i.test(v)) return v;
    }

    return "";
  }

  function centerOptions(trigger) {
    const wrap =
      (trigger && (trigger.closest("div.relative") || trigger.parentElement)) ||
      document;
    let opts = Array.from(
      wrap.querySelectorAll(
        'div.absolute button, [role="option"], [role="listbox"] button',
      ),
    );

    if (!opts.length) {
      opts = Array.from(
        document.querySelectorAll('div.absolute.z-50 button, [role="option"]'),
      );
    }

    return opts
      .filter((b) => !b.closest("#ivacprep-root"))
      .filter((b) => b !== trigger)
      .filter((b) => String(b.textContent || "").trim())
      .filter(visibleEl);
  }

  function findConfirmMissionBtn() {
    let best = null;
    let bestScore = 0;

    document
      .querySelectorAll('button, [role="button"], input[type="submit"]')
      .forEach((el) => {
        if (el.closest("#ivacprep-root")) return;

        const txt = String(el.textContent || el.value || "").trim();
        const cleanTxt = txt.replace(/\s+/g, " ").trim();

        const isConfirmMission =
          /confirm\s*mission/i.test(txt) && /ivac|center/i.test(txt);
        const isSaveContinue = /save\s*&?\s*continue/i.test(txt);
        const isJustConfirm = /^confirm$/i.test(cleanTxt);

        if (!isConfirmMission && !isSaveContinue && !isJustConfirm) return;
        if (!visibleEl(el)) return;

        let s = 1;
        if (isConfirmMission) s += 5;
        if (isSaveContinue) s += 6;
        if (isJustConfirm) s += 4;

        if ((el.type || "").toLowerCase() === "submit") s += 3;
        if (el.closest("form")) s += 1;
        if (el.querySelector("svg.lucide-arrow-right")) s += 4;

        if (s > bestScore) {
          bestScore = s;
          best = el;
        }
      });

    return best;
  }

  function cancelMissionAuto(silent) {
    if (MISSION_AUTO.timer) {
      clearInterval(MISSION_AUTO.timer);
      MISSION_AUTO.timer = null;
    }

    MISSION_AUTO.phase = "idle";

    if (!silent) {
      fillBtn.textContent = "⚡ Fill into IVAC form";
      fillBtn.style.background = "";
      fillHint.textContent = "Auto mission/center cancelled.";
    }
  }

  function armMissionAuto(force) {
    if (!state.autoAppt || !onMissionPage()) return;
    if (MISSION_AUTO.timer) return;

    if (!force) {
      try {
        const ts = +sessionStorage.getItem("ip.missionTs") || 0;
        if (Date.now() - ts < MISSION_COOLDOWN_MS) return;
      } catch (e) {}
    }

    cancelMissionAuto(true);

    const start = Date.now();
    const MAX_FIND = 15000;
    const PICK_MAX = 10000;
    const CONFIRM_MAX = 15000;

    MISSION_AUTO.phase = "pick";
    MISSION_AUTO.pickedAt = 0;
    MISSION_AUTO.validateAt = 0;
    MISSION_AUTO.centerLabel = "";

    fillBtn.style.background = "linear-gradient(90deg,#B8860B,#FFC53D)";
    fillHint.textContent =
      "Auto Mission: selects exact IVAC center, waits 3s, clicks Confirm.";

    const fail = (msg) => {
      cancelMissionAuto(true);
      fillBtn.textContent = "⚠ " + msg;
      fillBtn.style.background = "linear-gradient(90deg,#B3323F,#DE3A50)";
      fillHint.textContent = msg;
      resetFillBtnLater(6000);
    };

    MISSION_AUTO.timer = setInterval(() => {
      if (!state.autoAppt || !onMissionPage()) {
        cancelMissionAuto(true);
        resetFillBtnLater(100);
        return;
      }

      const now = Date.now();

      if (!cfReady()) {
        fillBtn.textContent = "⏳ Waiting for Cloudflare…";
        return;
      }

      const mission = missionValue();

      if (!mission) {
        if (now - start > MAX_FIND) fail("Mission not pre-selected");
        else fillBtn.textContent = "🏛 Waiting for mission…";
        return;
      }

      const trigger = findCenterDropdownBtn();

      if (!trigger) {
        if (now - start > MAX_FIND) fail("IVAC center dropdown not found");
        else fillBtn.textContent = "🏛 Waiting for center dropdown…";
        return;
      }

      if (MISSION_AUTO.phase === "pick") {
        if (MISSION_AUTO.pickedAt && now - MISSION_AUTO.pickedAt > PICK_MAX) {
          fail("Center selection did not stick");
          return;
        }

        const cur = centerValue(trigger);

        if (cur && normCenter(cur) === normCenter(mission)) {
          MISSION_AUTO.centerLabel = cur;
          MISSION_AUTO.phase = "validate";
          MISSION_AUTO.validateAt = now;
          return;
        }

        const opts = centerOptions(trigger);

        if (!opts.length) {
          try {
            trigger.click();
          } catch (e) {}
          fillBtn.textContent = "🏛 Opening center dropdown…";

          if (now - start > MAX_FIND + PICK_MAX) fail("Dropdown did not open");
          return;
        }

        const exact = opts.find(
          (b) => normCenter(b.textContent) === normCenter(mission),
        );

        if (!exact) {
          fail('No exact center for "' + mission + '"');
          return;
        }

        try {
          exact.click();
        } catch (e) {}

        if (!MISSION_AUTO.pickedAt) MISSION_AUTO.pickedAt = now;

        fillBtn.textContent =
          "🏛 Picking " + String(exact.textContent || "").trim() + "…";
        return;
      }

      if (MISSION_AUTO.phase === "validate") {
        const left = MISSION_VALIDATE_MS - (now - MISSION_AUTO.validateAt);

        if (left > 0) {
          fillBtn.textContent =
            "✓ " +
            MISSION_AUTO.centerLabel +
            " — Confirm in " +
            Math.ceil(left / 1000) +
            "s";
          return;
        }

        const btn = findConfirmMissionBtn();

        if (btn && btnEnabled(btn)) {
          try {
            try {
              sessionStorage.setItem("ip.missionTs", String(Date.now()));
            } catch (e) {}
            btn.click();

            cancelMissionAuto(true);

            fillBtn.textContent = "✓ Confirm Mission & IVAC Center clicked";
            fillBtn.style.background = "linear-gradient(90deg,#009A6B,#00875E)";
            fillHint.textContent = "Mission & center confirmed.";
          } catch (e) {
            fail("Click failed — press Confirm yourself");
            return;
          }

          resetFillBtnLater(4000);
          return;
        }

        if (now - MISSION_AUTO.validateAt > MISSION_VALIDATE_MS + CONFIRM_MAX) {
          fail("Confirm button not ready");
          return;
        }

        fillBtn.textContent = "🏛 Waiting for Confirm button…";
      }
    }, 250);
  }

  /* =============================================================================
   * SECTION 11: TIME SLOT PAGE
   * ============================================================================= */
  const SLOT_AUTO = {
    timer: null,
    fireT: null,
    phase: "idle",
    round: 0,
    watchAt: 0,
    dayLabel: "",
    startedAt: 0,
  };
  const SLOT_COOLDOWN_MS = 300000;
  const SLOT_MAX_ROUNDS = 5;
  const SLOT_SETTLE = 1200;
  const SLOT_RESERVE_MAX = 20000;
  const SLOT_MAX = 8000;

  function onTimeSlotPage() {
    const p = location.pathname.replace(/\/+$/, "") || "/";
    return p === "/appointment/time-slot";
  }

  function calendarDayButtons() {
    return Array.from(document.querySelectorAll('button, [role="button"]'))
      .filter((b) => !b.closest("#ivacprep-root"))
      .filter((b) => {
        const txt = String(b.textContent || "").trim();
        return /^\d{1,2}$/.test(txt);
      })
      .filter((b) => b.isConnected)
      .filter((b) => !b.disabled && b.getAttribute("aria-disabled") !== "true")
      .filter((b) => {
        const cls = String(b.className || "");
        if (/opacity-50|cursor-not-allowed|disabled/i.test(cls)) return false;
        return true;
      })
      .filter(visibleEl);
  }

  function findContinueBookingBtn() {
    let best = null;
    let bestScore = 0;

    document
      .querySelectorAll('button, [role="button"], input[type="submit"]')
      .forEach((el) => {
        if (el.closest("#ivacprep-root")) return;

        const txt = String(el.textContent || el.value || "").trim();
        if (!txt || txt.length > 60) return;
        if (!/continue\s*booking|reserving\s*slot/i.test(txt)) return;
        if (!visibleElAny(el)) return;

        let s = 1;
        if (/continue\s*booking/i.test(txt)) s += 5;
        if (/reserving/i.test(txt)) s += 2;
        if (
          el.tagName === "BUTTON" ||
          (el.type || "").toLowerCase() === "submit"
        )
          s += 2;

        if (s > bestScore) {
          bestScore = s;
          best = el;
        }
      });

    return best;
  }

  function selectedDayNumber() {
    const els = document.querySelectorAll("p, span, div");

    for (const el of els) {
      if (el.closest("#ivacprep-root")) continue;

      const m = String(el.textContent || "")
        .trim()
        .match(/^(\d{1,2})-\d{1,2}-\d{4}$/);
      if (m) return m[1];
    }

    return "";
  }

  function flashHit(b) {
    try {
      const origOutline = b.style.outline;
      const origShadow = b.style.boxShadow;
      const origBg = b.style.backgroundColor;
      const origColor = b.style.color;
      const origOffset = b.style.outlineOffset;

      b.style.transition = "none";
      b.style.outline = "3px solid #00C285";
      b.style.outlineOffset = "2px";
      b.style.boxShadow = "0 0 18px 6px rgba(0, 194, 133, 0.85)";
      b.style.backgroundColor = "#E3FFF1";
      b.style.color = "#004638";
      b.style.zIndex = "10";
      b.style.position = "relative";

      setTimeout(() => {
        b.style.transition = "all 0.6s ease-out";
        b.style.outline = origOutline || "";
        b.style.outlineOffset = origOffset || "";
        b.style.boxShadow = origShadow || "";
        b.style.backgroundColor = origBg || "";
        b.style.color = origColor || "";

        setTimeout(() => {
          b.style.zIndex = "";
          b.style.position = "";
        }, 600);
      }, 150);
    } catch (e) {}
  }

  function burstAllActiveDays() {
    const days = calendarDayButtons();
    let n = 0;
    const hitLabels = [];

    days.forEach((b) => {
      try {
        flashHit(b);
        b.click();
        n++;
        hitLabels.push(String(b.textContent || "").trim());
      } catch (e) {}
    });

    return { count: n, labels: hitLabels };
  }

  function fireAllAttempts(onDone) {
    const days = calendarDayButtons().slice().reverse();
    let i = 0;
    let fired = 0;

    const step = () => {
      SLOT_AUTO.fireT = null;

      if (!state.autoSlot || !onTimeSlotPage()) {
        if (onDone) onDone(fired);
        return;
      }

      if (i >= days.length) {
        if (onDone) onDone(fired);
        return;
      }

      const d = days[i++];

      if (!d.isConnected || d.disabled) {
        SLOT_AUTO.fireT = setTimeout(step, 0);
        return;
      }

      try {
        flashHit(d);
        d.click();
      } catch (e) {}

      SLOT_AUTO.dayLabel = String(d.textContent || "").trim();

      SLOT_AUTO.fireT = setTimeout(() => {
        SLOT_AUTO.fireT = null;

        if (!state.autoSlot || !onTimeSlotPage()) {
          if (onDone) onDone(fired);
          return;
        }

        const c = findContinueBookingBtn();

        if (c) {
          try {
            flashHit(c);
            c.click();
            fired++;
          } catch (e) {}
        }

        SLOT_AUTO.fireT = setTimeout(step, 0);
      }, 0);
    };

    step();
  }

  function slotErrorToast() {
    try {
      const toasts = document.querySelectorAll(
        '[data-sonner-toast][data-type="error"], [data-sonner-toast][data-type="warning"]',
      );

      for (const t of toasts) {
        const txt = String(t.textContent || "");
        if (
          /slot|date|fail|unavailable|expired|try again|error|could not|unable/i.test(
            txt,
          )
        ) {
          return txt.trim().slice(0, 80);
        }
      }
    } catch (e) {}

    return null;
  }

  function cancelSlotAuto(silent) {
    if (SLOT_AUTO.timer) {
      clearInterval(SLOT_AUTO.timer);
      SLOT_AUTO.timer = null;
    }

    if (SLOT_AUTO.fireT) {
      clearTimeout(SLOT_AUTO.fireT);
      SLOT_AUTO.fireT = null;
    }

    SLOT_AUTO.phase = "idle";

    if (!silent) {
      fillBtn.textContent = "⚡ Fill into IVAC form";
      fillBtn.style.background = "";
      fillHint.textContent = "Auto slot cancelled.";
    }
  }

  function slotSuccess() {
    try {
      sessionStorage.setItem("ip.slotTs", String(Date.now()));
    } catch (e) {}

    cancelSlotAuto(true);

    fillBtn.textContent = "✓ Slot reserved — payment is yours";
    fillBtn.style.background = "linear-gradient(90deg,#009A6B,#00875E)";
    fillHint.textContent = "Date reserved. Payment remains manual.";

    resetFillBtnLater(6000);
    toast("✓ Slot reserved — payment stays manual ✓");
  }

  function armSlotAuto(graceMs, force) {
    if (!state.autoSlot || !onTimeSlotPage()) return;
    if (SLOT_AUTO.timer) return;

    if (!force) {
      try {
        const ts = +sessionStorage.getItem("ip.slotTs") || 0;
        if (Date.now() - ts < SLOT_COOLDOWN_MS) return;
      } catch (e) {}
    }

    cancelSlotAuto(true);

    const GRACE = graceMs == null ? 0 : graceMs;

    SLOT_AUTO.phase = "burst";
    SLOT_AUTO.round = 0;
    SLOT_AUTO.startedAt = Date.now();
    SLOT_AUTO.watchAt = Date.now();
    SLOT_AUTO.dayLabel = "";

    fillBtn.style.background = "linear-gradient(90deg,#B8860B,#FFC53D)";
    fillHint.textContent =
      "Auto Slot: burst-firing ALL enabled dates (disabled dates ignored).";

    const pre = findContinueBookingBtn();

    if (pre && /reserving/i.test(String(pre.textContent || ""))) {
      SLOT_AUTO.phase = "watch";
      SLOT_AUTO.watchAt = Date.now();
      SLOT_AUTO.dayLabel = selectedDayNumber() || "selected";
      fillBtn.textContent =
        "📅 Attached to running reservation (" + SLOT_AUTO.dayLabel + ")…";
    }

    SLOT_AUTO.timer = setInterval(() => {
      if (!state.autoSlot) {
        cancelSlotAuto(true);
        resetFillBtnLater(100);
        return;
      }

      if (!onTimeSlotPage()) {
        if (SLOT_AUTO.phase === "watch" || SLOT_AUTO.phase === "burst")
          slotSuccess();
        else {
          cancelSlotAuto(true);
          resetFillBtnLater(100);
        }
        return;
      }

      const now = Date.now();
      const el = now - SLOT_AUTO.watchAt;

      if (SLOT_AUTO.phase === "burst") {
        if (now - SLOT_AUTO.startedAt < GRACE) return;

        if (!cfReady()) {
          fillBtn.textContent = "⏳ Waiting for Cloudflare…";
          return;
        }

        const days = calendarDayButtons();

        if (!days.length) {
          if (now - SLOT_AUTO.startedAt > SLOT_MAX) {
            cancelSlotAuto(true);
            fillBtn.textContent = "⚠ No enabled dates found";
            fillBtn.style.background = "linear-gradient(90deg,#B3323F,#DE3A50)";
            resetFillBtnLater(5000);
          } else {
            fillBtn.textContent = "📅 Waiting for calendar…";
          }
          return;
        }

        SLOT_AUTO.round++;

        const res = burstAllActiveDays();
        fillBtn.textContent =
          "⚡ Burst " +
          SLOT_AUTO.round +
          ": hit " +
          res.count +
          " enabled dates [" +
          res.labels.join(", ") +
          "]";

        SLOT_AUTO.phase = "firing";

        fireAllAttempts((fired) => {
          if (!SLOT_AUTO.timer) return;

          SLOT_AUTO.phase = "watch";
          SLOT_AUTO.watchAt = Date.now();
          fillBtn.textContent =
            "⚡ Burst " +
            SLOT_AUTO.round +
            ": " +
            fired +
            " Continue attempts in flight…";
        });

        return;
      }

      if (SLOT_AUTO.phase === "firing") return;

      if (SLOT_AUTO.phase === "watch") {
        const err = slotErrorToast();
        const cbtn = findContinueBookingBtn();
        const txt = cbtn ? String(cbtn.textContent || "").trim() : "";

        if (cbtn && /reserving/i.test(txt)) {
          if (el > SLOT_RESERVE_MAX) {
            if (SLOT_AUTO.round < SLOT_MAX_ROUNDS) {
              SLOT_AUTO.phase = "burst";
              fillBtn.textContent = "⚠ Reserve stalled — re-bursting…";
            } else {
              cancelSlotAuto(true);
              fillBtn.textContent = "⚠ Reserve stalled — press Fill to retry";
              fillBtn.style.background =
                "linear-gradient(90deg,#B3323F,#DE3A50)";
              resetFillBtnLater(6000);
            }
          } else {
            fillBtn.textContent =
              "📅 Reserving… (burst " + SLOT_AUTO.round + ")";
          }
          return;
        }

        if (
          (cbtn && btnEnabled(cbtn) && el > SLOT_SETTLE) ||
          (err && el > 400)
        ) {
          if (SLOT_AUTO.round < SLOT_MAX_ROUNDS) {
            SLOT_AUTO.phase = "burst";
            fillBtn.textContent =
              (err ? "⚠ " + err : "⚠ No landing") + " — re-bursting…";
          } else {
            cancelSlotAuto(true);
            fillBtn.textContent = "⚠ All bursts fired — none reserved";
            fillBtn.style.background = "linear-gradient(90deg,#B3323F,#DE3A50)";
            fillHint.textContent = "Press Fill for another round.";
            resetFillBtnLater(6000);
          }
          return;
        }

        if (!cbtn && el > SLOT_MAX) {
          if (SLOT_AUTO.round < SLOT_MAX_ROUNDS) SLOT_AUTO.phase = "burst";
          else {
            cancelSlotAuto(true);
            resetFillBtnLater(4000);
          }
          return;
        }

        return;
      }
    }, 150);
  }

  /* =============================================================================
   * SECTION 12: MAIN FILL BUTTON + ESCAPE
   * ============================================================================= */
  window.addEventListener(
    "keydown",
    (e) => {
      if (e.key === "Escape") {
        if (AUTO.armed) {
          e.preventDefault();
          cancelAuto(false);
        }
        if (OTP_AUTO.timer || OTP_AUTO.waitTimer) {
          e.preventDefault();
          cancelOtpAuto(false);
        }
        if (APPT_AUTO.timer) {
          e.preventDefault();
          cancelApptAuto(false);
        }
        if (NOTICE_AUTO.timer) {
          e.preventDefault();
          cancelNoticeAuto(false);
        }
        if (UPLOAD_AUTO.timer || UPLOAD_AUTO.waitTimer) {
          e.preventDefault();
          cancelUploadAuto(false);
        }
        if (MISSION_AUTO.timer) {
          e.preventDefault();
          cancelMissionAuto(false);
        }
        if (SLOT_AUTO.timer) {
          e.preventDefault();
          cancelSlotAuto(false);
        }
      }
    },
    true,
  );

  fillBtn.addEventListener("click", () => {
    const entry = activeEntry();

    if (!entry) {
      cancelAuto(true);
      fillBtn.textContent = "⚠ Select a BGD file first";
      fillHint.textContent =
        "Upload/select a file from the list, then click Fill again.";
      resetFillBtnLater(2500);
      return;
    }

    const phone = (refPhone.value || "").trim();
    const pass = refPass ? refPass.value : entry.password || "Abc1111@";
    const otp = (refOtp.value || "").replace(/\D/g, "");

    entry.phone = phone;
    if (refPass) entry.password = refPass.value;
    entry.otp = refOtp.value || "";
    saveSoon();

    if (onHomePage()) {
      cancelAuto(true);
      const btn = findTakeApptBtn();

      if (btn) {
        try {
          sessionStorage.setItem("ip.apptTs", String(Date.now()));
        } catch (e) {}
        btn.click();

        fillBtn.textContent = "✓ Take Your Appointment clicked";
        fillBtn.style.background = "linear-gradient(90deg,#009A6B,#00875E)";
        fillHint.textContent = "Appointment flow started.";
        resetFillBtnLater(4000);
      } else {
        fillBtn.textContent = "⚠ Take Your Appointment not found";
        fillHint.textContent =
          "This page does not have the appointment button.";
        resetFillBtnLater(3000);
      }

      return;
    }

    if (onNoticePage()) {
      cancelAuto(true);
      const btn = findNextStepBtn();

      if (btn && btnEnabled(btn)) {
        try {
          sessionStorage.setItem("ip.noticeTs", String(Date.now()));
        } catch (e) {}
        btn.click();

        fillBtn.textContent = "✓ Next Step clicked";
        fillBtn.style.background = "linear-gradient(90deg,#009A6B,#00875E)";
        fillHint.textContent = "Moved to next step.";
        resetFillBtnLater(4000);
      } else {
        fillBtn.textContent = "⚠ Next Step not found / not ready";
        resetFillBtnLater(3000);
      }

      return;
    }

    if (onFileUploadPage()) {
      cancelAuto(true);

      const mc = findModalConfirmBtn();
      if (mc) {
        try {
          mc.click();
        } catch (e) {}
      }

      const cbtn = findConfirmInfoBtn();

      if (cbtn && btnEnabled(cbtn)) {
        clickConfirmWhenReady(entry);
        return;
      }

      if (entry.fileData) {
        startUploadRunner(0);
        return;
      }

      fillBtn.textContent = "📂 Pick your BGD PDF once to store it…";
      fillBtn.style.background = "linear-gradient(90deg,#B8860B,#FFC53D)";
      fillHint.textContent = "Choose the PDF for this BGD file.";
      setTimeout(() => fileinput.click(), 50);

      return;
    }

    if (onMissionPage()) {
      cancelAuto(true);

      if (!state.autoAppt) {
        fillBtn.textContent = "⚠ Enable 🎯 Appt toggle first";
        resetFillBtnLater(2500);
        return;
      }

      if (!MISSION_AUTO.timer) armMissionAuto(true);
      else {
        fillBtn.textContent = "🏛 Auto mission already running…";
        resetFillBtnLater(2000);
      }

      return;
    }

    if (onTimeSlotPage()) {
      cancelAuto(true);

      if (!state.autoSlot) {
        fillBtn.textContent = "⚠ Enable 📅 Slot toggle first";
        resetFillBtnLater(2500);
        return;
      }

      if (!SLOT_AUTO.timer) armSlotAuto(0, true);
      else {
        fillBtn.textContent = "📅 Auto-slot already running…";
        resetFillBtnLater(2000);
      }

      return;
    }

    const boxes = otpInputs();
    const hasPass = Array.from(
      document.querySelectorAll('input[type="password"]'),
    ).some(visibleEl);
    const onOtpPage = /otp/i.test(location.pathname);

    if (onOtpPage || (boxes.length && !hasPass)) {
      cancelAuto(true);
      ensurePhoneBanner();

      if (!/^\d{4,8}$/.test(otp)) {
        fillBtn.textContent = "⚠ Paste the fresh OTP into the panel first";
        fillHint.textContent =
          "Type the 6-digit OTP in the OTP field, then click Fill.";
        resetFillBtnLater(2500);
        return;
      }

      const n = fillOtp(otp);

      if (n > 0) {
        const dup =
          otp === OTP_AUTO.lastCode && Date.now() - OTP_AUTO.lastTs < 60000;

        if (state.autoOtp && /^\d{6}$/.test(otp) && !dup) {
          OTP_AUTO.lastCode = otp;
          OTP_AUTO.lastTs = Date.now();
          clickVerifyWhenReady(entry, otp);
        } else {
          fillBtn.textContent = "✓ OTP filled — click Verify OTP yourself";
          fillBtn.style.background = "linear-gradient(90deg,#009A6B,#00875E)";
          resetFillBtnLater(4000);
        }
      } else {
        fillBtn.textContent = "⚠ No OTP field found";
        resetFillBtnLater(3000);
      }

      return;
    }

    if (!phone && entry.fileData) {
      fillBtn.textContent = "📖 Reading phone from PDF…";
      fillBtn.style.background = "linear-gradient(90deg,#B8860B,#FFC53D)";
      fillHint.textContent =
        "Phone field is empty. Trying PDF extraction. Click Fill again after it reads.";
      readPhoneFromPdf(entry, true);
      resetFillBtnLater(3000);
      return;
    }

    if (!phone || !pass) {
      cancelAuto(true);
      fillBtn.textContent = "⚠ Enter phone + password in the panel first";
      fillHint.textContent =
        "Selected file: " +
        entry.bgdName +
        ". Add both credentials, then click Fill.";
      resetFillBtnLater(2500);
      return;
    }

    let phoneInput = findSitePhoneInput();
    const passInput = findSitePasswordInput();

    if (!phoneInput && passInput) {
      const candidates = Array.from(
        document.querySelectorAll(
          'input[type="text"], input[type="tel"], input[type="number"], input:not([type])',
        ),
      ).filter(
        (i) => !i.closest("#ivacprep-root") && visibleEl(i) && !looksLikeOtp(i),
      );

      phoneInput = candidates[0] || null;
    }

    let phoneFilled = false;
    let passFilled = false;

    if (phoneInput) {
      setReactValue(phoneInput, phone);
      phoneFilled = true;
    }

    if (passInput) {
      setReactValue(passInput, pass);
      passFilled = true;
    }

    const filled = (phoneFilled ? 1 : 0) + (passFilled ? 1 : 0);

    if (filled > 0) {
      fillBtn.textContent =
        "✓ Filled " +
        filled +
        " field" +
        (filled > 1 ? "s" : "") +
        " for " +
        entry.bgdName;
      fillBtn.style.background = "linear-gradient(90deg,#009A6B,#00875E)";
      fillHint.textContent = "Credentials inserted into IVAC form.";

      if (state.autoSignIn && phoneFilled && passFilled) {
        setTimeout(armAutoSignIn, 200);
      } else {
        resetFillBtnLater(2500);
      }
    } else {
      cancelAuto(true);
      fillBtn.textContent = "⚠ No matching login fields found";
      fillHint.textContent =
        "Open browser console (F12) and inspect the IVAC phone/password input attributes if this repeats.";
      resetFillBtnLater(3500);

      console.warn(
        "[IVAC Prep] Login inputs not found. Visible inputs:",
        Array.from(document.querySelectorAll("input"))
          .filter(visibleEl)
          .map((i) => ({
            type: i.type,
            name: i.name,
            id: i.id,
            placeholder: i.placeholder,
            aria: i.getAttribute("aria-label"),
            testid: i.getAttribute("data-testid"),
            maxlength: i.getAttribute("maxlength"),
          })),
      );
    }
  });

  /* =============================================================================
   * SECTION 13: THEME / POSITIONING
   * ============================================================================= */
  const THEMES = {
    dark: { bg: "#0A1220", ink: "#EAF1FF", line: "#22355A" },
    light: { bg: "#F7F3EA", ink: "#1C2537", line: "#E0D7C2" },
  };

  root.style.setProperty("position", "fixed", "important");
  root.style.setProperty("z-index", "2147483647", "important");
  root.style.setProperty("display", "block", "important");
  root.style.setProperty("visibility", "visible", "important");
  root.style.top = "84px";
  root.style.left = "8px";
  root.style.fontSize = "13px";

  panel.style.width = "346px";
  panel.style.maxWidth = "calc(100vw - 16px)";
  panel.style.borderRadius = "14px";
  panel.style.overflow = "hidden";
  panel.style.borderWidth = "1px";
  panel.style.borderStyle = "solid";
  panel.style.textAlign = "left";
  panel.style.lineHeight = "1.45";

  body.style.maxHeight = "80vh";
  body.style.overflowY = "auto";

  pill.style.borderWidth = "1px";
  pill.style.borderStyle = "solid";
  pill.style.borderRadius = "2em";

  const ESSENTIALS = [
    [
      ".ip-hd",
      "display:flex;align-items:center;gap:.7em;padding:.75em .9em .7em;cursor:grab;user-select:none;touch-action:none;",
    ],
    [".ip-title", "flex:1 1 auto;min-width:0;"],
    [
      ".ip-body",
      "display:flex;flex-direction:column;gap:.85em;padding:.9em;overflow-y:auto;",
    ],
    [
      ".ip-card",
      "padding:.8em .9em;border:1px solid rgba(128,140,170,.35);border-radius:.8em;",
    ],
    [
      ".ip-srow",
      "display:flex;align-items:center;gap:.7em;margin-bottom:.5em;",
    ],
    [".ip-btnrow", "display:flex;gap:.5em;flex-wrap:wrap;"],
    [".ip-set", "display:flex;flex-direction:column;gap:.6em;"],
    [
      ".ip-status",
      "display:flex;align-items:center;justify-content:center;flex-wrap:wrap;gap:.5em;row-gap:.15em;padding:.35em .5em;text-align:center;",
    ],
    [
      ".ip-pill",
      "align-items:center;gap:.6em;padding:.5em .95em;cursor:grab;user-select:none;touch-action:none;",
    ],
  ];

  ESSENTIALS.forEach(([sel, css]) => {
    root.querySelectorAll(sel).forEach((el) => {
      el.style.cssText = el.style.cssText + ";" + css;
    });
  });

  function applyLook() {
    const t = THEMES[state.theme] || THEMES.dark;

    root.dataset.iptheme = state.theme;
    root.style.colorScheme = state.theme;
    root.style.fontSize = (13 * state.scale) / 100 + "px";
    root.style.opacity = state.opacity / 100;

    panel.style.background = t.bg;
    panel.style.color = t.ink;
    panel.style.borderColor = t.line;

    pill.style.background = t.bg;
    pill.style.color = t.ink;
    pill.style.borderColor = t.line;

    $("ip-scale").value = state.scale;
    $("ip-scaleOut").textContent = state.scale + "%";

    $("ip-opac").value = state.opacity;
    $("ip-opacOut").textContent = state.opacity + "%";

    const ab = $("ip-autosign");
    ab.textContent = "⚡ Sign-In " + (state.autoSignIn ? "ON" : "OFF");
    ab.classList.toggle("on", !!state.autoSignIn);

    const ao = $("ip-autootp");
    ao.textContent = "🔢 OTP " + (state.autoOtp ? "ON" : "OFF");
    ao.classList.toggle("on", !!state.autoOtp);

    const aa = $("ip-autoappt");
    aa.textContent = "🎯 Appt " + (state.autoAppt ? "ON" : "OFF");
    aa.classList.toggle("on", !!state.autoAppt);

    const asl = $("ip-autoslot");
    asl.textContent = "📅 Slot " + (state.autoSlot ? "ON" : "OFF");
    asl.classList.toggle("on", !!state.autoSlot);
  }

  $("ip-theme").addEventListener("click", () => {
    state.theme = state.theme === "dark" ? "light" : "dark";
    save();
    applyLook();
  });

  $("ip-scale").addEventListener("input", (e) => {
    state.scale = +e.target.value;
    save();
    applyLook();
  });

  $("ip-opac").addEventListener("input", (e) => {
    state.opacity = +e.target.value;
    save();
    applyLook();
  });

  $("ip-autosign").addEventListener("click", () => {
    state.autoSignIn = !state.autoSignIn;
    save();
    applyLook();

    if (!state.autoSignIn) cancelAuto(true);
  });

  $("ip-autootp").addEventListener("click", () => {
    state.autoOtp = !state.autoOtp;
    save();
    applyLook();

    if (!state.autoOtp) cancelOtpAuto(true);
  });

  $("ip-autoappt").addEventListener("click", () => {
    state.autoAppt = !state.autoAppt;
    save();
    applyLook();

    if (!state.autoAppt) {
      cancelApptAuto(true);
      cancelNoticeAuto(true);
      cancelUploadAuto(true);
      cancelMissionAuto(true);
    } else {
      armAutoAppt();
      armNoticeAuto();
      armUploadAuto();
      armMissionAuto();
    }
  });

  $("ip-autoslot").addEventListener("click", () => {
    state.autoSlot = !state.autoSlot;
    save();
    applyLook();

    if (!state.autoSlot) cancelSlotAuto(true);
    else armSlotAuto(0);
  });

  $("ip-recenter").addEventListener("click", () => {
    place(window.innerWidth - root.offsetWidth - 18, 84);
    persistPos();
  });

  function place(x, y) {
    const w = root.offsetWidth || 346;
    const h = root.offsetHeight || 60;

    x = Math.min(Math.max(8, x), Math.max(8, window.innerWidth - w - 8));
    y = Math.min(
      Math.max(8, y),
      Math.max(8, window.innerHeight - Math.min(h, 60) - 8),
    );

    root.style.left = x + "px";
    root.style.top = y + "px";
  }

  const persistPos = () => {
    state.pos = {
      x: parseFloat(root.style.left),
      y: parseFloat(root.style.top),
    };
    save();
  };

  function draggable(handle, onClickNoDrag) {
    let dragging = false;
    let moved = false;
    let sx = 0;
    let sy = 0;
    let ox = 0;
    let oy = 0;

    handle.addEventListener("pointerdown", (e) => {
      if (e.target.closest("button, a, input")) return;

      dragging = true;
      moved = false;

      sx = e.clientX;
      sy = e.clientY;

      const r = root.getBoundingClientRect();
      ox = r.left;
      oy = r.top;

      try {
        handle.setPointerCapture(e.pointerId);
      } catch (err) {}
    });

    handle.addEventListener("pointermove", (e) => {
      if (!dragging) return;

      const dx = e.clientX - sx;
      const dy = e.clientY - sy;

      if (Math.abs(dx) + Math.abs(dy) > 4) moved = true;

      place(ox + dx, oy + dy);
    });

    const end = () => {
      if (!dragging) return;

      dragging = false;
      persistPos();

      if (!moved && onClickNoDrag) onClickNoDrag();
    };

    handle.addEventListener("pointerup", end);
    handle.addEventListener("pointercancel", end);
  }

  function setCollapsed(c) {
    state.collapsed = c;
    save();

    panel.style.display = c ? "none" : "block";
    pill.style.display = c ? "flex" : "none";

    const r = root.getBoundingClientRect();
    place(r.left, r.top);
  }

  $("ip-min").addEventListener("click", () => setCollapsed(true));

  pill.addEventListener("keydown", (e) => {
    if (e.key === "Enter" || e.key === " ") {
      e.preventDefault();
      setCollapsed(false);
    }
  });

  draggable($("ip-hd"));
  draggable(pill, () => setCollapsed(false));

  window.addEventListener("resize", () => {
    const r = root.getBoundingClientRect();
    place(r.left, r.top);
  });

  /* =============================================================================
   * SECTION 14: RESCUE / MENU COMMANDS / TOASTS
   * ============================================================================= */
  let userHidden = false;

  function forceShow() {
    userHidden = false;

    root.style.setProperty("display", "block", "important");

    if (!document.documentElement.contains(root)) attach();

    setCollapsed(false);
    place(window.innerWidth - root.offsetWidth - 18, 84);
    persistPos();
  }

  window.addEventListener(
    "keydown",
    (e) => {
      if (e.altKey && (e.key === "p" || e.key === "P")) {
        e.preventDefault();
        forceShow();
      }
    },
    true,
  );

  if (typeof GM_registerMenuCommand === "function") {
    GM_registerMenuCommand("✅ Show / re-center IVAC Prep panel", forceShow);

    GM_registerMenuCommand("🙈 Hide panel (Alt+P brings it back)", () => {
      userHidden = true;
      root.style.setProperty("display", "none", "important");
    });

    GM_registerMenuCommand("🔄 Re-read booking hours from site", () => {
      syncSite(true);
      scanDOM(true);
    });

    GM_registerMenuCommand("📞 Re-read phone from active BGD PDF", () => {
      readPhoneFromPdf(activeEntry(), true);
    });

    GM_registerMenuCommand("⏹ Cancel pending auto actions", () => {
      cancelAuto(false);
      cancelOtpAuto(false);
      cancelApptAuto(false);
      cancelNoticeAuto(false);
      cancelUploadAuto(false);
      cancelMissionAuto(false);
      cancelSlotAuto(false);
    });
  }

  function toast(msg) {
    const t = document.createElement("div");
    t.textContent = msg;

    t.style.cssText =
      "position:fixed;left:12px;bottom:12px;z-index:2147483647;background:#0E2A1C;color:#3CE08F;border:1px solid #00C285;border-radius:10px;padding:10px 14px;font:600 13px/1.4 system-ui,sans-serif;box-shadow:0 8px 24px rgba(0,0,0,.4);";

    document.documentElement.appendChild(t);

    setTimeout(() => {
      t.style.transition = "opacity .6s";
      t.style.opacity = "0";

      setTimeout(() => t.remove(), 700);
    }, 6000);
  }

  /* =============================================================================
   * SECTION 15: SITE-DRIVEN SCHEDULE & TIME SYNC
   * ============================================================================= */
  const FALLBACK = {
    0: [[43200, 61200]],
    1: [[43200, 61200]],
    2: [[43200, 61200]],
    3: [[43200, 61200]],
    4: [[43200, 61200]],
    5: [[43200, 61200]],
    6: [[43200, 61200]],
  };

  const SITE = {
    wins: null,
    source: "default",
    raw: "",
    offsetMs: 0,
    syncTs: 0,
    override: null,
    lastScan: 0,
    lastFetch: 0,
    refreshMin: 10,
  };

  function validWins(w) {
    if (!w || typeof w !== "object") return false;

    for (let d = 0; d < 7; d++) {
      const a = w[d];
      if (!Array.isArray(a)) return false;

      for (const p of a) {
        if (!Array.isArray(p) || p.length !== 2) return false;
        if (!(p[0] >= 0) || !(p[1] > p[0]) || p[1] > 86400) return false;
      }
    }

    return true;
  }

  if (state.learned && validWins(state.learned.wins)) {
    let first = null;

    for (let d = 0; d < 7 && !first; d++) {
      if (state.learned.wins[d].length) first = state.learned.wins[d][0];
    }

    if (first) {
      const uniform = {};
      for (let d = 0; d < 7; d++) uniform[d] = [[first[0], first[1]]];

      SITE.wins = uniform;
      SITE.source = "cached";
      SITE.raw = state.learned.raw || "";
    }
  }

  const winsFor = (d) => (SITE.wins || FALLBACK)[d] || [];
  const nowMs = () => Date.now() + SITE.offsetMs;

  const DAYWORDS = {
    sun: 0,
    sunday: 0,
    mon: 1,
    monday: 1,
    tue: 2,
    tues: 2,
    tuesday: 2,
    wed: 3,
    wednesday: 3,
    thu: 4,
    thur: 4,
    thurs: 4,
    thursday: 4,
    fri: 5,
    friday: 5,
    sat: 6,
    saturday: 6,
  };

  const DAYLIST =
    "sunday|sun|monday|mon|tuesday|tues|tue|wednesday|wed|thursday|thurs|thur|thu|friday|fri|saturday|sat";
  const TIME_ANY = /\d{1,2}(?:[:.]\d{2})?\s*(?:am|pm|noon|midnight)/gi;
  const T = "(\\d{1,2})(?:[:.](\\d{2}))?\\s*(am|pm|noon|midnight)?";
  const RANGE_SRC = T + "\\s*(?:to|until|till|-)\\s*" + T;

  function clean(s) {
    return String(s || "")
      .replace(/[০-৯]/g, (d) => String("০১২৩৪৫৬৭৮৯".indexOf(d)))
      .replace(/[\u00a0\u2007\u202f]/g, " ")
      .replace(/[–—−]/g, "-")
      .replace(/\ba\.\s?m\.?/gi, "am")
      .replace(/\bp\.\s?m\.?/gi, "pm")
      .replace(/\s+/g, " ")
      .trim();
  }

  function toSec(h, m, mer) {
    h = +h;
    m = +(m || 0);

    if (mer) {
      mer = mer.toLowerCase();

      if (mer === "pm" || mer === "noon") {
        if (h < 12) h += 12;
      } else if (mer === "am" || mer === "midnight") {
        if (h === 12) h = 0;
      }
    }

    if (!(h >= 0 && h <= 23) || !(m >= 0 && m <= 59)) return null;

    return h * 3600 + m * 60;
  }

  function spanDays(a, b) {
    const out = [];
    let i = a;

    for (let k = 0; k < 7; k++) {
      out.push(i);
      if (i === b) break;
      i = (i + 1) % 7;
    }

    return out;
  }

  function uniq(a) {
    return Array.from(new Set(a));
  }

  function trimAfter(seg) {
    const m = seg.match(TIME_ANY);
    return m ? seg.slice(0, seg.indexOf(m[0])) : seg;
  }

  function trimBefore(seg) {
    const re = new RegExp(TIME_ANY.source, "gi");
    let idx = -1;
    let m;

    while ((m = re.exec(seg))) idx = m.index + m[0].length;

    return idx >= 0 ? seg.slice(idx) : seg;
  }

  function pickDays(seg) {
    seg = seg.split(/[;]|\.\s/)[0];

    if (/\b(every\s?day|everyday|daily|all\s+days|seven\s+days)\b/i.test(seg))
      return [0, 1, 2, 3, 4, 5, 6];

    const span = seg.match(
      new RegExp(
        "\\b(" +
          DAYLIST +
          ")\\b\\s*(?:to|-|through|thru|till)\\s*\\b(" +
          DAYLIST +
          ")\\b",
        "i",
      ),
    );

    if (span) {
      return spanDays(
        DAYWORDS[span[1].toLowerCase()],
        DAYWORDS[span[2].toLowerCase()],
      );
    }

    const list = seg.match(new RegExp("\\b(?:" + DAYLIST + ")\\b", "gi"));

    if (list && list.length) {
      return uniq(list.map((x) => DAYWORDS[x.toLowerCase()]));
    }

    if (/\bexcept\s+friday\b/i.test(seg)) return [0, 1, 2, 3, 4, 6];

    return null;
  }

  function daysNear(text, start, end) {
    const after = trimAfter(text.slice(end, end + 110));
    const before = trimBefore(text.slice(Math.max(0, start - 80), start));

    const bDays = pickDays(before);
    const aDays = pickDays(after);

    if (bDays && /(?:sun|mon|tue|wed|thu|fri|sat)[a-z]*\s*:?\s*$/i.test(before))
      return bDays;

    return aDays || bDays;
  }

  function parseSchedule(text) {
    const t = clean(text);

    if (!/\b(appointment|booking|slot|webfile|counter)\b/i.test(t)) return null;

    const re = new RegExp(RANGE_SRC, "gi");

    let m;
    let first = null;
    let main = null;

    while ((m = re.exec(t))) {
      if (!m[3] && !m[6]) continue;

      const a = toSec(m[1], m[2], m[3]);
      const b = toSec(m[4], m[5], m[6]);

      if (a == null || b == null || b <= a) continue;

      if (!first) first = [a, b];

      const days = daysNear(t, m.index, m.index + m[0].length);

      if (!main && days && days.length >= 3) main = [a, b];
    }

    let win = main || first;

    if (!win) {
      const om = t.match(
        /\b(?:open|opens|opening|start|starts|available)\s*(?:at|from)\s*(\d{1,2})(?:[:.](\d{2}))?\s*(am|pm|noon|midnight)?/i,
      );

      if (om) {
        const a = toSec(om[1], om[2], om[3]);
        if (a != null) win = [a, Math.max(a + 3600, 61200)];
      }
    }

    if (!win) return null;

    const wins = {};
    for (let d = 0; d < 7; d++) wins[d] = [[win[0], win[1]]];

    return validWins(wins) ? wins : null;
  }

  function harvest(text, source) {
    if (!text || text.length > 600000) return;

    const w = parseSchedule(text);
    if (!w) return;

    if (SITE.wins && JSON.stringify(SITE.wins) === JSON.stringify(w)) {
      SITE.source = source;
      return;
    }

    SITE.wins = w;
    SITE.source = source;
    SITE.raw = clean(text).slice(0, 400);

    state.learned = { wins: w, source, raw: SITE.raw, ts: Date.now() };
    save();

    toast(
      "Booking hours read from " +
        (source === "dom" ? "site notice" : "site response") +
        " ✓",
    );
  }

  function grabOverride(txt) {
    if (!txt || txt.length > 200000) return;

    const m = txt.match(
      /"[a-z_]*(?:open|opens|opening)[a-z_]*"\s*:\s*"?(\d{4}-\d{2}-\d{2}[T ][\d:.]+(?:Z|[+-]\d{2}:?\d{2})?|\d{13}|\d{10})"?/i,
    );
    if (!m) return;

    const ts = /^\d+$/.test(m[1])
      ? +m[1] * (m[1].length === 10 ? 1000 : 1)
      : Date.parse(m[1]);
    if (!isFinite(ts)) return;

    const n = nowMs();

    if (ts < n - 300000 || ts > n + 14 * 86400000) return;

    SITE.override = { start: ts };
  }

  function noteServerDate(hv, rtt) {
    if (!hv) return;

    const t = Date.parse(hv);
    if (isNaN(t)) return;

    const est = t + 500 + Math.max(0, Math.min(2000, (rtt || 0) / 2));
    const off = est - Date.now();

    if (Math.abs(off) > 7 * 86400000) return;

    SITE.offsetMs = SITE.syncTs
      ? Math.round((SITE.offsetMs + off) / 2)
      : Math.round(off);
    SITE.syncTs = Date.now();
  }

  function scanDOM(force) {
    const n = Date.now();

    if (!force && n - SITE.lastScan < 1500) return;

    SITE.lastScan = n;

    let txt = "";

    try {
      const nodes = document.querySelectorAll(
        '[class*="notice" i],[id*="notice" i],[class*="modal" i],[role="dialog"],[class*="alert" i],[class*="marquee" i]',
      );

      for (let i = 0; i < nodes.length && i < 40; i++) {
        const el = nodes[i];
        if (el.closest("#ivacprep-root")) continue;

        txt += " " + (el.textContent || "");

        if (txt.length > 20000) break;
      }
    } catch (e) {}

    if (
      !/\d{1,2}\s*(?:[:.]\d{2})?\s*(?:am|pm|noon)/i.test(txt) &&
      document.body
    ) {
      txt += " " + (document.body.textContent || "").slice(0, 40000);
    }

    harvest(txt, "dom");
  }

  async function syncSite(force) {
    const n = Date.now();

    if (!force && n - SITE.lastFetch < SITE.refreshMin * 60000) return;
    if (!force && document.visibilityState === "hidden") return;

    SITE.lastFetch = n;

    const t0 = Date.now();

    try {
      const res = await fetch(location.href, {
        method: "GET",
        cache: "no-store",
        credentials: "same-origin",
      });

      noteServerDate(res.headers.get("date"), Date.now() - t0);

      const ct = (res.headers.get("content-type") || "").toLowerCase();

      if (/json|text|html/.test(ct)) {
        const txt = await res.text();
        harvest(txt, "response");
        grabOverride(txt);
      }
    } catch (e) {}
  }

  try {
    const of = window.fetch;

    if (typeof of === "function") {
      window.fetch = function () {
        const t0 = Date.now();
        const p = of.apply(this, arguments);

        try {
          Promise.resolve(p)
            .then((res) => {
              try {
                if (!res) return;

                if (
                  res.url &&
                  new URL(res.url, location.href).origin !== location.origin
                )
                  return;

                noteServerDate(res.headers.get("date"), Date.now() - t0);

                const ct = (
                  res.headers.get("content-type") || ""
                ).toLowerCase();
                const len = +(res.headers.get("content-length") || 0);

                if (/json|text|html/.test(ct) && (!len || len < 400000)) {
                  res
                    .clone()
                    .text()
                    .then((txt) => {
                      harvest(txt, "response");
                      grabOverride(txt);
                    })
                    .catch(() => {});
                }
              } catch (e) {}
            })
            .catch(() => {});
        } catch (e) {}

        return p;
      };
    }
  } catch (e) {}

  try {
    const oo = XMLHttpRequest.prototype.open;
    const os = XMLHttpRequest.prototype.send;

    XMLHttpRequest.prototype.open = function () {
      this.__ipT0 = Date.now();
      return oo.apply(this, arguments);
    };

    XMLHttpRequest.prototype.send = function () {
      try {
        this.addEventListener("load", () => {
          try {
            noteServerDate(
              this.getResponseHeader("date"),
              Date.now() - (this.__ipT0 || Date.now()),
            );

            const rt = this.responseType;

            if (rt === "" || rt === "text") {
              harvest(this.responseText, "response");
              grabOverride(this.responseText);
            } else if (rt === "json") {
              const s = JSON.stringify(this.response);
              harvest(s, "response");
              grabOverride(s);
            }
          } catch (e) {}
        });
      } catch (e) {}

      return os.apply(this);
    };
  } catch (e) {}

  /* =============================================================================
   * SECTION 16: CLOCK / STATUS / HEALING
   * ============================================================================= */
  const FMT = new Intl.DateTimeFormat("en-GB", {
    timeZone: "Asia/Dhaka",
    hourCycle: "h23",
    weekday: "short",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  });

  const DAYIDX = { Sun: 0, Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6 };
  const DAYNAME = [
    "Sunday",
    "Monday",
    "Tuesday",
    "Wednesday",
    "Thursday",
    "Friday",
    "Saturday",
  ];

  const hhmm = (s) =>
    String(Math.floor(s / 3600)).padStart(2, "0") +
    ":" +
    String(Math.floor((s % 3600) / 60)).padStart(2, "0");

  function dhaka() {
    const p = {};

    for (const { type, value } of FMT.formatToParts(new Date(nowMs()))) {
      p[type] = value;
    }

    return {
      d: DAYIDX[p.weekday],
      sod: +p.hour * 3600 + +p.minute * 60 + +p.second,
      ymd: p.year + "-" + p.month + "-" + p.day,
      clock: p.hour + ":" + p.minute + ":" + p.second,
    };
  }

  function windowStatus(now) {
    const wins = winsFor(now.d);

    for (const [a, b] of wins) {
      if (now.sod >= a && now.sod < b) {
        return {
          mode: "open",
          delta: b - now.sod,
          label: "BOOKING OPEN",
          sub: "window closes in",
        };
      }
    }

    if (SITE.override) {
      const dt = Math.round((SITE.override.start - nowMs()) / 1000);

      if (dt > 0) {
        return {
          mode: dt <= 600 ? "ready" : "wait",
          delta: dt,
          label: dt <= 600 ? "GET READY — LOG IN" : "OPENS IN",
          sub: "server-announced opening",
        };
      }
    }

    for (const [a] of wins) {
      if (now.sod < a) {
        return {
          mode: a - now.sod <= 600 ? "ready" : "wait",
          delta: a - now.sod,
          label: a - now.sod <= 600 ? "GET READY — LOG IN" : "OPENS IN",
          sub: "until window opens · today " + hhmm(a),
        };
      }
    }

    for (let k = 1; k <= 7; k++) {
      const d = (now.d + k) % 7;
      const w = winsFor(d);

      if (w.length) {
        return {
          mode: "wait",
          delta: 86400 - now.sod + (k - 1) * 86400 + w[0][0],
          label: "OPENS IN",
          sub: "next window · " + DAYNAME[d] + " " + hhmm(w[0][0]),
        };
      }
    }

    return {
      mode: "wait",
      delta: 0,
      label: "CLOSED",
      sub: "see ivacbd.com notices",
    };
  }

  const fmtDelta = (s) => {
    s = Math.max(0, s);

    const d = Math.floor(s / 86400);
    const r = s % 86400;

    const t = [Math.floor(r / 3600), Math.floor((r % 3600) / 60), r % 60]
      .map((n) => String(n).padStart(2, "0"))
      .join(":");

    return d ? d + "d " + t : t;
  };

  const statusEl = $("ip-status");
  let lastPath = location.pathname;

  function tick() {
    if (SITE.override && SITE.override.start <= nowMs() - 60000)
      SITE.override = null;

    if (location.pathname !== lastPath) {
      lastPath = location.pathname;

      cancelOtpAuto(true);
      cancelNoticeAuto(true);
      cancelUploadAuto(true);
      cancelMissionAuto(true);
      cancelSlotAuto(true);

      if (onHomePage()) armAutoAppt();
      if (onNoticePage()) armNoticeAuto();
      if (onFileUploadPage()) armUploadAuto();
      if (onMissionPage()) armMissionAuto();
      if (onTimeSlotPage()) armSlotAuto();
    }

    ensurePhoneBanner();

    const now = dhaka();

    $("ip-clock").textContent = now.clock + " DHK";
    $("ip-clock").title = SITE.syncTs
      ? "server-synced · offset " +
        (SITE.offsetMs >= 0 ? "+" : "") +
        Math.round(SITE.offsetMs / 1000) +
        "s"
      : "device clock";

    const st = windowStatus(now);

    statusEl.className =
      "ip-card ip-status" +
      (st.mode === "open" ? " open" : st.mode === "ready" ? " ready" : "");
    $("ip-stateTxt").textContent = st.label;
    $("ip-count").textContent = fmtDelta(st.delta);
    $("ip-sub").textContent = st.sub || "";

    const w = winsFor(now.d);

    const src =
      SITE.source === "dom"
        ? "site notice"
        : SITE.source === "response"
          ? "server response"
          : SITE.source === "cached"
            ? "saved from site"
            : "default hours";

    statusEl.title =
      (st.sub ? st.sub + "\n" : "") +
      "Today (" +
      DAYNAME[now.d] +
      "): " +
      (w.length
        ? w.map((x) => hhmm(x[0]) + "–" + hhmm(x[1])).join(", ")
        : "closed") +
      " · " +
      src;

    pill.className =
      "ip-pill" +
      (st.mode === "open" ? " open" : st.mode === "ready" ? " ready" : "");
    $("ip-pillCount").textContent = fmtDelta(st.delta);
    $("ip-pillLbl").textContent = st.mode === "open" ? "OPEN now" : "to window";
  }

  function heal() {
    if (!document.documentElement.contains(root)) attach();

    if (!userHidden) {
      const cs = window.getComputedStyle(root);

      if (cs.display === "none")
        root.style.setProperty("display", "block", "important");
      if (cs.visibility === "hidden")
        root.style.setProperty("visibility", "visible", "important");
    }

    scanDOM(false);
  }

  /* =============================================================================
   * SECTION 17: BOOT
   * ============================================================================= */
  attach();
  applyLook();
  renderFileList();

  if (state.activeId && state.entries.find((e) => e.id === state.activeId)) {
    loadEntry(state.activeId);
  }

  if (state.pos) place(state.pos.x, state.pos.y);
  else place(window.innerWidth - root.offsetWidth - 18, 84);

  setCollapsed(!!state.collapsed);

  tick();
  scanDOM(true);
  syncSite(true);

  armAutoAppt();
  armNoticeAuto();
  armUploadAuto();
  armMissionAuto();
  armSlotAuto();

  setInterval(tick, 1000);
  setInterval(heal, 2000);
  setInterval(() => syncSite(false), 60000);
  setInterval(watchStrayModal, 700);

  new MutationObserver(heal).observe(document.documentElement, {
    childList: true,
  });

  document.addEventListener("visibilitychange", () => {
    if (!document.visibilityState || document.visibilityState === "visible") {
      scanDOM(true);
      syncSite(false);
    }
  });

  toast(
    "IVAC Prep v4.15.0 loaded ✓ — Phone banner above OTP field · PDF engine: " +
      pdfEngineName() +
      " · Sign-In " +
      (state.autoSignIn ? "ON" : "OFF") +
      " · OTP " +
      (state.autoOtp ? "ON" : "OFF") +
      " · Appt " +
      (state.autoAppt ? "ON" : "OFF") +
      " · Slot " +
      (state.autoSlot ? "ON" : "OFF"),
  );

  console.info(
    "%c[IVAC Prep Companion] v4.15.0 injected on " + location.href,
    "color:#FF9A3D;font-weight:bold",
  );
})();
