const API_BASE_URL = "https://webwork-extension.onrender.com";

// Add near the top of popup.js
const dockRoot = document.currentScript?.getRootNode?.();
const uiRoot =
  dockRoot && dockRoot.host
    ? dockRoot
    : document;

const $ = (id) => uiRoot.getElementById(id) || document.getElementById(id);
const $$ = (sel) => Array.from(uiRoot.querySelectorAll(sel));

const previewToggle = $("enabled");
const protectionToggle = $("protectionEnabled");
const panelToggle = $("floatingPanelEnabled");
const notifToggle = $("restorationNotificationEnabled");
const calculatorToggle = $("calculatorEnabled");

const sessionStatus = $("sessionStatus");
const saveButton = $("saveAnswers");
const restoreButton = $("restoreAnswers");

const STATUS_KEY = "wwlpProtectionStatus";

let activeTabId = null;
let connected = false;
let calcMounted = false;

// ==========================================
// CALCULATOR (WWCalcUI)
// ==========================================

function initCalculator() {
    const appEl = $("app");
    if (!appEl || typeof WWCalcUI === "undefined") return;

    if (!calcMounted) {
        const targetHead = uiRoot === document ? document.head : uiRoot;
        const style = document.createElement("style");
        style.textContent = WWCalcUI.CSS;
        targetHead.append(style);

        WWCalcUI.mount(appEl).focus();
        calcMounted = true;
    } else {
        appEl.querySelector("input, button, [tabindex]")?.focus();
    }
}

// ==========================================
// TAB SWITCHING
// ==========================================

function setupTabs() {
    const buttons = $$(".tab-btn");
    const panels = $$(".tab-panel");

    if (!buttons.length || !panels.length) return;

    function selectTab(tabId) {
        buttons.forEach(btn => {
            btn.classList.toggle("active", btn.dataset.tab === tabId);
        });

        panels.forEach(panel => {
            const active = panel.id === tabId;
            panel.classList.toggle("active", active);
            panel.style.display = active ? "block" : "none";
        });

        if (tabId === "tab-calc") {
            initCalculator();
        }
    }

    buttons.forEach(btn => {
        btn.addEventListener("click", () => {
            if (btn.dataset.tab) {
                selectTab(btn.dataset.tab);
            }
        });
    });

    const defaultTab =
        uiRoot.querySelector(".tab-btn.active")?.dataset.tab ||
        panels[0].id;
    selectTab(defaultTab);
}

setupTabs();

// ==========================================
// PDF EXTRACTOR (FASTAPI /extract-questions)
// ==========================================

const pdfFileInput = $("pdfFileInput");
const pdfFileName = $("pdfFileName");
const pdfFileMeta = $("pdfFileMeta");
const pdfPageBadge = $("pdfPageBadge");
const extractPdfBtn = $("extractPdfBtn");
const clearPdfBtn = $("clearPdfBtn");
const pdfExtractStatus = $("pdfExtractStatus");
const pdfExtractStatusText = $("pdfExtractStatusText");
const pdfResultCard = $("pdfResultCard");
const pdfOutputFile = $("pdfOutputFile");
const pdfOutputSize = $("pdfOutputSize");
const pdfExtractOutput = $("pdfExtractOutput");

const PDF_API_URL = `${API_BASE_URL}/extract-questions`;

function setPdfStatus(state, message) {
    if (pdfExtractStatus) pdfExtractStatus.dataset.state = state;
    if (pdfExtractStatusText) {
        pdfExtractStatusText.textContent = message;
    } else if (pdfExtractStatus) {
        pdfExtractStatus.textContent = message;
    }
}

function formatPdfSize(bytes) {
    if (!Number.isFinite(bytes)) return "—";
    return bytes >= 1024 * 1024
        ? `${(bytes / (1024 * 1024)).toFixed(2)} MB`
        : `${(bytes / 1024).toFixed(1)} KB`;
}

