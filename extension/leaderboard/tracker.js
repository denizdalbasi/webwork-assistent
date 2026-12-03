// Collect only the values needed by the leaderboard for the current question.
function trackLeaderboardQuestion(isFullyCorrect) {
    const gradingControls = '[name="submitAnswers"], [name="checkAnswers"]';
    const form = document.querySelector("#problemMainForm, form[name='problemMainForm']") ||
        Array.from(document.forms).find(candidate => candidate.querySelector(gradingControls));
    const parts = location.pathname.split("/").filter(Boolean);
    if (!form || parts.length !== 4 || !/^\d+$/.test(parts[3])) return;

    const memberKey = "wwLeaderboardMember";
    const resultKey = "wwLeaderboardSubmission:" + parts.join("/");
    // A marker is limited to this question and tab and contains only a timestamp.
    const submittedAt = Number(sessionStorage.getItem(resultKey));
    sessionStorage.removeItem(resultKey);
    let membershipId;
    let session;
    let started;
    let milliseconds;
    let attempts;
    let completed;
    let timer;

    function sample() {
        const now = performance.now();
        const wasRunning = started !== null;
        if (wasRunning) {
            // Limit time credited after a sleeping computer or a stalled tab resumes.
            milliseconds += Math.round(Math.min(now - started, 15000));
        }
        started = document.visibilityState === "visible" && document.hasFocus() ? now : null;
        return wasRunning;
    }

    function publish() {
        if (!membershipId || !(milliseconds || attempts || completed)) return;
        chrome.runtime.sendMessage({
            type: "leaderboard:activity",
            memberId: membershipId,
            session, milliseconds, attempts, completed
        }).catch(() => {});
    }

    function tick() {
        if (membershipId && sample()) publish();
    }

    function pause() {
        tick();
        started = null;
    }

    function hasCorrectResult() {
        const feedback = document.querySelector(
            "#score_summary, #output_summary, #problem_result_summary, .attemptResultsSummary"
        )?.textContent ?? "";
        const attemptScore = feedback.match(
            /(?:score on this attempt is\s*(\d+(?:\.\d+)?)\s*%|received a score of\s*(\d+(?:\.\d+)?)\s*%\s*for this attempt)/i
        );
        return attemptScore ? Number(attemptScore[1] ?? attemptScore[2]) === 100 : isFullyCorrect();
    }

    function setMember(member, checkResult = false) {
        if (membershipId === member?.id) return;
        clearInterval(timer);
        membershipId = member?.id;
        if (!membershipId) return;

        session = crypto.randomUUID();
        started = null;
        milliseconds = 0;
        attempts = 0;
        const recentSubmission = submittedAt >= member.joinedAt &&
            Date.now() - submittedAt < 10 * 60 * 1000;
        completed = checkResult && recentSubmission && hasCorrectResult();
        sample();
        publish();
        timer = setInterval(tick, 10000);
    }

    window.addEventListener("focus", tick);
    window.addEventListener("blur", pause);
    window.addEventListener("pagehide", pause);
    window.addEventListener("pageshow", tick);
    document.addEventListener("visibilitychange", tick);
    document.addEventListener("submit", event => {
        if (!membershipId || event.defaultPrevented || event.target !== form ||
            !["submitAnswers", "checkAnswers"].includes(event.submitter?.name)) return;
        sample();
        attempts += 1;
        sessionStorage.setItem(resultKey, String(Date.now()));
        publish();
    });

    // Observe consent changes on already-open tabs without crediting old results on opt-in.
    let consentChanged = false;
    chrome.storage.onChanged.addListener((changes, area) => {
        if (area === "local" && Object.hasOwn(changes, memberKey)) {
            consentChanged = true;
            setMember(changes[memberKey].newValue);
        }
    });
    chrome.storage.local.get(memberKey).then(settings => {
        if (!consentChanged) setMember(settings[memberKey], true);
    });
}
