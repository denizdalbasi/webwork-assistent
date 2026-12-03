const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");
const vm = require("node:vm");
const extension = path.join(__dirname, "..", "extension");
const read = file => fs.readFileSync(path.join(extension, file), "utf8");
const manifest = JSON.parse(read("manifest.json"));
const scripts = manifest.content_scripts[0].js;
assert.ok(scripts.indexOf("leaderboard/popup.js") < scripts.indexOf("content.js"));
assert.ok(!read("popup.html").includes("data-toolbar-only"));
assert.match(read("content.js"), /mountLeaderboard\(shadow\)/);

const popupUrl = "chrome-extension://test/popup.html";
const questionUrl = "https://webwork.elearning.ubc.ca/webwork2/course/assignment/1/";
const popup = {url: popupUrl};
const dock = {url: questionUrl, frameId: 0};
const storageListeners = [];
let listener;
let member;
let tabQueries = 0;
const requests = [];
const chrome = {
    runtime: {
        getURL: () => popupUrl,
        onMessage: {addListener: callback => { listener = callback; }},
    },
    tabs: {query: async () => { tabQueries++; return [{url: questionUrl}]; }},
    storage: {
        onChanged: {addListener: callback => storageListeners.push(callback)},
        local: {
            get: async () => ({wwLeaderboardMember: member}),
            set: async ({wwLeaderboardMember}) => {
                member = wwLeaderboardMember;
                if (member) {
                    for (const callback of storageListeners) callback({wwLeaderboardMember: {}}, "local");
                }
            },
            remove: async () => { member = undefined; }
        }
    },
    alarms: {onAlarm: {addListener: () => {}}, clear: async () => {}}
};
const fetch = async (url, {method}) => {
    requests.push(url);
    if (method === "POST") return Response.json({username: "Student", token: "token"});
    if (method === "DELETE") return new Response(null, {status: 204});
    return Response.json({rows: [{username: "Student", completed: 2, attempts: 3, milliseconds: 2500}]});
};
vm.runInNewContext(read("leaderboard/background.js"), {chrome, fetch, crypto, URL, TextEncoder, AbortSignal});

function element() {
    const events = new Map();
    const attrs = new Map();
    return {
        events, hidden: true, classList: {contains: () => true},
        getAttribute: key => attrs.get(key), setAttribute: (key, value) => attrs.set(key, value),
        removeAttribute: key => attrs.delete(key), querySelectorAll: () => [],
        addEventListener: (key, callback) => events.set(key, callback),
    };
}
function mount(surface) {
    const nodes = new Map();
    const root = {
        getElementById: key => {
            if (!nodes.has(key)) nodes.set(key, element());
            return nodes.get(key);
        },
        querySelector: key => root.getElementById(key),
    };
    const tab = root.querySelector('[data-tab="tab-leaderboard"]');
    const join = root.getElementById("leaderboardJoin");
    join.elements = {username: {value: "Student"}};
    join.reset = () => {};
    const table = root.getElementById("leaderboardStandings");
    table.tBodies = [{
        replaceChildren: () => {},
        insertRow: () => ({insertCell: () => ({}), append: () => {}}),
    }];
    const isDock = surface === dock;
    const document = isDock ? {createElement: () => ({})} : {...root, createElement: () => ({})};
    // Give each UI its own sender, just as Chrome does for each extension context.
    const surfaceChrome = {
        ...chrome,
        runtime: {
            sendMessage: message => new Promise(resolve => listener(message, surface, resolve)),
        },
    };
    vm.runInNewContext(read("leaderboard/popup.js") + (isDock ? "\nmountLeaderboard(root);" : ""), {
        chrome: surfaceChrome, document, root, location: new URL(surface.url)
    });
    return {tab, join, table, busyPanel: root.getElementById("tab-leaderboard"), status: root.getElementById("leaderboardStatus"), leave: root.getElementById("leaderboardLeave")};
}

const drain = async panel => {
    for (let i = 0; i < 200 && panel.getAttribute("aria-busy") === "true"; i++) {
        await new Promise(resolve => setTimeout(resolve, 10));
    }
    assert.notEqual(panel.getAttribute("aria-busy"), "true", "panel stayed busy");
};
test("docked and toolbar leaderboards share membership and standings", async () => {
    const panel = mount(dock);
    await panel.tab.events.get("click")();
    assert.equal(panel.join.hidden, false);
    panel.join.events.get("submit")({preventDefault() {}});
    await drain(panel.busyPanel);
    assert.equal(panel.table.hidden, false, panel.status.textContent);
    assert.equal(tabQueries, 0);
    const panelAssignment = requests.at(-1);

    const toolbar = mount(popup);
    await toolbar.tab.events.get("click")();
    assert.equal(toolbar.join.hidden, true);
    assert.equal(toolbar.table.hidden, false);
    assert.equal(tabQueries, 1);
    assert.equal(requests.at(-1), panelAssignment);

    const requestCount = requests.length;
    await new Promise(resolve => listener({type: "leaderboard:standings", url: questionUrl},
        {url: questionUrl, frameId: 1}, resolve));
    assert.equal(requests.length, requestCount);

    panel.leave.events.get("click")();
    await drain(panel.busyPanel);
    assert.equal(panel.join.hidden, false);
    await toolbar.tab.events.get("click")();
    assert.equal(toolbar.join.hidden, false);
});