pdfFileInput?.addEventListener("change", () => {
    const file = pdfFileInput.files?.[0];
    if (pdfPageBadge) pdfPageBadge.hidden = true;
    if (!file) {
        if (pdfFileName) pdfFileName.textContent = "Choose a PDF file";
        if (pdfFileMeta) pdfFileMeta.textContent = "PDF files up to textbook size";
        setPdfStatus("info", "No PDF selected yet.");
        return;
    }
    if (pdfFileName) pdfFileName.textContent = file.name;
    if (pdfFileMeta) pdfFileMeta.textContent = `Ready · ${formatPdfSize(file.size)}`;
    setPdfStatus("info", `Selected "${file.name}". Click Extract & Download PDF.`);
});

extractPdfBtn?.addEventListener("click", async () => {
    const file = pdfFileInput?.files?.[0];
    if (!file) {
        setPdfStatus("error", "Please choose a PDF file first.");
        return;
    }

    setPdfStatus("info", `Scanning "${file.name}" for practice questions...`);
    if (extractPdfBtn) extractPdfBtn.disabled = true;
    if (clearPdfBtn) clearPdfBtn.disabled = true;

    try {
        const formData = new FormData();
        formData.append("file", file);

        const res = await fetch(PDF_API_URL, {
            method: "POST",
            body: formData
        });

        if (!res.ok) {
            throw new Error(`Server returned ${res.status}`);
        }

        const foundCount = Number(res.headers.get("X-Questions-Found") ?? "-1");
        const filename =
            foundCount === 0
                ? "practice_questions_none_found.pdf"
                : "practice_questions.pdf";

        const pdfBlob = await res.blob();
        const downloadUrl = URL.createObjectURL(pdfBlob);

        const link = document.createElement("a");
        link.href = downloadUrl;
        link.download = filename;
        document.body.appendChild(link);
        link.click();
        link.remove();
        URL.revokeObjectURL(downloadUrl);

        if (pdfPageBadge) {
            pdfPageBadge.hidden = false;
            pdfPageBadge.textContent =
                foundCount > 0 ? `${foundCount} page(s)` : "0 matches";
        }

        if (pdfResultCard) pdfResultCard.hidden = false;
        if (pdfOutputFile) pdfOutputFile.textContent = filename;
        if (pdfOutputSize) pdfOutputSize.textContent = formatPdfSize(pdfBlob.size);

        if (foundCount === 0) {
            setPdfStatus(
                "empty",
                `Nothing was found in "${file.name}". Downloaded ${filename}.`
            );
            if (pdfExtractOutput) {
                pdfExtractOutput.textContent =
                    "No practice questions matched in the PDF. A summary PDF was downloaded instead.";
            }
        } else if (foundCount > 0) {
            setPdfStatus(
                "success",
                `Found questions on ${foundCount} page(s). Downloaded ${filename}.`
            );
            if (pdfExtractOutput) {
                pdfExtractOutput.textContent =
                    `Extracted ${foundCount} matching page(s) from "${file.name}" into ${filename}.`;
            }
        } else {
            setPdfStatus("success", `Done! Downloaded ${filename}.`);
            if (pdfExtractOutput) {
                pdfExtractOutput.textContent =
                    `Generated ${filename} from "${file.name}".`;
            }
        }
    } catch (err) {
        setPdfStatus(
            "error",
            `Extraction failed: ${err.message}. Check that the backend is awake and reachable.`
        );
    } finally {
        if (extractPdfBtn) extractPdfBtn.disabled = false;
        if (clearPdfBtn) clearPdfBtn.disabled = false;
    }
});

