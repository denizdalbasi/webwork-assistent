// Practice mode for WeBWorK problem pages (content script).
(() => {
  "use strict";

  // ---------------------------------------------------------------------------
  // CONFIG: WeBWorK's markup differs between versions/themes. If something does
  // not work on your course's server, this is the only block you should need to edit.
  // ---------------------------------------------------------------------------
  const CONFIG = {
    // The problem form
    formSelectors: ["#problemMainForm", "form[name='problemMainForm']"],

    // Fields where the student types/selects an answer
    answerFieldSelector:
      "[name*='AnSwEr']:not([name^='previous_']):not([type='hidden'])",

    // Everything on the page that displays the student's earlier answers or results.
    // These are hidden (not deleted) in practice mode and un-hidden on exit.
    displayedAnswerSelectors: [
      ".attemptResults",
      ".attemptResultsSummary",
      ".ResultsWithError",
      ".ResultsWithoutError",
      "#output_summary",
      ".latexentry",
      ".ww-feedback-btn",
      "#preview",
      ".MathPreview",
      ".preview-box"
    ],

    // Button used to check a practice answer. "Check Answers" evaluates an answer
    // without the "Submit Answers" button's recording step.
    checkButtonName: "checkAnswers",

    // If the page has no Check Answers button (like many courses), practice answers
    // are checked with the normal "Submit Answers" button, exactly as WeBWorK would
    // do it. That means each check counts as an attempt. Set to false to refuse instead.
    allowRecordedSubmitFallback: true,
    fallbackButtonName: "submitAnswers",

    // Classes WeBWorK puts on answer boxes after grading (green/red borders).
    // Removed during practice mode and put back on exit.
    resultClasses: ["correct", "incorrect", "partially-correct", "is-valid", "is-invalid"],

    // Regexes used to read the server's response after a practice check
    allCorrectPattern: /all of the (gradeable )?answers above are correct/i,
    scorePattern: /score on this attempt is\s*(\d+(?:\.\d+)?)\s*%/i,
    notCorrectPattern: /(not correct|incorrect)/i,

    // Regex to read "You have attempted this problem N times" from the page
    attemptsPattern: /attempted this problem\s+(\d+)\s+time/i
  };

  const form = CONFIG.formSelectors.map((s) => document.querySelector(s)).find(Boolean);
  if (!form || !form.querySelector(CONFIG.answerFieldSelector)) return; // not a problem page

  const STORAGE_KEY = "wwPracticeSubmitted:" + location.origin + location.pathname;

  function getAssignmentKey() {
    const parts = location.pathname.split("/").filter(Boolean);
    // Typical WeBWorK URL: /webwork2/<course>/<set>/<problem>/
    const course = parts[1] || "defaultCourse";
    const set =
      document.querySelector("input[name='set']")?.value?.trim() ||
      parts[2] ||
      "defaultSet";
    return `wwPracticeAssignment:${location.origin}:${course}:${set}`;
  }

  const ASSIGNMENT_KEY = getAssignmentKey();

  const state = { active: false, busy: false, snapshot: null };

  // ---------------------------------------------------------------------------
  // Assignment-level practice mode persistence
  // ---------------------------------------------------------------------------
  function getAssignmentPracticeMode() {
    return new Promise((resolve) => {
      try {
        chrome.storage.local.get(ASSIGNMENT_KEY, (res) => {
          resolve(Boolean(res && res[ASSIGNMENT_KEY]));
        });
      } catch (_) {
        resolve(false);
      }
    });
  }

  function setAssignmentPracticeMode(enabled) {
    return new Promise((resolve) => {
      try {
        chrome.storage.local.set({ [ASSIGNMENT_KEY]: Boolean(enabled) }, resolve);
      } catch (_) {
        resolve();
      }
    });
  }

  // ---------------------------------------------------------------------------
  // Eligibility: has the student already submitted an answer to this question?
  // ---------------------------------------------------------------------------
  function pageShowsAttempt() {
    if (form.ownerDocument.querySelector(".attemptResults")) return true;
    const m = CONFIG.attemptsPattern.exec(document.body.innerText || "");
    return !!m && parseInt(m[1], 10) > 0;
  }

  function storedAttempt() {
    return new Promise((resolve) => {
      try {
        chrome.storage.local.get(STORAGE_KEY, (r) => resolve(!!(r && r[STORAGE_KEY])));
      } catch (_) {
        resolve(false);
      }
    });
  }

  function rememberAttempt() {
    try {
      chrome.storage.local.set({ [STORAGE_KEY]: true });
    } catch (_) { /* storage unavailable: page signals still work */ }
  }

  async function isEligible() {
    return pageShowsAttempt() || (await storedAttempt());
  }

  // Remember real submissions so eligibility survives a fresh page load
  function noteRealSubmission(submitter) {
    const name = submitter && submitter.name;
    if (name === "submitAnswers" || name === "checkAnswers") rememberAttempt();
  }

  // ---------------------------------------------------------------------------
  // Snapshot / restore: this is what makes exit and correct-answer restore "exact"
  // ---------------------------------------------------------------------------
  const fields = () => Array.from(form.querySelectorAll(CONFIG.answerFieldSelector));
  const displayed = () =>
    Array.from(document.querySelectorAll(CONFIG.displayedAnswerSelectors.join(",")));

  function takeSnapshot() {
    return {
      controls: fields().map((el) => ({
        el,
        value: el.value,
        className: el.className,
        checked: el.checked,
        selectedIndex: el.selectedIndex
      })),
      // Only elements we actually hide are recorded, so restore never un-hides
      // something that was already hidden before practice mode started.
      hidden: displayed().filter((el) => !el.classList.contains("ww-practice-hidden"))
    };
  }

  function fire(el) {
    el.dispatchEvent(new Event("input", { bubbles: true }));
    el.dispatchEvent(new Event("change", { bubbles: true }));
  }

  function clearFields(snapshot) {
    snapshot.controls.forEach(({ el }) => {
      CONFIG.resultClasses.forEach((c) => el.classList.remove(c));
      if (el.tagName === "SELECT") el.selectedIndex = 0;
      else if (el.type === "radio" || el.type === "checkbox") el.checked = false;
      else el.value = "";
    });
  }

  function restoreSnapshot(snapshot) {
    snapshot.controls.forEach(({ el, value, className, checked, selectedIndex }) => {
      el.className = className;
      if (el.tagName === "SELECT") el.selectedIndex = selectedIndex;
      else if (el.type === "radio" || el.type === "checkbox") el.checked = checked;
      else el.value = value;
      fire(el);
    });
    snapshot.hidden.forEach((el) => el.classList.remove("ww-practice-hidden"));

    // Apply the saved values once more on the next tick, in case a page script
    // reset any box right after the first pass.
    setTimeout(() => {
      snapshot.controls.forEach(({ el, value, className, checked, selectedIndex }) => {
        el.className = className;
        if (el.tagName === "SELECT") el.selectedIndex = selectedIndex;
        else if (el.type === "radio" || el.type === "checkbox") el.checked = checked;
        else el.value = value;
      });
    }, 0);
  }

  // ---------------------------------------------------------------------------
  // Toolbar UI
  // ---------------------------------------------------------------------------
  const bar = document.createElement("section");
  bar.className = "ww-practice-bar";
  bar.setAttribute("aria-label", "Practice mode");

  const title = document.createElement("span");
  title.className = "ww-practice-title";

  const startBtn = button("Start practice mode", "start");
  const checkBtn = button("Check practice answer", "check");
  const exitBtn = button("Exit practice mode", "exit");
  exitBtn.classList.add("secondary");

  const help = document.createElement("p");
  help.className = "ww-practice-help";

  const note = document.createElement("p");
  note.className = "ww-practice-note";
  note.setAttribute("role", "status");
  note.hidden = true;

  const row = document.createElement("div");
  row.className = "ww-practice-row";
  row.append(title, startBtn, checkBtn, exitBtn);
  bar.append(row, help, note);
  form.prepend(bar);

  function button(label, id) {
    const b = document.createElement("button");
    b.type = "button"; // never submits the WeBWorK form
    b.textContent = label;
    b.dataset.action = id;
    return b;
  }

  function notify(message, kind) {
    note.textContent = message;
    note.className = "ww-practice-note " + kind;
    note.hidden = false;
  }

  function clearNote() {
    note.hidden = true;
    note.textContent = "";
  }

  async function render() {
    const assignmentActive = await getAssignmentPracticeMode();
    const isOn = state.active || assignmentActive;

    bar.classList.toggle("is-active", isOn);
    startBtn.hidden = isOn;
    checkBtn.hidden = !state.active;
    exitBtn.hidden = !isOn;
    checkBtn.disabled = state.busy;

    if (isOn) {
      title.textContent = "Practice mode is on (assignment)";
      const realSubmit = !form.querySelector(`[name='${CONFIG.checkButtonName}']`);
      help.textContent =
        "Earlier answers and previews are hidden across this assignment. Enter a new answer and check it. " +
        (realSubmit ? "Checking uses Submit Answers, so each check counts as an attempt. " : "") +
        "Exit to turn practice mode off for this assignment.";
    } else {
      title.textContent = "Practice mode";
      const ok = await isEligible();
      startBtn.disabled = !ok;
      startBtn.title = ok ? "" : "Submit an answer to this question first";
      help.textContent = ok
        ? "Turn on practice mode for this assignment to hide earlier answers."
        : "Available after you submit an answer to this question.";
    }
  }

  // ---------------------------------------------------------------------------
  // Activate / deactivate
  // ---------------------------------------------------------------------------
  async function activate({ fromAssignment = false } = {}) {
    if (state.active) return;
    if (!fromAssignment && !(await isEligible())) return;

    await setAssignmentPracticeMode(true);
    state.snapshot = takeSnapshot();
    state.snapshot.hidden.forEach((el) => el.classList.add("ww-practice-hidden"));
    clearFields(state.snapshot);
    state.active = true;
    clearNote();
    await render();
    const first = fields()[0];
    if (first) first.focus();
  }

  async function deactivate(message) {
    await setAssignmentPracticeMode(false);
    if (!state.active) {
      await render();
      return;
    }
    restoreSnapshot(state.snapshot);
    state.snapshot = null;
    state.active = false;
    clearNote();
    await render();
    if (message) notify(message, "correct");
  }

  // ---------------------------------------------------------------------------
  // Submitting a practice answer
  // ---------------------------------------------------------------------------
  function pickSubmitButton() {
    const check = form.querySelector(`[name='${CONFIG.checkButtonName}']`);
    if (check) return { name: check.name, value: check.value };
    if (CONFIG.allowRecordedSubmitFallback) {
      const sub = form.querySelector(`[name='${CONFIG.fallbackButtonName}']`);
      if (sub) return { name: sub.name, value: sub.value };
    }
    return null;
  }

  function hasAnyAnswer() {
    return fields().some((el) =>
      el.type === "radio" || el.type === "checkbox" ? el.checked : el.value.trim() !== ""
    );
  }

  // Returns "correct", "incorrect" or "unknown". Reads only the verdict; the correct
  // answer text in the response is never displayed.
  function judge(doc) {
    const text = doc.body ? doc.body.textContent.replace(/\s+/g, " ") : "";
    const hasClass = (el, names) => names.some((c) => el.classList.contains(c));

    // 1. The graded answer boxes in the server's response
    const graded = fields()
      .map((f) => (f.name ? doc.querySelector(`[name='${f.name}']`) : null))
      .filter(Boolean);
    const GOOD = ["correct", "is-valid"];
    const BAD = ["incorrect", "partially-correct", "is-invalid"];
    if (graded.length) {
      if (graded.some((el) => hasClass(el, BAD))) return "incorrect";
      if (graded.every((el) => hasClass(el, GOOD))) return "correct";
    }

    // 2. The per-answer feedback buttons (check / cross icons)
    const marks = Array.from(doc.querySelectorAll(".ww-feedback-btn"));
    if (marks.length) {
      const cls = (el) => el.className + " " + (el.querySelector("i,svg,span")?.className || "");
      const good = (el) => /success|correct|fa-check/i.test(cls(el)) && !/incorrect/i.test(cls(el));
      const bad = (el) => /danger|incorrect|warning|fa-xmark|fa-times/i.test(cls(el));
      if (marks.some(bad)) return "incorrect";
      if (marks.every(good)) return "correct";
    }

    // 3. The summary text WeBWorK prints after grading
    if (CONFIG.allCorrectPattern.test(text)) return "correct";
    const score = CONFIG.scorePattern.exec(text);
    if (score) return parseFloat(score[1]) >= 100 ? "correct" : "incorrect";
    const areas = doc.querySelectorAll(CONFIG.displayedAnswerSelectors.join(","));
    const areaText = Array.from(areas).map((el) => el.textContent).join(" ");
    if (CONFIG.notCorrectPattern.test(areaText)) return "incorrect";

    return "unknown";
  }

  // Writes what the response looked like to the console so selectors can be fixed
  function logDebug(resp, doc) {
    try {
      const text = doc.body ? doc.body.textContent.replace(/\s+/g, " ") : "";
      const around = (re) => {
        const m = re.exec(text);
        return m ? text.slice(Math.max(0, m.index - 80), m.index + 160) : null;
      };
      console.log("[WW Practice] could not read result", {
        status: resp.status,
        url: resp.url,
        title: doc.title,
        answerBoxClasses: fields().map((f) => {
          const el = f.name ? doc.querySelector(`[name='${f.name}']`) : null;
          return el ? el.className : "(not found in response)";
        }),
        feedbackButtons: Array.from(doc.querySelectorAll(".ww-feedback-btn")).map((e) => e.outerHTML.slice(0, 200)),
        alerts: Array.from(doc.querySelectorAll(".alert")).map((e) => e.textContent.trim().slice(0, 200)),
        scoreText: around(/score/i),
        attemptsText: around(/attempt/i)
      });
    } catch (_) { /* logging must never break practice mode */ }
  }

  // ---------------------------------------------------------------------------
  // Per-part grading. A problem can have several answer boxes; "everything correct"
  // (needed for 100% on all-or-nothing problems) means every one of them is correct.
  // ---------------------------------------------------------------------------
  function groupedFields() {
    const map = new Map();
    fields().forEach((el) => {
      if (!el.name) return;
      if (!map.has(el.name)) map.set(el.name, []);
      map.get(el.name).push(el);
    });
    return Array.from(map.entries()).map(([name, els]) => ({ name, els }));
  }

  const isFilled = (els) =>
    els.some((el) =>
      el.type === "radio" || el.type === "checkbox"
        ? el.checked
        : el.tagName === "SELECT"
          ? el.selectedIndex > 0 && el.value !== ""
          : el.value.trim() !== ""
    );

  function partStatus(name, doc) {
    const hasClass = (el, names) => names.some((c) => el.classList.contains(c));
    const GOOD = ["correct", "is-valid"];
    const BAD = ["incorrect", "partially-correct", "is-invalid"];

    const box = doc.querySelector(`[name='${name}']`);
    if (box) {
      if (hasClass(box, BAD)) return "incorrect";
      if (hasClass(box, GOOD)) return "correct";
    }
    // Feedback button tied to this answer (check / cross icon)
    const btn = doc.querySelector(`.ww-feedback-btn[data-answer-id='${name}']`);
    if (btn) {
      const cls = btn.className + " " + (btn.querySelector("i,svg,span")?.className || "");
      if (/danger|incorrect|warning|fa-xmark|fa-times/i.test(cls)) return "incorrect";
      if (/success|correct|fa-check/i.test(cls)) return "correct";
    }
    return "unknown";
  }

  function grade(doc) {
    const parts = groupedFields().map(({ name, els }, i) => ({
      name,
      els,
      number: i + 1,
      answered: isFilled(els),
      status: "blank"
    }));
    parts.forEach((p) => {
      if (p.answered) p.status = partStatus(p.name, doc);
    });

    const answered = parts.filter((p) => p.answered);
    const knowsParts = answered.some((p) => p.status !== "unknown");
    if (knowsParts) {
      // A box we could not classify is treated as not correct: never a false "correct"
      answered.forEach((p) => {
        if (p.status === "unknown") p.status = "incorrect";
      });
      return { parts, allCorrect: answered.length === parts.length && answered.every((p) => p.status === "correct") };
    }

    // No per-box information in the response: fall back to the overall verdict, and
    // only accept "correct" when every box has an answer.
    const overall = judge(doc);
    if (overall === "correct" && answered.length === parts.length) return { parts, allCorrect: true };
    if (overall === "correct" || overall === "incorrect") {
      return { parts, allCorrect: false, legacyIncorrect: overall === "incorrect" };
    }
    return { parts, unreadable: true };
  }

  // Show which boxes are right, without revealing any answer the student did not type
  function applyMarks(result) {
    result.parts.forEach((p) => {
      p.els.forEach((el) => {
        el.classList.remove("ww-practice-correct", "ww-practice-incorrect");
        if (p.status === "correct") el.classList.add("ww-practice-correct");
        else if (p.status === "incorrect") el.classList.add("ww-practice-incorrect");
      });
    });
  }

  function list(nums) {
    return nums.length === 1
      ? "Part " + nums[0]
      : "Parts " + nums.slice(0, -1).join(", ") + " and " + nums[nums.length - 1];
  }

  function summarize(result) {
    const pick = (st) => result.parts.filter((p) => p.status === st).map((p) => p.number);
    const ok = pick("correct"), bad = pick("incorrect"), blank = pick("blank");
    const bits = [];
    if (ok.length) bits.push(`${list(ok)} ${ok.length === 1 ? "is" : "are"} correct.`);
    if (bad.length) bits.push(`${list(bad)} ${bad.length === 1 ? "is" : "are"} incorrect.`);
    if (blank.length) bits.push(`${list(blank)} ${blank.length === 1 ? "has" : "have"} no answer yet.`);
    if (!bits.length) bits.push("That answer is not correct yet.");
    bits.push("Every part must be correct to finish.");
    return bits.join(" ");
  }

  // Practice answers are sent to the server as a real submission, and WeBWorK saves
  // whatever was submitted as the problem's "last answer". So boxes the student did NOT
  // fill in during practice are sent with their ORIGINAL answers; otherwise the server
  // would store them as blank and the original answer would be lost on the next reload.
  // (These boxes are still shown as "no answer yet" and never count toward practice.)
  function keepOriginalsForUnansweredParts(data) {
    groupedFields().forEach(({ name, els }) => {
      if (isFilled(els)) return;
      data.delete(name);
      els.forEach((el) => {
        const saved = state.snapshot.controls.find((c) => c.el === el);
        if (!saved) return;
        if (el.type === "radio" || el.type === "checkbox") {
          if (saved.checked) data.append(name, saved.value);
        } else if (saved.value !== "" || el.tagName !== "SELECT") {
          data.set(name, saved.value);
        }
      });
    });
  }

  async function submitPractice() {
    if (!state.active || state.busy) return;

    if (!hasAnyAnswer()) {
      notify("Enter an answer before checking it.", "info");
      return;
    }

    const btn = pickSubmitButton();
    if (!btn) {
      notify(
        "This course does not offer Check Answers, so practice answers cannot be checked " +
          "without recording an attempt. Exit practice mode to submit normally.",
        "info"
      );
      return;
    }

    state.busy = true;
    await render();
    try {
      const data = new FormData(form);
      keepOriginalsForUnansweredParts(data);
      data.append(btn.name, btn.value);
      const url = new URL(form.getAttribute("action") || location.href, location.href).href;
      const resp = await fetch(url, { method: "POST", body: data, credentials: "same-origin" });
      if (!resp.ok) throw new Error("HTTP " + resp.status);
      const doc = new DOMParser().parseFromString(await resp.text(), "text/html");

      const result = grade(doc);
      if (result.unreadable) {
        logDebug(resp, doc);
        notify(
          "Could not read the result from WeBWorK. Open the browser console (F12) for details, then try again.",
          "info"
        );
      } else {
        applyMarks(result);
        if (result.allCorrect) {
          state.busy = false;
          await deactivate("Everything is correct! Practice mode is off and your page is back as it was.");
          return;
        }
        notify(summarize(result), result.parts.some((p) => p.status === "incorrect") || result.legacyIncorrect
          ? "incorrect" : "info");
      }
    } catch (err) {
      notify("Could not check your answer (" + err.message + "). Check your connection and try again.", "info");
    } finally {
      state.busy = false;
      await render();
    }
  }

  // ---------------------------------------------------------------------------
  // Wiring
  // ---------------------------------------------------------------------------
  startBtn.addEventListener("click", () => activate());
  checkBtn.addEventListener("click", submitPractice);
  exitBtn.addEventListener("click", () => deactivate());

  // While practice mode is on, WeBWorK's own buttons (and Enter) must not do a real
  // page submission, which would reload the page and end practice mode.
  form.addEventListener(
    "submit",
    (e) => {
      if (state.active) {
        e.preventDefault();
        e.stopImmediatePropagation();
        if (e.submitter && e.submitter.name === "previewAnswers") {
          notify("Preview is not available in practice mode.", "info");
        } else {
          submitPractice();
        }
      } else {
        noteRealSubmission(e.submitter);
      }
    },
    true
  );

  if (pageShowsAttempt()) rememberAttempt();

  (async () => {
    if (await getAssignmentPracticeMode()) {
      await activate({ fromAssignment: true });
    } else {
      await render();
    }
  })();
})();