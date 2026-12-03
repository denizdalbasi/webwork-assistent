const studyQuestionStats = (() => {
    const prefix = "wwStudyQuestion:";

    async function track(isFullyCorrect) {
        const controls = '[name="submitAnswers"], [name="checkAnswers"]';
        const form = document.querySelector("form#problemMainForm, form[name='problemMainForm']") ||
            Array.from(document.forms).find(candidate => candidate.querySelector(controls));
        const [root, course, assignment, problem, extra] = location.pathname.split("/").filter(Boolean);
        if (!form || root !== "webwork2" || !course || !assignment || !/^\d+$/.test(problem) || extra) return;

        const user = form.querySelector('input[name="effectiveUser"]')?.value ||
            form.querySelector('input[name="user"]')?.value ||
            document.querySelector('input[name="user"]')?.value;
        if (!user) return;

        const key = prefix + JSON.stringify([user, course, assignment, problem]);
        const submittedAt = Number(sessionStorage.getItem(key));
        sessionStorage.removeItem(key);
        form.addEventListener("submit", event => {
            if (!event.defaultPrevented && ["submitAnswers", "checkAnswers"].includes(event.submitter?.name)) {
                sessionStorage.setItem(key, String(Date.now()));
            }
        });

        const observedAt = Date.now();
        const fullyCorrect = isFullyCorrect();
        const feedback = document.querySelector(
            "#score_summary, #output_summary, #problem_result_summary, .attemptResultsSummary"
        )?.textContent ?? "";
        const attemptScore = feedback.match(
            /(?:score on this attempt is\s*(\d+(?:\.\d+)?)\s*%|received a score of\s*(\d+(?:\.\d+)?)\s*%\s*for this attempt)/i
        );
        const correctSubmission = attemptScore
            ? Number(attemptScore[1] ?? attemptScore[2]) === 100
            : fullyCorrect;

        // Serialize updates from multiple tabs viewing the same question.
        await navigator.locks.request(key, async () => {
            const { [key]: existing } = await chrome.storage.local.get(key);
            if (existing?.completedAt) return;

            if (!existing) {
                if (!fullyCorrect && !correctSubmission) {
                    await chrome.storage.local.set({
                        [key]: { course, assignment, problem, startedAt: observedAt, attempts: 0 }
                    });
                }
                return;
            }

            const recentSubmission = submittedAt >= existing.startedAt &&
                observedAt >= submittedAt && observedAt - submittedAt < 10 * 60 * 1000;
            if (!recentSubmission) return;

            const updated = { ...existing, attempts: (existing.attempts ?? 0) + 1 };
            if (correctSubmission) updated.completedAt = submittedAt;
            await chrome.storage.local.set({ [key]: updated });
        });
    }

    function formatDuration(milliseconds) {
        const seconds = Math.floor(milliseconds / 1000);
        const hours = Math.floor(seconds / 3600);
        const minutes = Math.floor(seconds / 60) % 60;
        if (seconds === 0) return "<1s";
        return [hours && hours + "h", minutes && minutes + "m", seconds % 60 + "s"]
            .filter(Boolean).join(" ");
    }

    function mount(root) {
        const list = root.querySelector("#studyQuestionList");
        const status = root.querySelector("#studyQuestionStatus");
        const refresh = root.querySelector("#refreshStudyQuestions");
        if (!list || !status || !refresh) return;

        let latestLoad = 0;
        async function load() {
            const loadId = ++latestLoad;
            try {
                const data = await chrome.storage.local.get(null);
                if (loadId !== latestLoad) return;
                const questions = Object.entries(data)
                    .filter(([key, question]) => key.startsWith(prefix) && question)
                    .map(([, question]) => question)
                    .sort((a, b) => (b.completedAt ?? b.startedAt) - (a.completedAt ?? a.startedAt));

                list.replaceChildren(...questions.map(question => {
                    const item = document.createElement("div");
                    item.className = "stat-item";
                    const details = document.createElement("div");
                    const label = document.createElement("strong");
                    label.textContent = decodeURIComponent(question.assignment) + " #" + question.problem;
                    const meta = document.createElement("div");
                    meta.className = "stat-meta";
                    meta.textContent = decodeURIComponent(question.course) +
                        " · Tracked attempts: " + (question.attempts ?? (question.completedAt ? "—" : 0));
                    if (question.completedAt) {
                        meta.textContent += " · Time to complete: " +
                            formatDuration(question.completedAt - question.startedAt);
                    }
                    const badge = document.createElement("span");
                    badge.className = "badge " + (question.completedAt ? "badge-easy" : "badge-pending");
                    badge.textContent = question.completedAt ? "Completed" : "In progress";
                    details.append(label, meta);
                    item.append(details, badge);
                    return item;
                }));
                status.textContent = questions.length
                    ? "Showing " + questions.length + (questions.length === 1 ? " question." : " questions.")
                    : "Open a WeBWorK question to start tracking.";
            } catch (error) {
                if (loadId === latestLoad) status.textContent = "Could not load question times.";
            }
        }

        refresh.addEventListener("click", load);
        chrome.storage.onChanged.addListener((changes, area) => {
            if (area === "local" && Object.keys(changes).some(key => key.startsWith(prefix))) load();
        });
        load();
    }

    mount(document);
    return { mount, track };
})();

