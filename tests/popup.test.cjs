const assert = require("node:assert/strict");
const test = require("node:test");
const { loadScript, TestElement } = require("./extension-test-helpers.cjs");

test("popup loads statistics, handles errors, and downloads a practice PDF", async () => {
    const elements = new Map();
    const get = id => {
        if (!elements.has(id)) elements.set(id, new TestElement());
        return elements.get(id);
    };
    const body = new TestElement();
    const downloads = [];
    const requests = [];
    const savedSettings = {};
    const questionUrl = "https://webwork.elearning.ubc.ca/webwork2/course/set/1/";
    let statsResponse;
    let pdfResponse;
    const chrome = {
        storage: {
            local: {
                get: (_keys, done) => done({previewEnabled: false}),
                set: values => Object.assign(savedSettings, values),
            },
            onChanged: {addListener() {}},
        },
        tabs: {
            query: (_options, done) => done([{id: 7, url: questionUrl}]),
            sendMessage: (id, {action}, done) => {
                assert.equal(id, 7);
                done(action === "GET_STATUS" ? {answerCount: 2, hasBackup: false}
                    : {ok: true, message: "Saved"});
            },
        },
        runtime: {},
    };
    const context = {
        chrome, URL, FormData,
        document: {
            getElementById: get, querySelectorAll: () => [], querySelector: () => null, body,
            createElement: tag => {
                const element = new TestElement();
                if (tag === "a") {
                    element.click = () => downloads.push(element.download);
                    element.remove = () => body.replaceChildren();
                }
                return element;
            },
        },
        fetch: async (url, options) => {
            requests.push({url, options});
            return url.endsWith("/statistics") ? statsResponse : pdfResponse;
        },
    };
    loadScript(context, "popup.js");
    assert.equal(get("enabled").checked, false);
    assert.equal(get("protectionEnabled").checked, true);
    assert.equal(get("restoreAnswers").disabled, true);
    await get("saveAnswers").emit("click");
    assert.equal(get("restoreAnswers").disabled, false);
    get("enabled").checked = true;
    await get("enabled").emit("change");
    assert.equal(savedSettings.previewEnabled, true);

    const refresh = get("refreshStatsBtn");
    statsResponse = Response.json({questions: []});
    await refresh.emit("click");
    assert.match(get("statsStatus").textContent, /No question completions/);
    statsResponse = Response.json({questions: [
        {question_id: "set #1", avg_attempts: 2, avg_time: 30, correct_users: 1, difficulty: "easy"},
    ]});
    await refresh.emit("click");
    assert.match(get("statsList").children.at(-1).innerHTML, /set #1/);
    statsResponse = new Response(null, {status: 503});
    await refresh.emit("click");
    assert.match(get("statsStatus").textContent, /503/);

    const submit = get("extractPdfBtn");
    await submit.emit("click");
    assert.match(get("pdfExtractStatus").textContent, /choose a PDF/);
    get("pdfFileInput").files = [new File(["test PDF"], "assignment.pdf", {type: "application/pdf"})];
    await get("pdfFileInput").emit("change");
    assert.match(get("pdfExtractStatus").textContent, /assignment\.pdf/);
    pdfResponse = new Response(new Blob(["practice PDF"], {type: "application/pdf"}));
    await submit.emit("click");
    assert.equal(requests.at(-1).options.body.get("file").name, "assignment.pdf");
    assert.deepEqual(downloads, ["practice_questions.pdf"]);
    pdfResponse = new Response(null, {status: 500});
    await submit.emit("click");
    assert.match(get("pdfExtractStatus").textContent, /500/);
    assert.equal(submit.disabled, false);
    await get("clearPdfBtn").emit("click");
    assert.equal(get("pdfExtractOutput").value, "");
});
