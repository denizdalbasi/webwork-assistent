
(() => {
    "use strict";

    // ==========================================
    // CONFIGURATION
    // ==========================================

    const SESSION_TIMEOUT_MS = 30 * 60 * 1000;
    const WARNING_BEFORE_MS = 5 * 60 * 1000;
    const SAVE_DELAY_MS = 1000;
    const NOTIFICATION_DURATION_MS = 5000;

    const STATUS_KEY = "wwlpProtectionStatus";
    const PROTECTION_KEY = "protectionEnabled";
    const PANEL_KEY = "floatingPanelEnabled";

    // ==========================================
    // IDENTIFY THE CURRENT WEBWORK PROBLEM
    // ==========================================
    function getCurrentWeBWorKUser() {
        return (
            document.querySelector('input[name="user"]')?.value?.trim() ||
            document.querySelector('input[name="effectiveUser"]')?.value?.trim() ||
            ""
        );
    }

    function getBackupStorageKey(userId, problemKey) {
        if (!userId || !problemKey) return null;
        // Normalize userId case so "StudentA" and "studenta" map to the same account
        return `wwlp_backup::${encodeURIComponent(userId.toLowerCase())}::${encodeURIComponent(problemKey)}`;
    }

    function getProblemKey(prefix) {
        const url = new URL(location.href);

        // Exclude effectiveUser from the URL portion of the key, then scope by account.
        url.searchParams.delete("effectiveUser");
        const rawProblem = url.origin + url.pathname + url.search;
        const userId = getCurrentWeBWorKUser().toLowerCase() || "anonymous";

        return `${prefix}${encodeURIComponent(userId)}::${rawProblem}`;
    }

    // Automatic and manual backups use different storage keys.
    const AUTO_BACKUP_KEY =
        getProblemKey("wwlp_backup_");

    const MANUAL_BACKUP_KEY =
        getProblemKey("wwlp_manual_backup_");

    // ==========================================
    // FIND ANSWER FIELDS
    // ==========================================

    function getAnswerFields() {
        return [...document.querySelectorAll(
            'input[name^="AnSwEr"], ' +
            'textarea[name^="AnSwEr"], ' +
            'select[name^="AnSwEr"]'
        )].filter(field => {
            return !field.disabled && !field.readOnly;
        });
    }

    // ==========================================
    // SETTINGS
    // ==========================================

    let protectionEnabled = true;
    let floatingPanelEnabled = true;

    // ==========================================
    // STATUS DISPLAY
    // ==========================================

    let statusMessage = "Protection is ready.";

    function showStatus(message) {
        statusMessage = message;

        chrome.storage.local.set({
            [STATUS_KEY]: {
                message: message,
                updatedAt: Date.now()
            }
        });
    }

    // ==========================================
    // FLOATING AUTOMATIC BACKUP NOTIFICATION
    // ==========================================

    let statusPanel = null;
    let panelTimer = null;
    let fadeTimer = null;

    function removePanel() {
        clearTimeout(panelTimer);
        clearTimeout(fadeTimer);

        if (statusPanel) {
            statusPanel.remove();
            statusPanel = null;
        }
    }

    function showAutomaticSaveNotification(message) {
        if (!floatingPanelEnabled) return;
        if (!document.body) return;

        // Remove the previous notification and reset its timer.
        removePanel();

        statusPanel = document.createElement("div");
        statusPanel.id = "wwlp-protection-panel";

        Object.assign(statusPanel.style, {
            position: "fixed",
            bottom: "15px",
            left: "15px",
            zIndex: "2147483647",
            width: "300px",
            boxSizing: "border-box",
            padding: "14px",
            background: "#ffffff",
            color: "#172033",
            border: "1px solid #cbd5e1",
            borderRadius: "8px",
            boxShadow: "0 4px 16px rgba(0,0,0,0.18)",
            fontFamily: "Arial, sans-serif",
            fontSize: "14px",
            lineHeight: "1.5",
            opacity: "1",
            transition: "opacity 0.4s ease"
        });

        const heading = document.createElement("strong");
        heading.textContent = "WeBWorK Automatic Backup";

        const status = document.createElement("div");
        status.style.margin = "8px 0";
        status.textContent = message;

        const restoreButton = document.createElement("button");

        restoreButton.type = "button";
        restoreButton.textContent = "Restore Automatic Backup";

        Object.assign(restoreButton.style, {
            display: "block",
            width: "100%",
            padding: "9px",
            marginTop: "10px",
            border: "1px solid #2563eb",
            borderRadius: "5px",
            background: "#2563eb",
            color: "#ffffff",
            cursor: "pointer",
            fontSize: "13px"
        });

        restoreButton.addEventListener("click", () => {
            restoreButton.disabled = true;
            restoreButton.textContent = "Restoring...";

            restoreAutomaticBackup(result => {
                status.textContent = result.message;

                if (result.ok) {
                    restoreButton.textContent = "Answers Restored";
                } else {
                    restoreButton.textContent = "Restore Failed";
                    restoreButton.disabled = false;
                }
            });
        });

        statusPanel.append(
            heading,
            status,
            restoreButton
        );

        document.body.appendChild(statusPanel);

        // Automatically fade out after 10 seconds.
        panelTimer = setTimeout(() => {
            if (!statusPanel) return;

            statusPanel.style.opacity = "0";

            fadeTimer = setTimeout(() => {
                if (statusPanel) {
                    statusPanel.remove();
                    statusPanel = null;
                }
            }, 400);

        }, NOTIFICATION_DURATION_MS);
    }

    // ==========================================
    // AUTOMATIC BACKUP
    // ==========================================

    let saveTimer = null;

    // Prevent restoration events from triggering automatic saving.
    let suppressAutomaticSaveEvents = false;

    function saveAutomaticBackup() {
        if (!protectionEnabled) return;

        const fields = getAnswerFields();
        const answers = {};

        if (fields.length === 0) return;

        fields.forEach(field => {
            answers[field.name] = field.value;
        });

        const backup = {
            answers: answers,
            pageUrl: location.href,
            savedAt: Date.now(),
            type: "automatic"
        };

        // Only write to the automatic backup key.
        chrome.storage.local.set(
            {
                [AUTO_BACKUP_KEY]: backup
            },
            () => {
                if (chrome.runtime.lastError) {
                    console.error(
                        "[WeBWorK Protection] Automatic backup failed:",
                        chrome.runtime.lastError
                    );

                    showStatus(
                        "Automatic backup failed. Check extension storage."
                    );

                    return;
                }

                console.log(
                    "[WeBWorK Protection] Automatic backup saved:",
                    Object.keys(answers).length
                );

                showStatus(
                    "Automatic backup saved at " +
                    new Date(backup.savedAt).toLocaleTimeString() +
                    "."
                );

                // Show the notification after a successful automatic save.
                showAutomaticSaveNotification(
                    "Your answers have been automatically saved."
                );
            }
        );
    }

    function scheduleAutomaticSave() {
        if (!protectionEnabled) return;
        if (suppressAutomaticSaveEvents) return;

        clearTimeout(saveTimer);

        saveTimer = setTimeout(() => {
            saveAutomaticBackup();
        }, SAVE_DELAY_MS);
    }

    // ==========================================
    // RESTORE AUTOMATIC BACKUP
    // ==========================================

    function restoreAutomaticBackup(callback) {
        // Read ONLY the automatic backup.
        chrome.storage.local.get(
            AUTO_BACKUP_KEY,
            result => {
                if (chrome.runtime.lastError) {
                    const message =
                        "Could not access your automatic backup.";

                    showStatus(message);

                    if (callback) {
                        callback({
                            ok: false,
                            message: message
                        });
                    }

                    return;
                }

                const backup = result[AUTO_BACKUP_KEY];

                if (!backup || !backup.answers) {
                    const message =
                        "No automatic backup exists for this problem.";

                    showStatus(message);

                    if (callback) {
                        callback({
                            ok: false,
                            message: message
                        });
                    }

                    return;
                }

                const fields = getAnswerFields();
                let restored = 0;

                // Cancel any pending automatic save.
                clearTimeout(saveTimer);

                // Suppress automatic saving while restoring.
                suppressAutomaticSaveEvents = true;

                try {
                    fields.forEach(field => {
                        if (
                            Object.prototype.hasOwnProperty.call(
                                backup.answers,
                                field.name
                            )
                        ) {
                            field.value = backup.answers[field.name];

                            field.dispatchEvent(
                                new Event("input", {
                                    bubbles: true
                                })
                            );

                            field.dispatchEvent(
                                new Event("change", {
                                    bubbles: true
                                })
                            );

                            restored++;
                        }
                    });
                } finally {
                    suppressAutomaticSaveEvents = false;
                }

                const savedTime =
                    new Date(backup.savedAt).toLocaleTimeString();

                const message =
                    "Restored " + restored +
                    " answers from your automatic backup saved at " +
                    savedTime + ".";

                showStatus(message);

                console.log(
                    "[WeBWorK Protection] Automatic backup restored:",
                    restored
                );

                if (callback) {
                    callback({
                        ok: true,
                        message: message
                    });
                }
            }
        );
    }

    // ==========================================
    // MANUAL SNAPSHOT
    // ==========================================

    function saveManualSnapshot(callback) {
        const fields = getAnswerFields();
        const answers = {};

        if (fields.length === 0) {
            const message =
                "No answer fields were found on this page.";

            showStatus(message);

            if (callback) {
                callback({
                    ok: false,
                    message: message
                });
            }

            return;
        }

        fields.forEach(field => {
            answers[field.name] = field.value;
        });

        const snapshot = {
            answers: answers,
            pageUrl: location.href,
            savedAt: Date.now(),
            type: "manual"
        };

        // Only write to the manual snapshot key.
        chrome.storage.local.set(
            {
                [MANUAL_BACKUP_KEY]: snapshot
            },
            () => {
                if (chrome.runtime.lastError) {
                    const message =
                        "Manual save failed. Check extension storage.";

                    showStatus(message);

                    if (callback) {
                        callback({
                            ok: false,
                            message: message
                        });
                    }

                    return;
                }

                const message =
                    "Manual snapshot saved at " +
                    new Date(snapshot.savedAt).toLocaleTimeString();

                console.log(
                    "[WeBWorK Protection] Manual snapshot saved:",
                    Object.keys(answers).length
                );

                showStatus(message);

                if (callback) {
                    callback({
                        ok: true,
                        message: message
                    });
                }
            }
        );
    }

    // ==========================================
    // RESTORE MANUAL SNAPSHOT
    // ==========================================

    function restoreManualSnapshot(callback) {
        // Read ONLY the manual snapshot.
        chrome.storage.local.get(
            MANUAL_BACKUP_KEY,
            result => {
                if (chrome.runtime.lastError) {
                    const message =
                        "Could not access your manual snapshot.";

                    showStatus(message);

                    if (callback) {
                        callback({
                            ok: false,
                            message: message
                        });
                    }

                    return;
                }

                const snapshot = result[MANUAL_BACKUP_KEY];

                if (!snapshot || !snapshot.answers) {
                    const message =
                        "No manual snapshot exists for this problem. " +
                        "Use Save answers now first.";

                    showStatus(message);

                    if (callback) {
                        callback({
                            ok: false,
                            message: message
                        });
                    }

                    return;
                }

                const fields = getAnswerFields();
                let restored = 0;

                // Cancel any pending automatic save.
                clearTimeout(saveTimer);

                // Suppress automatic saving while restoring.
                suppressAutomaticSaveEvents = true;

                try {
                    fields.forEach(field => {
                        if (
                            Object.prototype.hasOwnProperty.call(
                                snapshot.answers,
                                field.name
                            )
                        ) {
                            field.value = snapshot.answers[field.name];

                            field.dispatchEvent(
                                new Event("input", {
                                    bubbles: true
                                })
                            );

                            field.dispatchEvent(
                                new Event("change", {
                                    bubbles: true
                                })
                            );

                            restored++;
                        }
                    });
                } finally {
                    suppressAutomaticSaveEvents = false;
                }

                const savedTime =
                    new Date(snapshot.savedAt).toLocaleTimeString();

                const message =
                    "Restored " + restored +
                    " answers from your manual snapshot saved at " +
                    savedTime + ".";

                showStatus(message);

                console.log(
                    "[WeBWorK Protection] Manual snapshot restored:",
                    restored
                );

                if (callback) {
                    callback({
                        ok: true,
                        message: message
                    });
                }
            }
        );
    }

    // ==========================================
    // AUTOMATIC SAVE EVENT LISTENERS
    // ==========================================

    document.addEventListener(
        "input",
        event => {
            const target = event.target;

            if (
                target instanceof Element &&
                target.matches(
                    'input[name^="AnSwEr"], ' +
                    'textarea[name^="AnSwEr"]'
                )
            ) {
                scheduleAutomaticSave();
            }
        },
        true
    );

    document.addEventListener(
        "change",
        event => {
            const target = event.target;

            if (
                target instanceof Element &&
                target.matches(
                    'input[name^="AnSwEr"], ' +
                    'textarea[name^="AnSwEr"], ' +
                    'select[name^="AnSwEr"]'
                )
            ) {
                scheduleAutomaticSave();
            }
        },
        true
    );

    // ==========================================
    // LISTEN FOR SETTING CHANGES
    // ==========================================

    chrome.storage.onChanged.addListener(
        (changes, area) => {
            if (area !== "local") return;

            if (changes[PROTECTION_KEY]) {
                protectionEnabled =
                    changes[PROTECTION_KEY].newValue;

                if (!protectionEnabled) {
                    clearTimeout(saveTimer);

                    showStatus(
                        "Automatic protection is disabled."
                    );
                } else {
                    showStatus(
                        "Automatic protection is enabled."
                    );
                }
            }

            if (changes[PANEL_KEY]) {
                floatingPanelEnabled =
                    changes[PANEL_KEY].newValue;

                if (!floatingPanelEnabled) {
                    removePanel();
                } else {
                    // Only show a notification if an automatic backup exists.
                    chrome.storage.local.get(
                        AUTO_BACKUP_KEY,
                        result => {
                            const backup = result[AUTO_BACKUP_KEY];

                            if (backup && backup.answers) {
                                showAutomaticSaveNotification(
                                    "Your previous automatic backup is available."
                                );
                            }
                        }
                    );
                }
            }
        }
    );

    // ==========================================
    // POPUP MESSAGE LISTENER
    // ==========================================

    // DOCKED PANEL MESSAGE LISTENER

    document.addEventListener("wwlp-session-command", event => {
        const action = event.detail?.action;

        if (action === "SAVE_ANSWERS_NOW") {
            saveManualSnapshot();
        }

        if (action === "RESTORE_ANSWERS") {
            restoreManualSnapshot();
        }
    });

    chrome.runtime.onMessage.addListener(
        (message, sender, sendResponse) => {
            if (!message || !message.action) {
                return;
            }

            // Check the current problem's status.
            if (message.action === "GET_STATUS") {
                chrome.storage.local.get(
                    MANUAL_BACKUP_KEY,
                    result => {
                        if (chrome.runtime.lastError) {
                            sendResponse({
                                connected: false,
                                answerCount: 0,
                                hasBackup: false
                            });

                            return;
                        }

                        const snapshot =
                            result[MANUAL_BACKUP_KEY];

                        sendResponse({
                            connected: true,
                            answerCount: getAnswerFields().length,
                            hasBackup: !!(
                                snapshot && snapshot.answers
                            ),
                            manualSavedAt: snapshot
                                ? snapshot.savedAt
                                : null
                        });
                    }
                );

                return true;
            }

            // Save a manual snapshot.
            if (message.action === "SAVE_ANSWERS_NOW") {
                saveManualSnapshot(result => {
                    sendResponse(result);
                });

                return true;
            }

            // Restore a manual snapshot.
            if (message.action === "RESTORE_ANSWERS") {
                restoreManualSnapshot(result => {
                    sendResponse(result);
                });

                return true;
            }
        }
    );

    // ==========================================
    // SESSION INACTIVITY MONITOR
    // ==========================================

    let lastActivity = Date.now();
    let warningShown = false;
    let expiredShown = false;

    const activityEvents = [
        "mousedown",
        "keydown",
        "touchstart",
        "input",
        "click"
    ];

    function recordActivity() {
        lastActivity = Date.now();
        warningShown = false;
        expiredShown = false;
    }

    activityEvents.forEach(eventName => {
        document.addEventListener(
            eventName,
            recordActivity,
            true
        );
    });

    function checkSessionInactivity() {
        if (!protectionEnabled) return;

        const inactiveFor =
            Date.now() - lastActivity;

        const remaining =
            SESSION_TIMEOUT_MS - inactiveFor;

        if (
            remaining <= WARNING_BEFORE_MS &&
            remaining > 0 &&
            !warningShown
        ) {
            warningShown = true;

            showStatus(
                "You have been inactive for a while. " +
                "Your session may expire soon. " +
                "Your answers are being backed up locally."
            );
        }

        if (remaining <= 0 && !expiredShown) {
            expiredShown = true;

            showStatus(
                "Your estimated inactivity limit has passed. " +
                "Your session may have expired. " +
                "Your local backups are still available."
            );
        }
    }

    setInterval(checkSessionInactivity, 15000);

    // ==========================================
    // DETECT AN EXPIRED SESSION FROM PAGE CONTENT
    // ==========================================

    let sessionExpiryDetected = false;

    function checkForExpiredSession() {
        if (!document.body || sessionExpiryDetected) {
            return;
        }

        const url = location.href.toLowerCase();
        const pageText =
            document.body.innerText.toLowerCase();

        const loginPage =
            /\/login(?:[/?#]|$)/i.test(url) ||
            !!document.querySelector(
                'form[action*="login"]'
            );

        const timeoutMessage =
            pageText.includes("your session has timed out") ||
            pageText.includes("session has expired") ||
            pageText.includes("timed out due to inactivity");

        if (loginPage || timeoutMessage) {
            sessionExpiryDetected = true;

            showStatus(
                "WeBWorK session appears to have expired. " +
                "Your locally saved answers are still available."
            );

            console.warn(
                "[WeBWorK Protection] Possible session expiration detected."
            );
        }
    }

    checkForExpiredSession();

    const sessionObserver = new MutationObserver(() => {
        checkForExpiredSession();
    });

    sessionObserver.observe(
        document.documentElement,
        {
            childList: true,
            subtree: true,
            characterData: true
        }
    );

    // ==========================================
    // INITIALIZE SETTINGS AND PAGE-LOAD NOTICE
    // ==========================================

    chrome.storage.local.get(
        [
            PROTECTION_KEY,
            PANEL_KEY,
            AUTO_BACKUP_KEY,
            MANUAL_BACKUP_KEY
        ],
        result => {
            // Load saved settings.
            if (result[PROTECTION_KEY] !== undefined) {
                protectionEnabled = result[PROTECTION_KEY];
            }

            if (result[PANEL_KEY] !== undefined) {
                floatingPanelEnabled = result[PANEL_KEY];
            }

            const autoBackup = result[AUTO_BACKUP_KEY];
            const manualSnapshot = result[MANUAL_BACKUP_KEY];

            // Update the extension popup's status.
            if (manualSnapshot && manualSnapshot.answers) {
                showStatus(
                    "Manual snapshot available from " +
                    new Date(
                        manualSnapshot.savedAt
                    ).toLocaleString() + "."
                );
            } else if (autoBackup && autoBackup.answers) {
                showStatus(
                    "Automatic backup exists for this problem."
                );
            } else {
                showStatus(
                    "Protection is ready. Answer fields: " +
                    getAnswerFields().length
                );
            }

            // IMPORTANT:
            // Only an existing AUTOMATIC backup can trigger
            // the page-load notification.
            // A manual snapshot does not count.
            if (
                floatingPanelEnabled &&
                autoBackup &&
                autoBackup.answers
            ) {
                showAutomaticSaveNotification(
                    protectionEnabled
                        ? "Your previous answers have been backed up."
                        : "Automatic protection is disabled. Your previous backup is available."
                );
            }

            console.log(
                "[WeBWorK Protection] Session protection loaded."
            );
        }
    );

})();