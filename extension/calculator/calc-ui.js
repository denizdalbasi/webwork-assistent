// Calculator UI: a type-in field plus a physical-style keypad.
// Used by the toolbar popup and by the on-page calculator panel.
(() => {
  "use strict";

  const CSS = `
.wwc {
  box-sizing: border-box;
  width: 100%;
  padding: 12px;
  background: #2b3441;
  color: #f3f6f9;
  font: 14px/1.3 system-ui, -apple-system, "Segoe UI", sans-serif;
}
.wwc *, .wwc *::before, .wwc *::after { box-sizing: border-box; }

.wwc-screen {
  padding: 8px 10px 10px;
  border-radius: 6px;
  background: #e4ebe6;
  color: #16202a;
  box-shadow: inset 0 2px 4px rgba(0, 0, 0, 0.25);
}
.wwc-badge {
  float: left;
  margin: 2px 0 0;
  padding: 1px 6px;
  border-radius: 3px;
  background: #16202a;
  color: #e4ebe6;
  font: 700 11px ui-monospace, "SF Mono", Consolas, monospace;
}
.wwc-history {
  list-style: none;
  margin: 0 0 4px;
  padding: 0;
  max-height: 84px;
  overflow-y: auto;
}
.wwc-history:empty { display: none; }
.wwc-history button {
  display: block;
  width: 100%;
  padding: 2px 0;
  border: 0;
  background: transparent;
  color: #53616d;
  font: 13px ui-monospace, "SF Mono", Consolas, monospace;
  text-align: right;
  cursor: pointer;
  overflow-wrap: anywhere;
}
.wwc-history button:hover { color: #16202a; }
.wwc-history button:focus-visible { outline: 2px solid #1f5fae; outline-offset: 1px; }
.wwc-history .wwc-res { font-weight: 700; color: #16202a; }
.wwc-history .wwc-tag { font-size: 11px; color: #6c7a85; }

.wwc-expr {
  display: block;
  width: 100%;
  margin: 0;
  padding: 4px 0;
  border: 0;
  border-bottom: 2px solid transparent;
  background: transparent;
  color: #16202a;
  font: 22px ui-monospace, "SF Mono", Consolas, monospace;
  text-align: right;
  outline: none;
}
.wwc-expr::placeholder { font-size: 13px; color: #6c7a85; }
.wwc-expr:focus { border-bottom-color: #1f5fae; }
.wwc-expr.wwc-invalid { border-bottom-color: #b3261e; }

.wwc-error {
  margin: 6px 0 0;
  padding: 6px 8px;
  border-radius: 4px;
  background: #f7d9d6;
  color: #8c1d18;
  font-size: 13px;
}
.wwc-error[hidden] { display: none; }

.wwc-mode {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 6px;
  margin-top: 12px;
}
.wwc-mode button {
  margin: 0;
  padding: 7px 0;
  border: 1px solid #465263;
  border-radius: 6px;
  background: transparent;
  color: #cfd8e2;
  font: 600 13px system-ui, -apple-system, "Segoe UI", sans-serif;
  cursor: pointer;
}
.wwc-mode button:hover { background: #353f4c; }
.wwc-mode button[aria-pressed="true"] { background: #2f7ad1; border-color: #2f7ad1; color: #fff; }
.wwc-mode button:focus-visible { outline: 2px solid #ffffff; outline-offset: 2px; }

.wwc-note {
  margin: 10px 0 0;
  color: #aab6c3;
  font-size: 12px;
  line-height: 1.4;
}

.wwc-keys {
  display: grid;
  grid-template-columns: repeat(4, 1fr);
  grid-auto-rows: 42px;
  gap: 6px;
  margin-top: 12px;
}
.wwc-key {
  margin: 0;
  padding: 0;
  border: 0;
  border-radius: 6px;
  background: #465263;
  color: #f3f6f9;
  font: 600 17px system-ui, -apple-system, "Segoe UI", sans-serif;
  box-shadow: 0 2px 0 #1c232d;
  cursor: pointer;
}
.wwc-key:hover { filter: brightness(1.12); }
.wwc-key:active { transform: translateY(2px); box-shadow: none; }
.wwc-key:focus-visible { outline: 2px solid #ffffff; outline-offset: 2px; }
.wwc-fn  { background: #353f4c; color: #cfd8e2; font-size: 14px; }
.wwc-op  { background: #5b6b82; }
.wwc-ctl { background: #7a4a3a; }
.wwc-eq  { background: #2f7ad1; grid-row: span 2; font-size: 24px; }
.wwc-wide { grid-column: span 2; }
`;

  // label, text to insert, kind, accessible name, extra class
  // kind: "operand" starts something new after a result; "op" continues from the result.
  const KEYS = [
    ["sin", "sin(", "operand", "sine", "wwc-fn"],
    ["cos", "cos(", "operand", "cosine", "wwc-fn"],
    ["tan", "tan(", "operand", "tangent", "wwc-fn"],
    ["√", "sqrt(", "operand", "square root", "wwc-fn"],
    ["ln", "ln(", "operand", "natural logarithm", "wwc-fn"],
    ["log10", "log10(", "operand", "logarithm base 10", "wwc-fn"],
    ["π", "pi", "operand", "pi", "wwc-fn"],
    ["e", "e", "operand", "Euler's number", "wwc-fn"],
    ["(", "(", "operand", "open parenthesis", "wwc-fn"],
    [")", ")", "op", "close parenthesis", "wwc-fn"],
    ["^", "^", "op", "power", "wwc-op"],
    ["!", "!", "op", "factorial", "wwc-fn"],
    ["C", null, "clear", "clear", "wwc-ctl"],
    ["⌫", null, "back", "backspace", "wwc-ctl"],
    ["÷", "/", "op", "divide", "wwc-op"],
    ["×", "*", "op", "multiply", "wwc-op"],
    ["7", "7", "operand", "7", ""],
    ["8", "8", "operand", "8", ""],
    ["9", "9", "operand", "9", ""],
    ["−", "-", "op", "subtract", "wwc-op"],
    ["4", "4", "operand", "4", ""],
    ["5", "5", "operand", "5", ""],
    ["6", "6", "operand", "6", ""],
    ["+", "+", "op", "add", "wwc-op"],
    ["1", "1", "operand", "1", ""],
    ["2", "2", "operand", "2", ""],
    ["3", "3", "operand", "3", ""],
    ["=", null, "equals", "equals", "wwc-eq"],
    ["0", "0", "operand", "0", "wwc-wide"],
    [".", ".", "operand", "decimal point", ""]
  ];

  function el(tag, cls, attrs) {
    const n = document.createElement(tag);
    if (cls) n.className = cls;
    if (attrs) Object.entries(attrs).forEach(([k, v]) => n.setAttribute(k, v));
    return n;
  }

  function mount(container) {
    const { evaluate, formatResult, CalcError } = globalThis.WWCalc;

    const root = el("div", "wwc");
    const screen = el("div", "wwc-screen");
    const history = el("ol", "wwc-history", { "aria-label": "Previous calculations", "aria-live": "polite" });
    const input = el("input", "wwc-expr", {
      type: "text",
      autocomplete: "off",
      spellcheck: "false",
      placeholder: "Type or tap keys",
      "aria-label": "Expression"
    });
    const error = el("p", "wwc-error", { role: "alert" });
    error.hidden = true;
    screen.append(history, input, error);

    const badge = el("span", "wwc-badge", { "aria-hidden": "true" });
    screen.prepend(badge);

    // Angle mode switch + note about what the calculator is currently using
    const modeBar = el("div", "wwc-mode", { role: "group", "aria-label": "Angle mode" });
    const radBtn = el("button", "", { type: "button" });
    radBtn.textContent = "Radians";
    const degBtn = el("button", "", { type: "button" });
    degBtn.textContent = "Degrees";
    modeBar.append(radBtn, degBtn);

    const note = el("p", "wwc-note", { role: "status" });

    const keys = el("div", "wwc-keys");
    KEYS.forEach(([label, insert, kind, aria, cls]) => {
      const b = el("button", "wwc-key " + cls, { type: "button", "aria-label": aria });
      b.textContent = label;
      b.addEventListener("click", () => press(insert, kind));
      keys.append(b);
    });

    root.append(screen, modeBar, keys, note);
    container.append(root);

    let justEvaluated = false;

    // ---- angle mode (shared between the popup and the on-page calculator) ----
    const ANGLE_KEY = "wwCalcAngle";
    let angle = "rad"; // WeBWorK works in radians, so that is the default

    const NOTES = {
      rad:
        "Using radians for sin, cos, tan and their inverses, the same as WeBWorK. " +
        "log is the natural log; log10 is base 10.",
      deg:
        "Using degrees for sin, cos, tan and their inverses. WeBWorK expects radians, " +
        "so switch back before entering answers there. log is the natural log; log10 is base 10."
    };

    function renderAngle() {
      radBtn.setAttribute("aria-pressed", String(angle === "rad"));
      degBtn.setAttribute("aria-pressed", String(angle === "deg"));
      badge.textContent = angle === "deg" ? "DEG" : "RAD";
      note.textContent = NOTES[angle];
    }

    function setAngle(next, save) {
      angle = next;
      renderAngle();
      if (save) {
        try { chrome.storage.local.set({ [ANGLE_KEY]: next }); } catch (_) { /* not persisted */ }
      }
      input.focus();
    }

    radBtn.addEventListener("click", () => setAngle("rad", true));
    degBtn.addEventListener("click", () => setAngle("deg", true));
    renderAngle();

    try {
      chrome.storage.local.get(ANGLE_KEY, (r) => {
        if (r && (r[ANGLE_KEY] === "rad" || r[ANGLE_KEY] === "deg")) {
          angle = r[ANGLE_KEY];
          renderAngle();
        }
      });
      chrome.storage.onChanged.addListener((changes, area) => {
        const c = changes[ANGLE_KEY];
        if (area === "local" && c && c.newValue !== angle && (c.newValue === "rad" || c.newValue === "deg")) {
          angle = c.newValue;
          renderAngle();
        }
      });
    } catch (_) { /* storage unavailable: session-only setting */ }

    function showError(message) {
      error.textContent = "Invalid expression: " + message;
      error.hidden = false;
      input.classList.add("wwc-invalid");
      input.setAttribute("aria-invalid", "true");
    }

    function clearError() {
      error.hidden = true;
      error.textContent = "";
      input.classList.remove("wwc-invalid");
      input.removeAttribute("aria-invalid");
    }

    function addHistory(expression, result, usedAngle) {
      const li = el("li");
      const b = el("button", "", { type: "button", title: "Use this result" });
      b.append(document.createTextNode(expression + " = "));
      const r = el("span", "wwc-res");
      r.textContent = result;
      b.append(r);
      if (usedAngle) {
        const tag = el("span", "wwc-tag");
        tag.textContent = " " + usedAngle.toUpperCase();
        b.append(tag);
      }
      b.addEventListener("click", () => {
        input.value = result;
        justEvaluated = true;
        clearError();
        input.focus();
      });
      li.append(b);
      history.append(li);
      history.scrollTop = history.scrollHeight;
    }

    function submit() {
      const expression = input.value.trim();
      if (!expression) return;
      try {
        const result = formatResult(evaluate(expression, { angle }));
        clearError();
        // Note the angle mode next to anything that used trig, so old lines stay unambiguous
        const usesTrig = /(sin|cos|tan|sec|csc|cot)/i.test(expression);
        addHistory(expression, result, usesTrig ? angle : null); // previous input moves a line above
        input.value = result;           // result shown in the same field
        justEvaluated = true;
        input.setSelectionRange(result.length, result.length);
      } catch (err) {
        showError(err instanceof CalcError ? err.message : "Could not evaluate that");
      }
    }

    function insertText(text) {
      const start = input.selectionStart ?? input.value.length;
      const end = input.selectionEnd ?? input.value.length;
      input.setRangeText(text, start, end, "end");
    }

    function press(insert, kind) {
      clearError();
      if (kind === "equals") { submit(); input.focus(); return; }
      if (kind === "clear") {
        if (input.value === "") history.replaceChildren(); // second press clears history
        input.value = "";
        justEvaluated = false;
        input.focus();
        return;
      }
      if (kind === "back") {
        const s = input.selectionStart, e = input.selectionEnd;
        if (s !== e) input.setRangeText("", s, e, "end");
        else if (s > 0) input.setRangeText("", s - 1, s, "end");
        justEvaluated = false;
        input.focus();
        return;
      }
      if (justEvaluated) {
        if (kind === "operand") input.value = "";
        input.setSelectionRange(input.value.length, input.value.length);
        justEvaluated = false;
      }
      insertText(insert);
      input.focus();
    }

    input.addEventListener("keydown", (e) => {
      if (e.key === "Enter") {
        e.preventDefault();
        submit();
        return;
      }
      // After a result: a number/name starts fresh, an operator continues from the result.
      if (justEvaluated && !e.ctrlKey && !e.metaKey && !e.altKey && /^[0-9A-Za-z.(π]$/.test(e.key)) {
        input.value = "";
      }
      if (e.key.length === 1 || e.key === "Backspace" || e.key === "Delete") justEvaluated = false;
    });

    input.addEventListener("input", clearError);

    return { input, focus: () => input.focus() };
  }

  globalThis.WWCalcUI = { mount, CSS };
})();
