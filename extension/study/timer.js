async function mountStudyTimer(root) {
    const display = root.querySelector("#timer-display");
    const status = root.querySelector("#timer-status");
    const toggleButton = root.querySelector("#timer-toggle");
    const resetButton = root.querySelector("#timer-reset");
    if (!display || !status || !toggleButton || !resetButton) return;

    let startTime = null;
    let passedTime = 0;
    let tick = null;

    function updateTimer() {
        const running = startTime !== null;
        const milliseconds = passedTime + (running ? Date.now() - startTime : 0);
        const seconds = Math.floor(milliseconds / 1000);
        display.textContent = [
            Math.floor(seconds / 3600),
            Math.floor(seconds / 60) % 60,
            seconds % 60
        ].map(value => String(value).padStart(2, "0")).join(":");

        toggleButton.textContent = running ? "Pause" : "Start";
        toggleButton.classList.toggle("running", running);
        status.textContent = running ? "Timer running" :
            passedTime > 0 ? "Timer paused" : "Ready to start";

        if (running && tick === null) {
            tick = setInterval(updateTimer, 100);
        } else if (!running && tick !== null) {
            clearInterval(tick);
            tick = null;
        }
    }

    function applyTimer(savedTimer) {
        startTime = savedTimer?.startTime ?? null;
        passedTime = savedTimer?.passedTime ?? savedTimer?.elapsedTime ?? 0;
        updateTimer();
    }

    async function saveTimer(nextStartTime, nextPassedTime) {
        const studyTimer = { startTime: nextStartTime, passedTime: nextPassedTime };
        applyTimer(studyTimer);
        await chrome.storage.local.set({ studyTimer });
    }

    const data = await chrome.storage.local.get("studyTimer");
    applyTimer(data.studyTimer);

    chrome.storage.onChanged.addListener((changes, area) => {
        if (area === "local" && changes.studyTimer) {
            applyTimer(changes.studyTimer.newValue);
        }
    });

    toggleButton.addEventListener("click", () => {
        const now = Date.now();
        return startTime === null
            ? saveTimer(now, passedTime)
            : saveTimer(null, passedTime + now - startTime);
    });
    resetButton.addEventListener("click", () => saveTimer(null, 0));
}

if (document.currentScript) {
    document.addEventListener("DOMContentLoaded", () => {
        mountStudyTimer(document).catch(error => {
            console.error("[WeBWorK Study] Could not load timer:", error);
        });
    });
}