clearPdfBtn?.addEventListener("click", () => {
    if (pdfFileInput) pdfFileInput.value = "";
    if (pdfFileName) pdfFileName.textContent = "Choose a PDF file";
    if (pdfFileMeta) pdfFileMeta.textContent = "PDF files up to textbook size";
    if (pdfPageBadge) pdfPageBadge.hidden = true;
    if (pdfResultCard) pdfResultCard.hidden = true;
    if (pdfOutputFile) pdfOutputFile.textContent = "—";
    if (pdfOutputSize) pdfOutputSize.textContent = "—";
    if (pdfExtractOutput) pdfExtractOutput.textContent = "";
    setPdfStatus("info", "No PDF selected yet.");
});

// ==========================================
// QUESTION STATISTICS
// ==========================================

const refreshStatsBtn = $("refreshStatsBtn");
const statsStatus = $("statsStatus");
const statsList = $("statsList");
const STATS_API_URL = `${API_BASE_URL}/statistics`;

let popupPinnedHomework = "";
let popupHomeworks = [];
let popupTotalQuestions = 0;
let popupHwSelect = null;

function ensurePopupHomeworkSelector() {
    const container = statsList?.closest(".card") || statsList?.parentElement;
    if (!container || !statsList) return null;
    if (popupHwSelect) return popupHwSelect;

    const bar = document.createElement("div");
    bar.className = "ww-stats-filter-bar";

    const label = document.createElement("label");
    label.textContent = "Assignment";
    label.className = "ww-stats-filter-label";

    const select = document.createElement("select");
    select.className = "ww-stats-filter-select";

    select.addEventListener("change", () => {
        popupPinnedHomework = select.value;
        chrome.storage.local.set({ pinnedHomework: popupPinnedHomework });
        renderPopupHomeworkGroups();
    });

    bar.append(label, select);
    container.insertBefore(bar, statsList);
    popupHwSelect = select;
    return popupHwSelect;
}

function renderPopupHomeworkGroups() {
    if (!statsStatus || !statsList) return;
    statsList.innerHTML = "";

    if (!popupTotalQuestions && !popupHomeworks.length) {
        statsStatus.textContent = "No question completions recorded yet.";
        return;
    }

    const select = ensurePopupHomeworkSelector();
    if (select) {
        const names = popupHomeworks.map(g => g.homework);
        if (popupPinnedHomework && !names.includes(popupPinnedHomework)) {
            popupPinnedHomework = "";
        }
        select.innerHTML = "";

        const allOpt = document.createElement("option");
        allOpt.value = "";
        allOpt.textContent = "All assignments";
        select.appendChild(allOpt);

        names.forEach(name => {
            const opt = document.createElement("option");
            opt.value = name;
            opt.textContent = name;
            select.appendChild(opt);
        });
        select.value = popupPinnedHomework;
    }

    const visibleGroups = popupPinnedHomework
        ? popupHomeworks.filter(g => g.homework === popupPinnedHomework)
        : [...popupHomeworks];

    const visibleQuestionCount = visibleGroups.reduce(
        (sum, g) => sum + (Array.isArray(g.questions) ? g.questions.length : Number(g.question_count || 0)),
        0
    );

    statsStatus.textContent = popupPinnedHomework
        ? `${popupPinnedHomework}: ${visibleQuestionCount} question(s)`
        : `Showing ${visibleQuestionCount} question(s) across ${visibleGroups.length} assignment(s)`;

    visibleGroups.forEach(group => {
        const section = document.createElement("div");
        section.className = "ww-hw-card";

        const header = document.createElement("div");
        header.className = "ww-hw-header";
        header.innerHTML = `
            <div class="ww-hw-title-row">
                <span class="ww-hw-name">${group.homework}</span>
                <span class="ww-hw-count">${group.question_count}Q</span>
            </div>
            <div class="ww-hw-metrics">
                <span>Avg ${Number(group.avg_attempts).toFixed(1)} tries</span>
                <span>·</span>
                <span>${Math.round(Number(group.avg_time))}s avg</span>
            </div>
        `;
        section.appendChild(header);

        const qWrap = document.createElement("div");
        qWrap.className = "ww-hw-questions";

        (group.questions || []).forEach(q => {
            const diff = String(q.difficulty || "pending").toLowerCase();
            const item = document.createElement("div");
            item.className = "ww-q-row";
            item.innerHTML = `
                <div class="ww-q-main">
                    <div class="ww-q-title">${q.question_id}</div>
                    <div class="ww-q-sub">
                        ${Number(q.avg_attempts).toFixed(1)} tries · ${Math.round(Number(q.avg_time))}s · ${q.correct_users} users
                    </div>
                </div>
                <span class="badge badge-${diff}">${diff}</span>
            `;
            qWrap.appendChild(item);
        });

        section.appendChild(qWrap);
        statsList.appendChild(section);
    });
}

