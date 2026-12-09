// On-page tools for WeBWorK: a calculator button and a separate Desmos graphing button.
(() => {
  "use strict";

  const DESMOS_2D_URL = "https://www.desmos.com/calculator";
  const DESMOS_3D_URL = "https://www.desmos.com/3d";
  const ACK_KEY = "wwDesmosAcknowledged";

  if (document.getElementById("ww-helper-tools")) return;

  // Everything lives in a shadow root so WeBWorK's styles cannot change it
  const host = document.createElement("div");
  host.id = "ww-helper-tools";
  const shadow = host.attachShadow({ mode: "open" });
  // Keep typing inside our tools from triggering page-level keyboard shortcuts
  ["keydown", "keyup", "keypress"].forEach((t) => host.addEventListener(t, (e) => e.stopPropagation()));

  const style = document.createElement("style");
  style.textContent = `
:host { all: initial; }
- { box-sizing: border-box; }
.launcher {
  position: fixed; right: 16px; bottom: 16px; z-index: 2147483000;
  display: flex; gap: 8px; padding: 6px;
  border-radius: 10px; background: #1b222b;
  box-shadow: 0 4px 16px rgba(0,0,0,.35);
  font: 14px system-ui, -apple-system, "Segoe UI", sans-serif;
}
.launcher button {
  padding: 8px 14px; border: 1px solid #3b4756; border-radius: 6px;
  background: #2b3441; color: #f3f6f9; font: inherit; font-weight: 600; cursor: pointer;
}
.launcher button:hover { background: #354052; }
.launcher button[aria-pressed="true"] { background: #2f7ad1; border-color: #2f7ad1; }
button:focus-visible, a:focus-visible, input:focus-visible { outline: 2px solid #fff; outline-offset: 2px; }

.panel {
  position: fixed; z-index: 2147482999; display: none; flex-direction: column;
  border-radius: 10px; overflow: hidden; background: #2b3441;
  box-shadow: 0 8px 28px rgba(0,0,0,.4);
  font: 14px system-ui, -apple-system, "Segoe UI", sans-serif;
}
.panel.open { display: flex; }
.head {
  display: flex; align-items: center; gap: 8px; padding: 6px 8px 6px 12px;
  background: #1b222b; color: #f3f6f9; cursor: move; user-select: none; touch-action: none;
}
.head .title { flex: 1; font-weight: 600; }
.head button {
  width: 26px; height: 26px; border: 0; border-radius: 4px;
  background: transparent; color: #cfd8e2; font-size: 18px; line-height: 1; cursor: pointer;
}
.head button:hover { background: #354052; }

.calc-panel { width: 300px; }

.graph-panel { width: 520px; height: 420px; min-width: 320px; min-height: 280px; resize: both; }
.graph-panel iframe { flex: 1; width: 100%; min-height: 0; border: 0; background: #fff; }
.foot {
  display: flex; justify-content: space-between; gap: 12px; padding: 3px 28px 3px 10px;
  background: #1b222b; color: #aab6c3; font-size: 12px;
}
.foot a { color: #8fb8ee; }

.overlay {
  position: fixed; inset: 0; z-index: 2147483001;
  display: flex; align-items: center; justify-content: center;
  background: rgba(10, 14, 20, .55);
  font: 15px/1.45 system-ui, -apple-system, "Segoe UI", sans-serif;
}
.dialog {
  width: min(440px, calc(100vw - 32px)); padding: 20px;
  border-radius: 10px; background: #ffffff; color: #1b2733;
  box-shadow: 0 12px 40px rgba(0,0,0,.45);
}
.dialog h2 { margin: 0 0 8px; font-size: 18px; }
.dialog p { margin: 0 0 14px; }
.dialog label { display: flex; gap: 10px; align-items: flex-start; margin-bottom: 18px; cursor: pointer; }
.dialog input[type="checkbox"] { width: 18px; height: 18px; margin-top: 2px; flex: none; }
.dialog .actions { display: flex; justify-content: flex-end; gap: 8px; }
.dialog button {
  padding: 8px 14px; border: 1px solid #1f5fae; border-radius: 6px;
  background: #1f5fae; color: #fff; font: inherit; font-weight: 600; cursor: pointer;
}
.dialog button.secondary { background: #fff; color: #1f5fae; }
.dialog button:disabled { opacity: .5; cursor: not-allowed; }
.dialog button:focus-visible, .dialog input:focus-visible { outline: 2px solid #1b2733; }
` + WWCalcUI.CSS;
  shadow.append(style);

  // ---------------------------------------------------------------------------
  // Panels (draggable by the header)
  // ---------------------------------------------------------------------------
  function makePanel({ className, title, closeLabel, onClose }) {
    const panel = document.createElement("section");
    panel.className = "panel " + className;
    panel.setAttribute("aria-label", title);

    const head = document.createElement("div");
    head.className = "head";
    const t = document.createElement("span");
    t.className = "title";
    t.textContent = title;
    const close = document.createElement("button");
    close.type = "button";
    close.textContent = "×";
    close.setAttribute("aria-label", closeLabel);
    close.addEventListener("click", onClose);
    head.append(t, close);
    panel.append(head);

    head.addEventListener("pointerdown", (e) => {
      if (e.target.closest("button")) return;
      const r = panel.getBoundingClientRect();
      const dx = e.clientX - r.left;
      const dy = e.clientY - r.top;
      head.setPointerCapture(e.pointerId);
      const move = (ev) => {
        const w = panel.offsetWidth, h = panel.offsetHeight;
        panel.style.left = Math.max(0, Math.min(window.innerWidth - w, ev.clientX - dx)) + "px";
        panel.style.top = Math.max(0, Math.min(window.innerHeight - h, ev.clientY - dy)) + "px";
      };
      const up = () => {
        head.removeEventListener("pointermove", move);
        head.removeEventListener("pointerup", up);
      };
      head.addEventListener("pointermove", move);
      head.addEventListener("pointerup", up);
    });

    let placed = false;
    return {
      el: panel,
      isOpen: () => panel.classList.contains("open"),
      open(rightGap, bottomGap) {
        panel.classList.add("open");
        if (!placed) {
          placed = true;
          const w = panel.offsetWidth, h = panel.offsetHeight;
          panel.style.left = Math.max(8, window.innerWidth - w - rightGap) + "px";
          panel.style.top = Math.max(8, window.innerHeight - h - bottomGap) + "px";
        }
      },
      close: () => panel.classList.remove("open")
    };
  }

  // ---------------------------------------------------------------------------
  // Launcher: two separate buttons
  // ---------------------------------------------------------------------------
  const launcher = document.createElement("div");
  launcher.className = "launcher";
  launcher.setAttribute("role", "toolbar");
  launcher.setAttribute("aria-label", "WeBWorK calculators");

  const calcBtn = toggleButton("Calculator", "Show or hide the calculator");
  const graphBtn = toggleButton("Graphing", "Show or hide the Desmos graphing calculator");
  const threeDBtn = toggleButton("3D", "Show or hide the Desmos 3D calculator");
  launcher.append(calcBtn, graphBtn, threeDBtn);

  function toggleButton(label, title) {
    const b = document.createElement("button");
    b.type = "button";
    b.textContent = label;
    b.title = title;
    b.setAttribute("aria-pressed", "false");
    return b;
  }

  function sync() {
    calcBtn.setAttribute("aria-pressed", String(calcPanel.isOpen()));
    graphBtn.setAttribute("aria-pressed", String(graphView.panel.isOpen()));
    threeDBtn.setAttribute("aria-pressed", String(threeDView.panel.isOpen()));
  }

  function notifyCalcState(isOpen) {
    window.dispatchEvent(new CustomEvent("ww-calc-state", { detail: { open: isOpen } }));
    try {
      chrome.storage.local.set({ wwCalcOpen: isOpen });
    } catch (_) {}
  }

  // Enable or disable the calculator using the saved setting.
  function setCalculatorEnabled(enabled) {
    // Show or hide all three launcher buttons.
    calcBtn.style.display = enabled ? "" : "none";
    graphBtn.style.display = enabled ? "" : "none";
    threeDBtn.style.display = enabled ? "" : "none";

    // Close all three panels when the feature is disabled.
    if (!enabled) {
      calcPanel.close();
      graphView.panel.close();
      threeDView.panel.close();

      notifyCalcState(false);
    }

    sync();
  }


  // Load the setting. The calculator is enabled by default.
  try {
    chrome.storage.local.get(
      { calculatorEnabled: true },
      (result) => {
        setCalculatorEnabled(result.calculatorEnabled !== false);
      }
    );

    // Update immediately if the setting changes in the popup.
    chrome.storage.onChanged.addListener((changes, area) => {
      if (area === "local" && changes.calculatorEnabled) {
        setCalculatorEnabled(changes.calculatorEnabled.newValue !== false);
      }
    });
  } catch (_) {
    // If storage is unavailable, leave the calculator enabled.
  }

  // ---------------------------------------------------------------------------
  // Regular calculator
  // ---------------------------------------------------------------------------
  const calcPanel = makePanel({
    className: "calc-panel",
    title: "Calculator",
    closeLabel: "Hide calculator",
    onClose: () => {
      calcPanel.close();
      sync();
      notifyCalcState(false);
    }
  });
  const calcUI = WWCalcUI.mount(calcPanel.el);
  calcBtn.addEventListener("click", () => {
    if (calcPanel.isOpen()) {
      calcPanel.close();
      notifyCalcState(false);
    } else {
      calcPanel.open(16, 72);
      calcUI.focus();
      notifyCalcState(true);
    }
    sync();
  });

  // ---------------------------------------------------------------------------
  // Desmos graphing calculator (needs a one-time acknowledgement)
  // ---------------------------------------------------------------------------
  function getAck() {
    return new Promise((resolve) => {
      try {
        chrome.storage.local.get(ACK_KEY, (r) => resolve(!!(r && r[ACK_KEY])));
      } catch (_) {
        resolve(false);
      }
    });
  }

  function saveAck() {
    try { chrome.storage.local.set({ [ACK_KEY]: true }); } catch (_) { /* asked again next time */ }
  }

  function askAcknowledgement() {
    return new Promise((resolve) => {
      const overlay = document.createElement("div");
      overlay.className = "overlay";

      const dialog = document.createElement("div");
      dialog.className = "dialog";
      dialog.setAttribute("role", "dialog");
      dialog.setAttribute("aria-modal", "true");
      dialog.setAttribute("aria-labelledby", "ww-ack-title");

      const h = document.createElement("h2");
      h.id = "ww-ack-title";
      h.textContent = "Before you use Desmos";
      const p = document.createElement("p");
      p.textContent =
        "Some courses do not allow graphing calculators on homework or exams. " +
        "You are responsible for making sure your course permits Desmos, including its 3D calculator.";

      const label = document.createElement("label");
      const box = document.createElement("input");
      box.type = "checkbox";
      const span = document.createElement("span");
      span.textContent = "I understand, and my course permits the use of Desmos.";
      label.append(box, span);

      const actions = document.createElement("div");
      actions.className = "actions";
      const cancel = document.createElement("button");
      cancel.type = "button";
      cancel.className = "secondary";
      cancel.textContent = "Cancel";
      const ok = document.createElement("button");
      ok.type = "button";
      ok.textContent = "Enable Desmos";
      ok.disabled = true;
      actions.append(cancel, ok);

      dialog.append(h, p, label, actions);
      overlay.append(dialog);
      shadow.append(overlay);
      box.focus();

      const finish = (accepted) => {
        overlay.remove();
        resolve(accepted);
      };
      box.addEventListener("change", () => { ok.disabled = !box.checked; });
      cancel.addEventListener("click", () => finish(false));
      ok.addEventListener("click", () => finish(true));
      overlay.addEventListener("keydown", (e) => {
        if (e.key === "Escape") { finish(false); return; }
        if (e.key === "Tab") {
          // keep focus inside the dialog
          const items = [box, cancel, ok].filter((n) => !n.disabled);
          const i = items.indexOf(shadow.activeElement);
          const next = e.shiftKey ? (i <= 0 ? items.length - 1 : i - 1) : (i + 1) % items.length;
          e.preventDefault();
          items[next].focus();
        }
      });
    });
  }

  // One Desmos panel: its own iframe, kept loaded while hidden so the graph survives
  function makeDesmosView({ title, closeLabel, url, button, rightGap, bottomGap, size }) {
    const panel = makePanel({
      className: "graph-panel",
      title,
      closeLabel,
      onClose: () => { panel.close(); sync(); }
    });
    panel.el.style.width = size.w + "px";
    panel.el.style.height = size.h + "px";

    const foot = document.createElement("div");
    foot.className = "foot";
    const footText = document.createElement("span");
    footText.textContent = "Drag the title to move. Drag the corner to resize.";
    const fallback = document.createElement("a");
    fallback.href = url;
    fallback.target = "_blank";
    fallback.rel = "noopener noreferrer";
    fallback.textContent = "Open in a new tab";
    foot.append(footText, fallback);
    panel.el.append(foot);

    let frame = null;
    function ensureFrame() {
      if (frame) return;
      frame = document.createElement("iframe");
      frame.title = title;
      frame.src = url;
      panel.el.insertBefore(frame, foot);
    }

    button.addEventListener("click", async () => {
      if (panel.isOpen()) {
        panel.close(); // the graph stays loaded, so it is still there when shown again
        sync();
        return;
      }
      if (!(await getAck())) {
        if (!(await askAcknowledgement())) return;
        saveAck();
      }
      ensureFrame();
      const narrow = window.innerWidth < 900;
      panel.open(narrow ? rightGap - 296 : rightGap, bottomGap);
      sync();
    });

    return { panel };
  }

  const graphView = makeDesmosView({
    title: "Graphing calculator (Desmos)",
    closeLabel: "Hide graphing calculator",
    url: DESMOS_2D_URL,
    button: graphBtn,
    rightGap: 16 + 300 + 12,
    bottomGap: 72,
    size: { w: 520, h: 420 }
  });

  const threeDView = makeDesmosView({
    title: "3D calculator (Desmos)",
    closeLabel: "Hide 3D calculator",
    url: DESMOS_3D_URL,
    button: threeDBtn,
    rightGap: 16 + 300 + 12 + 28,
    bottomGap: 72 + 28,
    size: { w: 560, h: 440 }
  });

  // Calculator panels start closed on every fresh load or page reload.
  notifyCalcState(false);
  shadow.append(graphView.panel.el, threeDView.panel.el, calcPanel.el, launcher);
  document.documentElement.append(host);
})();
