(() => {
    "use strict";

    const API_BASE_URL = "http://localhost:8000";
    // Load KaTeX CSS directly from the Chrome extension.
    const katexStylesheet = document.createElement("link");

    katexStylesheet.rel = "stylesheet";
    katexStylesheet.href = chrome.runtime.getURL("katex.min.css");

    document.head.appendChild(katexStylesheet);

    const PANEL = "wwlp-panel";
    const SELECTOR =
        'input[type="text"], input:not([type]), textarea';

    let enabled = true;

    // Load and apply the user's saved preview dimensions.
    function applySavedPreviewSize(panel) {
        chrome.storage.local.get(
            { wwlpPreviewSize: null },
            result => {
                const size = result.wwlpPreviewSize;

                if (size) {
                    panel.style.width = `${size.width}px`;
                    panel.style.height = `${size.height}px`;
                }
            }
        );
    }

    // Save dimensions when the user finishes resizing.
    function enablePreviewResizing(panel) {
        applySavedPreviewSize(panel);

        let startSize = null;

        panel.addEventListener("pointerdown", event => {
            const rect = panel.getBoundingClientRect();

            // Only activate saving when dragging the bottom-right handle.
            const nearRight = event.clientX >= rect.right - 24;
            const nearBottom = event.clientY >= rect.bottom - 24;

            if (nearRight && nearBottom) {
                startSize = {
                    width: panel.offsetWidth,
                    height: panel.offsetHeight
                };
            } else {
                startSize = null;
            }
        });

        window.addEventListener("pointerup", () => {
            if (!startSize) return;

            const newSize = {
                width: panel.offsetWidth,
                height: panel.offsetHeight
            };

            if (
                newSize.width !== startSize.width ||
                newSize.height !== startSize.height
            ) {
                chrome.storage.local.set({
                    wwlpPreviewSize: newSize
                });
            }

            startSize = null;
        });
    }
    function formatExponentChain(expr) {
        let s = expr;
        const token = "(?:\\([^()]+\\)|[A-Za-z0-9_π]+)";
        const pairRe = new RegExp(`(${token})\\s*\\^\\s*(${token})`);
        
        const chainRe = new RegExp(`(${token}(?:\\s*\\^\\s*${token})+)`, "g");

        return s.replace(chainRe, chain => {
            const parts = chain.split(/\s*\^\s*/);
            if (parts.length < 2) return chain;

            let acc = parts[parts.length - 1];
            for (let i = parts.length - 2; i >= 0; i--) {
                const base = parts[i];
                const cleanAcc =
                    acc.startsWith("(") && acc.endsWith(")") && !acc.slice(1, -1).includes("(")
                        ? acc.slice(1, -1)
                        : acc;
                acc = `${base}^(${cleanAcc})`;
            }
            return acc;
        });
    }

    function toReadablePreview(input) {
        let s = input.trim();
        if (!s) return "";

        s = formatExponentChain(s);
         s = s.replace(
            /\b(sin|cos|tan|asin|acos|atan|arcsin|arccos|arctan|sinh|cosh|tanh|sec|csc|cot|sqrt|ln|log10|log|exp|floor|ceil)\s*(?!\()([A-Za-z0-9π]+(?:\s*[/^·*+-]\s*[A-Za-z0-9π().]+)*)/gi,
            (_, fn, arg) => `${fn.toLowerCase()}(${arg.trim()})`
        );

        const symbols = {
            infinity: "∞",
            inf: "∞",
            pi: "π",
            theta: "θ",
            alpha: "α",
            beta: "β",
            gamma: "γ"
        };

        for (const [word, symbol] of Object.entries(symbols)) {
            s = s.replace(new RegExp("\\b" + word + "\\b", "gi"), symbol);
        }

        s = s.replace(/sqrt\(([^()]*)\)/gi, "√($1)");
        s = s.replace(/\^([A-Za-z0-9]+)/g, "^$1");
        s = s.replace(/\*/g, "·");
        s = s.replace(/\b(sin|cos|tan|ln|log|exp)\(/gi, "$1(");

        return s;
    }


    function toLatex(input) {
        let s = input.trim();

        if (!s) return "";

        // Convert square roots: sqrt(x) -> \sqrt{x}
        s = s.replace(
            /sqrt\(([^()]*)\)/gi,
            "\\sqrt{$1}"
        );

        // Convert powers: x^2 -> x^{2}
        s = s.replace(
            /\^([A-Za-z0-9]+)/g,
            "^{$1}"
        );

        // Convert multiplication: 2*x -> 2 \cdot x
        s = s.replace(/\*/g, " \\cdot ");

        // Convert simple fractions before replacing named symbols with "\" commands,
        // e.g. pi/2 -> \frac{\pi}{2} and 1/pi -> \frac{1}{\pi}.
        const operand = "(\\([^()]+\\)|\\\\[A-Za-z]+|[A-Za-z0-9.]+)";
        s = s.replace(
            new RegExp(`${operand}\\s*\\/\\s*${operand}`, "g"),
            "\\frac{$1}{$2}"
        );

        // Convert common functions: sin(x) -> \sin\left(x\right)
        s = s.replace(
            /\b(sin|cos|tan|ln|log|exp)\(([^()]*)\)/gi,
            "\\$1\\left($2\\right)"
        );

        // Convert common mathematical words into LaTeX symbols.
        const symbols = {
            infinity: "\\infty",
            inf: "\\infty",
            pi: "\\pi",
            theta: "\\theta",
            alpha: "\\alpha",
            beta: "\\beta",
            gamma: "\\gamma"
        };

        for (const [word, symbol] of Object.entries(symbols)) {
            s = s.replace(
                new RegExp("\\b" + word + "\\b", "gi"),
                symbol
            );
        }

        return s;
    }

    function isAnswerField(field) {
        if (
            !(field instanceof HTMLInputElement ||
              field instanceof HTMLTextAreaElement)
        ) {
            return false;
        }

        if (field.disabled || field.readOnly) {
            return false;
        }

        const info =
            `${field.name || ""} ${field.id || ""} ${field.className || ""}`;

        return /answer|ans|math/i.test(info) ||
            !!field.closest("#answers, #problem, .problem-content");
    }

    function renderMathPreview(field, target) {
        const text = toReadablePreview(field.value || "");
        if (!text) {
            target.replaceChildren();
            return;
        }
        target.textContent = text;
    }

    // Update the preview when the answer changes.
    function update(field, panel) {
        if (!enabled) return;

        const target = panel.querySelector(".wwlp-math");

        if (target) {
            renderMathPreview(field, target);
        }
    }

    // Attach a preview panel beneath an answer field.
    function attach(field) {
        if (
            field.dataset.wwlpAttached === "true" ||
            !isAnswerField(field)
        ) {
            return;
        }

        field.dataset.wwlpAttached = "true";

        const panel = document.createElement("div");
        panel.className = PANEL;

        // Enable manual resizing and restore previously saved dimensions.
        enablePreviewResizing(panel);

        const math = document.createElement("div");
        math.className = "wwlp-math";

        panel.appendChild(math);

        // Insert the preview after the entire WeBWorK answer container,
        // rather than inside its horizontal flex layout.
        const answerContainer = field.closest(".mv-container");

        if (answerContainer) {
            answerContainer.insertAdjacentElement("afterend", panel);
        } else {
            field.insertAdjacentElement("afterend", panel);
        }

        field.addEventListener("input", () => {
            update(field, panel);
        });

        field.addEventListener("change", () => {
            update(field, panel);
        });

        update(field, panel);
    }

    // Find answer fields on the page.
    function scan(root = document) {
        if (!enabled) return;

        if (root.matches?.(SELECTOR)) {
            attach(root);
        }

        root.querySelectorAll?.(SELECTOR).forEach(attach);
    }

    // Apply the ON/OFF setting.
    function applyEnabledState() {
        document.querySelectorAll("." + PANEL).forEach(panel => {
            panel.hidden = !enabled;
        });

        if (enabled) {
            scan();
        }
    }

    // Load the saved toggle setting.
    chrome.storage.local.get(
        { previewEnabled: true },
        result => {
            enabled = result.previewEnabled !== false;
            applyEnabledState();
        }
    );

    // Listen for changes made in the popup.
    chrome.storage.onChanged.addListener((changes, area) => {
        if (
            area === "local" &&
            changes.previewEnabled
        ) {
            enabled = changes.previewEnabled.newValue !== false;
            applyEnabledState();
        }
    });

    // Detect answer fields added dynamically.
    const observer = new MutationObserver(mutations => {
        if (!enabled) return;

        mutations.forEach(mutation => {
            mutation.addedNodes.forEach(node => {
                if (node.nodeType === Node.ELEMENT_NODE) {
                    scan(node);
                }
            });
        });
    });

    observer.observe(document.documentElement, {
        childList: true,
        subtree: true
    });

    // Confirm that the local KaTeX script loaded.
    console.log(
        "[WeBWorK Preview] KaTeX available:",
        typeof katex !== "undefined"
    );

    // ==========================================
    // ALWAYS-OPEN FULL POPUP DOCKED PANE
    // ==========================================

    const HOST_ID = "wwlp-full-popup-host";
    const STATS_URL = `${API_BASE_URL}/statistics`;
    const PDF_URL = `${API_BASE_URL}/extract-questions`;
    const PANE_WIDTH = 360;

    async function mountFullPopupPane() {
        if (document.getElementById(HOST_ID) || !document.body) return;

        const host = document.createElement("aside");
        host.id = HOST_ID;
        host.style.cssText = `
            position: fixed;
            top: 12px;
            right: 12px;
            width: ${PANE_WIDTH}px;
            max-width: calc(100vw - 24px);
            max-height: calc(100vh - 24px);
            overflow: hidden;
            display: flex;
            flex-direction: column;
            z-index: 2147483647;
            background: #f8fafc;
            border: 1px solid #cbd5e1;
            border-radius: 12px;
            box-shadow: 0 12px 32px rgba(15, 23, 42, 0.2);
        `;

        const shadow = host.attachShadow({ mode: "open" });

        const styleLink = document.createElement("link");
        styleLink.rel = "stylesheet";
        styleLink.href = chrome.runtime.getURL("popup.css");

        const extraStyle = document.createElement("style");
        extraStyle.textContent = `
            :host {
                display: block;
                background: #f8fafc;
            }
            body {
                width: 100% !important;
                min-height: 0 !important;
                margin: 0 !important;
                background: #f8fafc !important;
            }
            .wwlp-dock-bar {
                display: flex;
                align-items: center;
                justify-content: space-between;
                padding: 10px 10px 6px;
                background: #f1f5f9;
                border-bottom: 1px solid #e2e8f0;
            }
            .wwlp-dock-label {
                font-size: 10px;
                font-weight: 700;
                color: #64748b;
                text-transform: uppercase;
                letter-spacing: 0.06em;
            }
            .wwlp-dock-actions {
                display: flex;
                align-items: center;
                gap: 6px;
            }
            .wwlp-dock-btn {
                padding: 3px 9px;
                font-size: 11px;
                font-weight: 600;
                line-height: 1.2;
                border-radius: 6px;
                background: #ffffff;
                border: 1px solid #cbd5e1;
                color: #334155;
                cursor: pointer;
                transition: background 0.15s ease, color 0.15s ease;
            }
            .wwlp-dock-btn:hover {
                background: #e2e8f0;
                color: #0f172a;
            }
            .wwlp-dock-close {
                padding: 2px 7px;
                font-size: 13px;
                font-weight: 700;
            }
            .wwlp-dock-body {
                background: #f8fafc;
                padding: 12px 18px 18px;
                box-sizing: border-box;
                width: 100%;
            }
            .wwlp-collapsed .wwlp-dock-body {
                display: none !important;
            }
            .wwlp-collapsed .wwlp-dock-bar {
                border-bottom: none;
                padding: 8px 12px;
            }
            .hw-group {
                margin-top: 10px;
                padding: 10px;
                border: 1px solid #cbd5e1;
                border-radius: 8px;
                background: #ffffff;
            }
            .hw-group-header {
                display: flex;
                justify-content: space-between;
                align-items: center;
                margin-bottom: 8px;
                padding-bottom: 6px;
                border-bottom: 1px solid #e2e8f0;
            }
            .stat-item {
                transition: border-color 0.15s ease, background 0.15s ease;
            }
            .stat-item:hover {
                background: #f1f5f9 !important;
                border-color: #cbd5e1 !important;
            }
            .stats-list {
                max-height: 280px !important;
            }
            .stats-list::-webkit-scrollbar {
                width: 6px;
            }
            .stats-list::-webkit-scrollbar-thumb {
                background: #cbd5e1;
                border-radius: 999px;
            }
        `;

        const res = await fetch(chrome.runtime.getURL("popup.html"));
        const htmlText = await res.text();
        const parser = new DOMParser();
        const parsedDoc = parser.parseFromString(htmlText, "text/html");

        const timerStyleLink = styleLink.cloneNode();
        timerStyleLink.href = chrome.runtime.getURL("study/timer.css");
        shadow.append(styleLink, timerStyleLink);
        shadow.appendChild(extraStyle);

        const dockBar = document.createElement("div");
        dockBar.className = "wwlp-dock-bar";

        const dockLabel = document.createElement("span");
        dockLabel.className = "wwlp-dock-label";
        dockLabel.textContent = "";

        const dockActions = document.createElement("div");
        dockActions.className = "wwlp-dock-actions";

        const toggleCollapseBtn = document.createElement("button");
        toggleCollapseBtn.type = "button";
        toggleCollapseBtn.className = "wwlp-dock-btn";
        toggleCollapseBtn.textContent = "Minimize";

        const closePaneBtn = document.createElement("button");
        closePaneBtn.type = "button";
        closePaneBtn.className = "wwlp-dock-btn wwlp-dock-close";
        closePaneBtn.setAttribute("aria-label", "Close panel");
        closePaneBtn.title = "Close panel";
        closePaneBtn.textContent = "×";

        dockActions.append(toggleCollapseBtn, closePaneBtn);
        dockBar.append(dockLabel, dockActions);
        shadow.appendChild(dockBar);

        const dockBody = document.createElement("div");
        dockBody.className = "wwlp-dock-body";
        dockBody.style.cssText = "overflow-y: auto; flex: 1; max-height: calc(100vh - 70px);";
        Array.from(parsedDoc.body.childNodes).forEach(node => {
            dockBody.appendChild(node.cloneNode(true));
        });
        shadow.appendChild(dockBody);

        document.body.appendChild(host);

        let isCollapsed = false;
        let isPaneEnabled = true;
        let hiddenForCalc = false;
        const lockAspectRatio = false;
        let currentPaneWidth = PANE_WIDTH;
        let currentPaneHeight = null;

        const resizeHandle = document.createElement("div");
        resizeHandle.title = "Drag corner to resize (hold Shift to lock aspect ratio)";
        resizeHandle.style.cssText = `
            position: fixed;
            width: 18px;
            height: 18px;
            cursor: nesw-resize;
            z-index: 2147483647;
            background: rgba(37, 99, 235, 0.22);
            border: 1px solid rgba(37, 99, 235, 0.55);
            border-radius: 0 6px 0 6px;
            touch-action: none;
        `;
        document.body.appendChild(resizeHandle);

        function positionResizeHandle() {
            if (!document.body.contains(host) || host.hidden || isCollapsed) {
                resizeHandle.style.display = "none";
                return;
            }
            const r = host.getBoundingClientRect();
            if (r.width === 0 || r.height === 0) {
                resizeHandle.style.display = "none";
                return;
            }
            resizeHandle.style.display = "block";
            resizeHandle.style.left = `${Math.max(4, Math.round(r.left - 4))}px`;
            resizeHandle.style.top = `${Math.min(window.innerHeight - 14, Math.round(r.bottom - 14))}px`;
        }

        function syncLayoutSpacing() {
            const shouldPad =
                isPaneEnabled && !hiddenForCalc && !isCollapsed && window.innerWidth >= 1150;
            const paneW = host.getBoundingClientRect().width || currentPaneWidth;
            document.body.style.paddingRight = shouldPad ? `${Math.round(paneW) + 24}px` : "";
            requestAnimationFrame(positionResizeHandle);
        }

        let dragState = null;
        resizeHandle.addEventListener("pointerdown", e => {
            if (isCollapsed || host.hidden) return;
            e.preventDefault();
            e.stopPropagation();
            const rect = host.getBoundingClientRect();
            dragState = {
                startX: e.clientX,
                startY: e.clientY,
                startW: rect.width,
                startH: rect.height,
                ratio: rect.width / Math.max(1, rect.height)
            };
            resizeHandle.setPointerCapture(e.pointerId);
        });

        resizeHandle.addEventListener("pointermove", e => {
            if (!dragState) return;
            const minW = 280;
            const minH = 220;
            const maxW = Math.max(minW, window.innerWidth - 24);
            const maxH = Math.max(minH, window.innerHeight - 24);

            // Panel is anchored top-right: dragging left increases width, dragging down increases height
            const deltaX = dragState.startX - e.clientX;
            const deltaY = e.clientY - dragState.startY;

            let nextW = Math.min(maxW, Math.max(minW, dragState.startW + deltaX));
            let nextH = Math.min(maxH, Math.max(minH, dragState.startH + deltaY));

            if (lockAspectRatio || e.shiftKey) {
                if (nextW / dragState.ratio > maxH) {
                    nextH = maxH;
                    nextW = Math.max(minW, nextH * dragState.ratio);
                } else {
                    nextH = Math.max(minH, nextW / dragState.ratio);
                    nextW = Math.min(maxW, nextH * dragState.ratio);
                }
            }

            currentPaneWidth = Math.round(nextW);
            currentPaneHeight = Math.round(nextH);

            host.style.width = `${currentPaneWidth}px`;
            host.style.height = `${currentPaneHeight}px`;
            host.style.maxHeight = "none";
            dockBody.style.maxHeight = "none";
            syncLayoutSpacing();
        });

        const endResize = () => {
            if (!dragState) return;
            dragState = null;
            syncLayoutSpacing();
        };
        resizeHandle.addEventListener("pointerup", endResize);
        resizeHandle.addEventListener("pointercancel", endResize);

        function setDockedHiddenForCalc(shouldHide) {
            if (shouldHide) {
                if (isPaneEnabled && !host.hidden) {
                    hiddenForCalc = true;
                    host.hidden = true;
                    syncLayoutSpacing();
                }
            } else {
                hiddenForCalc = false;
                if (isPaneEnabled) {
                    host.hidden = false;
                    syncLayoutSpacing();
                }
            }
        }

        function turnOffDockedPane() {
            isPaneEnabled = false;
            hiddenForCalc = false;
            host.hidden = true;
            syncLayoutSpacing();

            const reopenMsg =
                "Docked panel hidden. Turn on 'Show Docked Panel' in the extension popup to reopen.";

            chrome.storage.local.set({
                dockedPanelOpen: false,
                wwlpProtectionStatus: { message: reopenMsg }
            });

            const statusEl = shadow.querySelector("#sessionStatus");
            if (statusEl) {
                statusEl.textContent = reopenMsg;
            }
        }

        toggleCollapseBtn.addEventListener("click", () => {
            isCollapsed = !isCollapsed;
            host.classList.toggle("wwlp-collapsed", isCollapsed);
            if (isCollapsed) {
                host.style.width = "220px";
                host.style.height = "auto";
            } else {
                host.style.width = `${currentPaneWidth}px`;
                if (currentPaneHeight) {
                    host.style.height = `${currentPaneHeight}px`;
                }
            }
            toggleCollapseBtn.textContent = isCollapsed ? "Expand" : "Minimize";
            syncLayoutSpacing();
        });

        closePaneBtn.addEventListener("click", turnOffDockedPane);

        chrome.storage.local.get({ wwCalcOpen: false }, res => {
            setDockedHiddenForCalc(Boolean(res.wwCalcOpen));
        });

        chrome.storage.onChanged.addListener((changes, area) => {
            if (area === "local" && changes.wwCalcOpen) {
                setDockedHiddenForCalc(Boolean(changes.wwCalcOpen.newValue));
            }
        });

        window.addEventListener("resize", syncLayoutSpacing);

        wireDockedPopupEvents(shadow, host, visible => {
            isPaneEnabled = visible;
            host.hidden = !visible || hiddenForCalc;
            syncLayoutSpacing();
        });
    }

    function wireDockedPopupEvents(shadow, host, onVisibilityChange) {
        const q = selector => shadow.querySelector(selector);
        const qAll = selector => Array.from(shadow.querySelectorAll(selector));

        mountStudyTimer(shadow).catch(error => {
            console.error("[WeBWorK Study] Could not load timer:", error);
        });

        const tabButtons = qAll(".tab-btn");
        const tabPanels = qAll(".tab-panel");

        function selectTab(tabId) {
            tabButtons.forEach(btn => {
                btn.classList.toggle("active", btn.dataset.tab === tabId);
            });
            tabPanels.forEach(panel => {
                const active = panel.id === tabId;
                panel.classList.toggle("active", active);
                panel.style.display = active ? "block" : "none";
            });
        }

        tabButtons.forEach(btn => {
            btn.addEventListener("click", () => {
                if (btn.dataset.tab) selectTab(btn.dataset.tab);
            });
        });

        const defaultTab =
            tabButtons.find(b => b.classList.contains("active"))?.dataset.tab ||
            tabPanels[0]?.id;
        if (defaultTab) selectTab(defaultTab);

        if (typeof mountLeaderboard === "function") {
            mountLeaderboard(shadow);
        }

        // Manual answer snapshot buttons
        const saveAnswersBtn = q("#saveAnswers");
        const restoreAnswersBtn = q("#restoreAnswers");
        const sessionStatus = q("#sessionStatus");

        function sendDockedSessionCommand(action) {
            document.dispatchEvent(
                new CustomEvent("wwlp-session-command", {
                    detail: { action }
                })
            );
        }

        saveAnswersBtn?.addEventListener("click", () => {
            sendDockedSessionCommand("SAVE_ANSWERS_NOW");
        });

        restoreAnswersBtn?.addEventListener("click", () => {
            sendDockedSessionCommand("RESTORE_ANSWERS");
        });

        // Toggle switches & storage sync with extension popup
        const previewToggle = q("#enabled");
        const protectionToggle = q("#protectionEnabled");
        const notifToggle = q("#restorationNotificationEnabled");
        const panelToggle = q("#floatingPanelEnabled");
        const calculatorToggle = q("#calculatorEnabled");

        chrome.storage.local.get(
            [
                "previewEnabled",
                "protectionEnabled",
                "restorationNotificationEnabled",
                "dockedPanelOpen",
                "calculatorEnabled",
                "wwlpProtectionStatus",
                "pinnedHomework"
            ],
            result => {
                if (previewToggle) {
                    previewToggle.checked =
                        result.previewEnabled === undefined ? true : result.previewEnabled;
                }
                if (protectionToggle) {
                    protectionToggle.checked =
                        result.protectionEnabled === undefined ? true : result.protectionEnabled;
                }
                if (notifToggle) {
                    notifToggle.checked =
                        result.restorationNotificationEnabled === undefined
                            ? true
                            : result.restorationNotificationEnabled;
                }

                const paneVisible =
                    result.dockedPanelOpen === undefined ? true : result.dockedPanelOpen;
                if (panelToggle) panelToggle.checked = paneVisible;
                onVisibilityChange(paneVisible);

                if (calculatorToggle) {
                    calculatorToggle.checked =
                        result.calculatorEnabled === undefined
                            ? true
                            : result.calculatorEnabled;
                }

                if (sessionStatus && result.wwlpProtectionStatus?.message) {
                    sessionStatus.textContent = result.wwlpProtectionStatus.message;
                }
            }
        );

        previewToggle?.addEventListener("change", () => {
            chrome.storage.local.set({ previewEnabled: previewToggle.checked });
        });

        protectionToggle?.addEventListener("change", () => {
            chrome.storage.local.set({ protectionEnabled: protectionToggle.checked });
        });

        notifToggle?.addEventListener("change", () => {
            chrome.storage.local.set({
                restorationNotificationEnabled: notifToggle.checked
            });
        });

        panelToggle?.addEventListener("change", () => {
            chrome.storage.local.set({ dockedPanelOpen: panelToggle.checked });
        });

        calculatorToggle?.addEventListener("change", () => {
            chrome.storage.local.set({
                calculatorEnabled: calculatorToggle.checked
            });
        });

        chrome.storage.onChanged.addListener((changes, area) => {
            if (area !== "local") return;

            if (changes.previewEnabled && previewToggle) {
                previewToggle.checked = changes.previewEnabled.newValue !== false;
            }
            if (changes.protectionEnabled && protectionToggle) {
                protectionToggle.checked = changes.protectionEnabled.newValue !== false;
            }
            if (changes.restorationNotificationEnabled && notifToggle) {
                notifToggle.checked =
                    changes.restorationNotificationEnabled.newValue !== false;
            }
            if (changes.dockedPanelOpen) {
                const visible = changes.dockedPanelOpen.newValue !== false;
                if (panelToggle) panelToggle.checked = visible;
                onVisibilityChange(visible);
            }
            if (changes.calculatorEnabled && calculatorToggle) {
                calculatorToggle.checked =
                    changes.calculatorEnabled.newValue !== false;
            }
            if (changes.wwlpProtectionStatus && sessionStatus) {
                sessionStatus.textContent =
                    changes.wwlpProtectionStatus.newValue?.message || "";
            }
        });
        
        const refreshStatsBtn = q("#refreshStatsBtn");
        const statsStatus = q("#statsStatus");
        const statsList = q("#statsList");
        const statsCard = statsList?.closest(".card") || statsList?.parentElement;

        let selectedHomework = "";
        let latestHomeworks = [];
        let latestTotalQuestions = 0;
        let hwSelect = null;

        function ensureHomeworkSelector() {
            if (!statsCard || !statsList) return null;
            if (hwSelect) return hwSelect;

            const bar = document.createElement("div");
            bar.className = "ww-stats-filter-bar";

            const label = document.createElement("label");
            label.textContent = "Assignment";
            label.className = "ww-stats-filter-label";

            const select = document.createElement("select");
            select.className = "ww-stats-filter-select";

            select.addEventListener("change", () => {
                selectedHomework = select.value;
                chrome.storage.local.set({ pinnedHomework: selectedHomework });
                renderHomeworkGroups();
            });

            bar.append(label, select);
            statsCard.insertBefore(bar, statsList);
            hwSelect = select;
            return hwSelect;
        }

        function syncHomeworkOptions(homeworks) {
            const select = ensureHomeworkSelector();
            if (!select) return;

            const names = homeworks.map(g => g.homework);
            if (selectedHomework && !names.includes(selectedHomework)) {
                selectedHomework = "";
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

            select.value = selectedHomework;
        }

        function renderHomeworkGroups() {
            if (!statsStatus || !statsList) return;
            statsList.innerHTML = "";

            if (!latestTotalQuestions && !latestHomeworks.length) {
                statsStatus.textContent = "No question completions recorded yet.";
                return;
            }

            syncHomeworkOptions(latestHomeworks);

            const visibleGroups = selectedHomework
                ? latestHomeworks.filter(g => g.homework === selectedHomework)
                : [...latestHomeworks];

            const visibleQuestionCount = visibleGroups.reduce(
                (sum, g) => sum + (Array.isArray(g.questions) ? g.questions.length : Number(g.question_count || 0)),
                0
            );

            statsStatus.textContent = selectedHomework
                ? `${selectedHomework}: ${visibleQuestionCount} question(s)`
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

                (group.questions || []).forEach(itemData => {
                    const diff = String(itemData.difficulty || "pending").toLowerCase();
                    const row = document.createElement("div");
                    row.className = "ww-q-row";
                    row.innerHTML = `
                        <div class="ww-q-main">
                            <div class="ww-q-title">${itemData.question_id}</div>
                            <div class="ww-q-sub">
                                ${Number(itemData.avg_attempts).toFixed(1)} tries · ${Math.round(Number(itemData.avg_time))}s · ${itemData.correct_users} users
                            </div>
                        </div>
                        <span class="badge badge-${diff}">${diff}</span>
                    `;
                    qWrap.appendChild(row);
                });

                section.appendChild(qWrap);
                statsList.appendChild(section);
            });
        }

        function groupQuestionsFallback(questions) {
            const map = new Map();
            questions.forEach(qItem => {
                const rawId = String(qItem.question_id || "").trim();
                const hwMatch = rawId.match(/^(.*?)\s*#/);
                const hwName = (hwMatch?.[1] || "").trim() || "General";
                if (!map.has(hwName)) map.set(hwName, []);
                map.get(hwName).push(qItem);
            });
            return Array.from(map.entries())
                .sort(([a], [b]) => a.localeCompare(b))
                .map(([homework, items]) => {
                    const count = items.length;
                    const avgAtt =
                        count > 0
                            ? items.reduce((acc, x) => acc + Number(x.avg_attempts || 0), 0) / count
                            : 0;
                    const avgTm =
                        count > 0
                            ? items.reduce((acc, x) => acc + Number(x.avg_time || 0), 0) / count
                            : 0;
                    return {
                        homework,
                        questions: items,
                        question_count: count,
                        avg_attempts: avgAtt,
                        avg_time: avgTm
                    };
                });
        }

        async function loadStats() {
            if (!statsStatus || !statsList) return;
            statsStatus.textContent = "Loading statistics...";
            statsList.innerHTML = "";
            try {
                const r = await fetch(STATS_URL);
                if (!r.ok) throw new Error(`Server returned ${r.status}`);
                const data = await r.json();
                const questions = Array.isArray(data.questions) ? data.questions : [];
                latestTotalQuestions = questions.length;
                latestHomeworks = Array.isArray(data.homeworks)
                    ? data.homeworks
                    : groupQuestionsFallback(questions);

                renderHomeworkGroups();
            } catch (err) {
                statsStatus.textContent = `Could not load stats: ${err.message}`;
            }
        }

        chrome.storage.local.get({ pinnedHomework: "" }, res => {
            selectedHomework = res.pinnedHomework || "";
            if (hwSelect) hwSelect.value = selectedHomework;
            renderHomeworkGroups();
        });

        chrome.storage.onChanged.addListener((changes, area) => {
            if (area === "local" && changes.pinnedHomework) {
                selectedHomework = changes.pinnedHomework.newValue || "";
                if (hwSelect) hwSelect.value = selectedHomework;
                renderHomeworkGroups();
            }
        });

        refreshStatsBtn?.addEventListener("click", loadStats);
        q('[data-tab="tab-stats"]')?.addEventListener("click", loadStats);
        loadStats();

        // PDF extractor handler
        const pdfFileInput = q("#pdfFileInput");
        const pdfFileName = q("#pdfFileName");
        const pdfFileMeta = q("#pdfFileMeta");
        const pdfPageBadge = q("#pdfPageBadge");
        const extractPdfBtn = q("#extractPdfBtn");
        const clearPdfBtn = q("#clearPdfBtn");
        const pdfExtractStatus = q("#pdfExtractStatus");
        const pdfExtractStatusText = q("#pdfExtractStatusText");
        const pdfResultCard = q("#pdfResultCard");
        const pdfOutputFile = q("#pdfOutputFile");
        const pdfOutputSize = q("#pdfOutputSize");
        const pdfExtractOutput = q("#pdfExtractOutput");

        function setDockedPdfStatus(state, message) {
            if (pdfExtractStatus) pdfExtractStatus.dataset.state = state;
            if (pdfExtractStatusText) {
                pdfExtractStatusText.textContent = message;
            } else if (pdfExtractStatus) {
                pdfExtractStatus.textContent = message;
            }
        }

        function formatDockedPdfSize(bytes) {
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
                if (pdfFileMeta) pdfFileMeta.textContent = "No PDF selected yet";
                setDockedPdfStatus("info", "No PDF selected yet.");
                return;
            }
            if (pdfFileName) pdfFileName.textContent = file.name;
            if (pdfFileMeta) pdfFileMeta.textContent = `Ready · ${formatDockedPdfSize(file.size)}`;
            setDockedPdfStatus("info", `Selected "${file.name}". Click Extract & Download.`);
        });

        extractPdfBtn?.addEventListener("click", async () => {
            const file = pdfFileInput?.files?.[0];
            if (!file) {
                setDockedPdfStatus("error", "Please choose a PDF file first.");
                return;
            }
            setDockedPdfStatus("info", `Scanning "${file.name}" for practice questions...`);
            if (extractPdfBtn) extractPdfBtn.disabled = true;
            if (clearPdfBtn) clearPdfBtn.disabled = true;
            try {
                const formData = new FormData();
                formData.append("file", file);
                const r = await fetch(PDF_URL, { method: "POST", body: formData });
                if (!r.ok) throw new Error(`Server returned ${r.status}`);

                const foundCount = Number(r.headers.get("X-Questions-Found") ?? "-1");
                const filename =
                    foundCount === 0
                        ? "practice_questions_none_found.pdf"
                        : "practice_questions.pdf";

                const blob = await r.blob();
                const url = URL.createObjectURL(blob);
                const a = document.createElement("a");
                a.href = url;
                a.download = filename;
                shadow.appendChild(a);
                a.click();
                a.remove();
                URL.revokeObjectURL(url);

                if (pdfPageBadge) {
                    pdfPageBadge.hidden = false;
                    pdfPageBadge.textContent =
                        foundCount > 0 ? `${foundCount} page(s)` : "0 matches";
                }

                if (pdfResultCard) pdfResultCard.hidden = false;
                if (pdfOutputFile) pdfOutputFile.textContent = filename;
                if (pdfOutputSize) pdfOutputSize.textContent = formatDockedPdfSize(blob.size);

                if (foundCount === 0) {
                    setDockedPdfStatus(
                        "empty",
                        `Nothing was found in "${file.name}". Downloaded ${filename}.`
                    );
                    if (pdfExtractOutput) {
                        pdfExtractOutput.textContent =
                            "No practice questions matched in the PDF. A summary PDF was downloaded instead.";
                    }
                } else if (foundCount > 0) {
                    setDockedPdfStatus(
                        "success",
                        `Found questions on ${foundCount} page(s). Downloaded ${filename}.`
                    );
                    if (pdfExtractOutput) {
                        pdfExtractOutput.textContent =
                            `Extracted ${foundCount} matching page(s) from "${file.name}" into ${filename}.`;
                    }
                } else {
                    setDockedPdfStatus("success", `Done! Downloaded ${filename}.`);
                    if (pdfExtractOutput) {
                        pdfExtractOutput.textContent =
                            `Generated ${filename} from "${file.name}".`;
                    }
                }
            } catch (err) {
                setDockedPdfStatus(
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
            if (pdfFileMeta) pdfFileMeta.textContent = "No PDF selected yet";
            if (pdfPageBadge) pdfPageBadge.hidden = true;
            if (pdfResultCard) pdfResultCard.hidden = true;
            if (pdfOutputFile) pdfOutputFile.textContent = "—";
            if (pdfOutputSize) pdfOutputSize.textContent = "—";
            if (pdfExtractOutput) pdfExtractOutput.textContent = "";
            setDockedPdfStatus("info", "No PDF selected yet.");
        });
    }

    mountFullPopupPane();

    // ==========================================
    // QUESTION COMPLETION & DIFFICULTY TRACKER
    // ==========================================

    const RECORD_API_URL = `${API_BASE_URL}/statistics/completions`;

    function getWeBWorKMetadata() {
        const userId =
            document.querySelector('input[name="user"]')?.value?.trim() ||
            document.querySelector('input[name="effectiveUser"]')?.value?.trim() ||
            "";

        const pathParts = window.location.pathname
            .split("/")
            .filter(Boolean);
        // Typical UBC WeBWorK URL: /webwork2/<course>/<set>/<problem>/
        const setId =
            document.querySelector('input[name="set"]')?.value?.trim() ||
            pathParts[2] ||
            "";
        const probNum =
            document.querySelector('input[name="problem"]')?.value?.trim() ||
            pathParts[3] ||
            "";

        const questionId = setId && probNum ? `${setId} #${probNum}` : probNum;

        const rawAttempts =
            document.querySelector('input[name="numAttempts"]')?.value ||
            document.querySelector('input[name="num_attempts"]')?.value;
        const attempts = rawAttempts ? parseInt(rawAttempts, 10) : 1;

        return {
            userId,
            questionId,
            attempts: Number.isFinite(attempts) && attempts > 0 ? attempts : 1
        };
    }

    function isQuestionFullyCorrect() {
        // Check WeBWorK result banner / score summary for 100% completion
        const resultSummary = document.querySelector(
            "#score_summary, .ResultsWithoutError, .ResultsWithError, #problem_result_summary"
        );
        if (!resultSummary) return false;

        const text = resultSummary.textContent || "";
        // Matches "100%" or "all of the answers are correct"
        if (/100%/.test(text) || /all of the answers are correct/i.test(text)) {
            return true;
        }

        // Fallback: check individual answer rows in #attemptResults table
        const rows = document.querySelectorAll("#attemptResults tbody tr");
        if (rows.length > 0) {
            return Array.from(rows).every(row =>
                /correct/i.test(row.textContent || "") &&
                !/incorrect/i.test(row.textContent || "")
            );
        }

        return false;
    }

    async function trackQuestionCompletion() {
        const { userId, questionId, attempts } = getWeBWorKMetadata();
        if (!userId || !questionId) return;

        const timerKey = `wwlp_start_${userId}_${questionId}`;
        const sentKey = `wwlp_sent_${userId}_${questionId}`;

        // Already reported this completion from this browser
        if (localStorage.getItem(sentKey) === "true") return;

        // Start timer on first visit to this problem
        let startTime = Number(localStorage.getItem(timerKey));
        if (!startTime) {
            startTime = Date.now();
            localStorage.setItem(timerKey, String(startTime));
        }

        if (!isQuestionFullyCorrect()) return;

        const timeSpent = Math.max(
            1,
            Math.round((Date.now() - startTime) / 1000)
        );

        try {
            const res = await fetch(RECORD_API_URL, {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({
                    user_id: userId,
                    question_id: questionId,
                    attempts,
                    time_spent: timeSpent
                })
            });

            if (res.ok) {
                localStorage.setItem(sentKey, "true");
                localStorage.removeItem(timerKey);
                console.log("[WeBWorK Stats] Recorded completion:", {
                    userId,
                    questionId,
                    attempts,
                    timeSpent
                });
            }
        } catch (err) {
            console.error("[WeBWorK Stats] Failed to record completion:", err);
        }
    }

    trackQuestionCompletion();
    trackLeaderboardQuestion(isQuestionFullyCorrect);

})();