async function loadStatistics() {
    if (!statsStatus || !statsList) return;
    statsStatus.textContent = "Loading statistics...";
    statsList.innerHTML = "";

    try {
        const res = await fetch(STATS_API_URL);
        if (!res.ok) throw new Error(`Server returned ${res.status}`);
        const data = await res.json();
        const questions = Array.isArray(data.questions) ? data.questions : [];
        popupTotalQuestions = questions.length;
        popupHomeworks = Array.isArray(data.homeworks) ? data.homeworks : [];

        renderPopupHomeworkGroups();
    } catch (err) {
        statsStatus.textContent = `Could not load stats: ${err.message}`;
    }
}

chrome.storage.local.get({ pinnedHomework: "" }, res => {
    popupPinnedHomework = res.pinnedHomework || "";
    if (popupHwSelect) popupHwSelect.value = popupPinnedHomework;
    renderPopupHomeworkGroups();
});

refreshStatsBtn?.addEventListener("click", loadStatistics);
uiRoot.querySelector('[data-tab="tab-stats"]')?.addEventListener("click", loadStatistics);

// ==========================================
// LOAD & SAVE SETTINGS
// ==========================================

function loadSettings() {
    chrome.storage.local.get(
        [
            "previewEnabled",
            "protectionEnabled",
            "dockedPanelOpen",
            "restorationNotificationEnabled",
            "calculatorEnabled"
        ],
        result => {
            if (previewToggle) {
                previewToggle.checked =
                    result.previewEnabled === undefined
                        ? true
                        : result.previewEnabled;
            }

            if (protectionToggle) {
                protectionToggle.checked =
                    result.protectionEnabled === undefined
                        ? true
                        : result.protectionEnabled;
            }

            if (panelToggle) {
                panelToggle.checked =
                    result.dockedPanelOpen === undefined
                        ? true
                        : result.dockedPanelOpen;
            }

            if (notifToggle) {
                notifToggle.checked =
                    result.restorationNotificationEnabled === undefined
                        ? true
                        : result.restorationNotificationEnabled;
            }

            if (calculatorToggle) {
                calculatorToggle.checked =
                    result.calculatorEnabled === undefined
                        ? true
                        : result.calculatorEnabled;
            }
        }
    );
}

function bindSettingListeners() {
    previewToggle?.addEventListener("change", () => {
        chrome.storage.local.set({
            previewEnabled: previewToggle.checked
        });
    });

    protectionToggle?.addEventListener("change", () => {
        chrome.storage.local.set({
            protectionEnabled: protectionToggle.checked
        });
    });

    panelToggle?.addEventListener("change", () => {
        chrome.storage.local.set({
            dockedPanelOpen: panelToggle.checked
        });
    });

    notifToggle?.addEventListener("change", () => {
        chrome.storage.local.set({
            restorationNotificationEnabled: notifToggle.checked
        });
    });

    calculatorToggle?.addEventListener("change", () => {
        chrome.storage.local.set({
            calculatorEnabled: calculatorToggle.checked
        });
    });
}

// ==========================================
// STATUS DISPLAY
// ==========================================

function displayStatus(message) {
    if (sessionStatus) {
        sessionStatus.textContent = message;
    }
}

function setControlsEnabled(enabled) {
    if (saveButton) saveButton.disabled = !enabled;
    if (restoreButton) restoreButton.disabled = !enabled;
}

