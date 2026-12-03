const assert = require("node:assert/strict");
const fs = require("node:fs");
const vm = require("node:vm");
const path = require("node:path");
const test = require("node:test");
const root = path.join(__dirname, "..", "extension", "leaderboard");
const read = file => fs.readFileSync(path.join(root, file), "utf8");

const key = "wwLeaderboardMember";
const stored = {};
const alarms = new Map();
const server = [];
let offline = false;
let onMessage;
let onAlarm;
let now = 1000;
const token = "test-token";
const popup = { url: "chrome-extension://test/popup.html" };
const question = {
    url: "https://webwork.elearning.ubc.ca/webwork2/course/set/1/?user=private",
    frameId: 0
};

const local = {
    get: async key => key === null ? { ...stored } : { [key]: stored[key] },
    set: async values => Object.assign(stored, values),
    remove: async keys => [].concat(keys).forEach(key => delete stored[key]),
};
const api = {
    storage: { local },
    alarms: {
        get: async name => alarms.get(name),
        create: async (name, settings) => alarms.set(name, settings),
        clear: async name => alarms.delete(name),
        onAlarm: { addListener: callback => { onAlarm = callback; } }
    },
    runtime: {
        getURL: path => "chrome-extension://test/" + path,
        onMessage: { addListener: callback => { onMessage = callback; } },
    }
};
const fakeFetch = async (url, init) => {
    server.push({ url, method: init.method, headers: init.headers, body: JSON.parse(init.body ?? "null") });
    if (offline) throw Error("Offline");
    if (url.endsWith("/members")) return Response.json({ username: "Student", token }, { status: 201 });
    if (url.includes("/assignments/")) return Response.json({ rows: [] });
    return new Response(null, { status: 204 });
};

vm.runInNewContext(read("background.js"), {
    chrome: api, fetch: fakeFetch, URL, crypto, TextEncoder, AbortSignal,
    Date: { now: () => now }
});
const send = (type, data = {}, sender = popup) => new Promise(resolve => {
    assert.equal(onMessage({ type: "leaderboard:" + type, ...data }, sender, resolve), true);
});

const tabStorage = new Map();
const published = [];
function openQuestion({ feedback = "", visible = true } = {}) {
    const events = {};
    const form = {};
    const doc = {
        addEventListener: (type, callback) => { events[type] = callback; },
        querySelector: selector => selector.startsWith("#problemMainForm") ? form : { textContent: feedback },
        visibilityState: visible ? "visible" : "hidden",
        hasFocus: () => doc.visibilityState === "visible"
    };
    const browser = {
        ...api,
        storage: { local, onChanged: { addListener: callback => { events.consent = callback; } } },
        runtime: { sendMessage: data => { published.push(data); return send("activity", data, question); } }
    };
    vm.runInNewContext(read("tracker.js") + "\ntrackLeaderboardQuestion(() => false);", {
        chrome: browser, document: doc, window: doc,
        location: new URL(question.url), crypto,
        Date: { now: () => now }, performance: { now: () => now },
        sessionStorage: {
            getItem: key => tabStorage.get(key) ?? null,
            removeItem: key => tabStorage.delete(key),
            setItem: (key, item) => tabStorage.set(key, item),
        },
        setInterval: callback => { events.tick = callback; }, clearInterval: () => {},
    });
    return { events, form, doc };
}

test("tracker respects opt-in, counts activity, and retries offline uploads", async () => {
    const { events, form, doc } = openQuestion({ feedback: "You received a score of 100% for this attempt." });
    await Promise.resolve();
    events.submit({ target: form, submitter: { name: "submitAnswers" } });
    assert.equal(published.length, 0);

    assert.equal((await send("join", { username: "Student" })).data, "Student");
    events.consent({ [key]: { newValue: stored[key] } }, "local");
    now += 4000;
    events.submit({ target: form, submitter: { name: "previewAnswers" } });
    assert.equal(published.length, 0);
    events.submit({ target: form, submitter: { name: "submitAnswers" } });
    assert.equal(published.at(-1).attempts, 1);
    assert.equal(published.at(-1).milliseconds, 4000);
    assert.equal(published.at(-1).completed, false);
    now += 1000;
    doc.visibilityState = "hidden";
    events.visibilitychange();
    now += 10000;
    events.tick();
    assert.equal(published.at(-1).milliseconds, 5000);

    openQuestion({ feedback: "You received a score of 80% for this attempt. Your overall recorded score is 100%." });
    await Promise.resolve();
    assert.equal(published.some(item => item.completed), false);

    doc.visibilityState = "visible";
    events.focus();
    events.submit({ target: form, submitter: { name: "checkAnswers" } });
    openQuestion({ feedback: "You received a score of 100% for this attempt." });
    await Promise.resolve();
    assert.equal(published.at(-1).completed, true);

    const url = question.url.replace("/1/?user=private", "/");
    offline = true;
    onAlarm({ name: "wwLeaderboardSync" });
    assert.equal((await send("standings", { url })).error, "Offline");
    assert.ok(Object.keys(stored).some(key => key.startsWith("wwLeaderboardPending:")));
    offline = false;
    assert.equal((await send("standings", { url })).data.assignment, "set");
    const sent = server.filter(request => request.method === "PUT").at(-1);
    assert.deepEqual(Object.keys(sent.body).sort(),
        ["assignment", "attempts", "completed", "milliseconds", "question", "session"]);
    assert.match(sent.body.question, /^[0-9a-f]{64}$/);
    assert.ok(!JSON.stringify(server).includes("private"));

    await send("leave");
    assert.equal((await send("status")).data, null);
    assert.ok(!Object.keys(stored).some(key => key.startsWith("wwLeaderboardPending:")));
});