// ==========================================
// SEND COMMANDS TO THE ACTIVE TAB
// ==========================================

function sendCommand(action) {
    if (!connected || activeTabId === null) {
        displayStatus("Open a WeBWorK question page first.");
        return;
    }

    chrome.tabs.sendMessage(
        activeTabId,
        { action },
        response => {
            if (chrome.runtime.lastError) {
                connected = false;
                setControlsEnabled(false);

                displayStatus(
                    "Connection lost. Refresh the WeBWorK page."
                );
                return;
            }

            if (response && response.message) {
                displayStatus(response.message);

                if (
                    action === "SAVE_ANSWERS_NOW" &&
                    response.ok &&
                    restoreButton
                ) {
                    restoreButton.disabled = false;
                }
            }
        }
    );
}

// ==========================================
// CHECK THE ACTIVE TAB
// ==========================================

function checkActiveTab() {
    setControlsEnabled(false);

    displayStatus(
        "Checking for an open WeBWorK question..."
    );

    chrome.tabs.query(
        { active: true, currentWindow: true },
        tabs => {
            const tab = tabs[0];

            if (!tab || !tab.id || !tab.url) {
                displayStatus(
                    "Could not identify the active tab."
                );
                return;
            }

            const isWeBWorK =
                tab.url.startsWith(
                    "https://webwork.elearning.ubc.ca/webwork2/"
                );

            if (!isWeBWorK) {
                displayStatus(
                    "Open a WeBWorK question page to use answer protection."
                );
                return;
            }

            activeTabId = tab.id;

            chrome.tabs.sendMessage(
                activeTabId,
                { action: "GET_STATUS" },
                response => {
                    if (chrome.runtime.lastError || !response) {
                        connected = false;
                        setControlsEnabled(false);

                        displayStatus(
                            "WeBWorK page found, but protection could not connect. Refresh the question page."
                        );
                        return;
                    }

                    connected = true;

                    if (response.answerCount === 0) {
                        setControlsEnabled(false);

                        displayStatus(
                            "This page does not appear to contain answer fields."
                        );
                        return;
                    }

                    setControlsEnabled(true);

                    if (restoreButton) {
                        restoreButton.disabled = !response.hasBackup;
                    }

                    if (response.hasBackup) {
                        const savedTime =
                            new Date(
                                response.manualSavedAt
                            ).toLocaleTimeString();

                        displayStatus(
                            "Connected. " +
                            response.answerCount +
                            " answer fields found. Manual snapshot saved at " +
                            savedTime + "."
                        );
                    } else {
                        displayStatus(
                            "Connected. " +
                            response.answerCount +
                            " answer fields found. No manual snapshot exists yet."
                        );
                    }
                }
            );
        }
    );
}

// ==========================================
// BUTTON ACTIONS
// ==========================================

saveButton?.addEventListener("click", () => {
    sendCommand("SAVE_ANSWERS_NOW");
});

restoreButton?.addEventListener("click", () => {
    sendCommand("RESTORE_ANSWERS");
});

// ==========================================
// STORAGE SYNC
// ==========================================

chrome.storage.onChanged.addListener((changes, area) => {
    if (area !== "local") return;

    if (changes.dockedPanelOpen && panelToggle) {
        panelToggle.checked = changes.dockedPanelOpen.newValue !== false;
    }

    if (changes.restorationNotificationEnabled && notifToggle) {
        notifToggle.checked =
            changes.restorationNotificationEnabled.newValue !== false;
    }

    if (changes[STATUS_KEY]) {
        const status = changes[STATUS_KEY].newValue;
        if (status && status.message) {
            displayStatus(status.message);
        }
    }

    if (changes.wwCalcOpen?.newValue === true) {
        window.close();
    }
});

// ==========================================
// INITIALIZE
// ==========================================

loadSettings();
bindSettingListeners();
checkActiveTab();