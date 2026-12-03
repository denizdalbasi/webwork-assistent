const assert = require("node:assert/strict");
const test = require("node:test");
const { loadScript, TestElement } = require("./extension-test-helpers.cjs");

const location = new URL("https://webwork.elearning.ubc.ca/webwork2/course/set/1/?effectiveUser=test");

test("session monitor distinguishes expired sessions from ordinary requests", async () => {
    const messages = [];
    class MockXHR extends TestElement {
        open(method, url) { this.opened = [method, url]; }
        send(body) { this.body = body; }
    }
    let response;
    const window = {
        fetch: async () => response,
        postMessage: (message, origin) => messages.push({message, origin}),
    };
    loadScript({ window, XMLHttpRequest: MockXHR, URL, Request, location, console: {log() {}} },
        "session/auth-monitor.js");

    async function fetchAt(url, nextResponse) {
        response = nextResponse;
        assert.equal(await window.fetch(url), response);
        await new Promise(resolve => setImmediate(resolve));
    }
    await fetchAt("https://example.com/data", {status: 401});
    await fetchAt("/webwork2/api", new Response("OK", {headers: {"content-type": "text/plain"}}));
    await fetchAt("/webwork2/api", {status: 200, redirected: true, url: location.href});
    await fetchAt("/webwork2/api", new Response("<p>question</p>", {headers: {"content-type": "text/html"}}));
    assert.equal(messages.length, 0);

    await fetchAt(new Request(location), {status: 403, url: location.href});
    await fetchAt("/webwork2/api", {status: 200, redirected: true, url: location.origin + "/login"});
    await fetchAt("/webwork2/api", new Response("<p>Your session has expired</p>",
        {headers: {"content-type": "text/html"}}));
    await fetchAt("/webwork2/api", new Response('<form action="/login">Sign in</form>',
        {headers: {"content-type": "text/html"}}));
    assert.deepEqual(messages.map(({message}) => message.status), [403, 200, 200, 200]);
    assert.ok(messages.every(({message, origin}) =>
        message.type === "AUTH_FAILURE" && origin === location.origin));

    const xhr = new MockXHR();
    xhr.open("POST", "/webwork2/api");
    xhr.send("test");
    xhr.status = 200;
    xhr.responseType = "text";
    xhr.responseText = "Your session has timed out";
    await xhr.emit("load");
    assert.equal(messages.at(-1).message.url, "/webwork2/api");
    assert.deepEqual(xhr.opened, ["POST", "/webwork2/api"]);
    assert.equal(xhr.body, "test");

    const external = new MockXHR();
    external.open("GET", "https://example.com/api");
    external.status = 401;
    external.send();
    await external.emit("load");
    assert.equal(messages.length, 5);
});

test("answer protection keeps manual and automatic backups separate and restores through both controls", async () => {
    function answer(name, value, options = {}) {
        return Object.assign(new TestElement(), {name, value, matches: () => true}, options);
    }
    const first = answer("AnSwEr1", "original");
    const second = answer("AnSwEr2", "second");
    const disabled = answer("AnSwEr3", "skip", {disabled: true});
    const document = new TestElement();
    document.querySelectorAll = () => [first, second, disabled];
    document.querySelector = () => null;
    document.body = {innerText: "WeBWorK problem"};
    const storage = {floatingPanelEnabled: false};
    const timers = new Map();
    let timerId = 0;
    let interval;
    let clock = 0;
    let onMessage;
    let onStorage;
    const chrome = {
        storage: {
            local: {
                get: (_keys, done) => done(storage),
                set: (values, done) => { Object.assign(storage, values); done?.(); },
            },
            onChanged: {addListener: callback => { onStorage = callback; }},
        },
        runtime: {onMessage: {addListener: callback => { onMessage = callback; }}},
    };
    loadScript({
        document, location, chrome, URL, Element: TestElement, Event,
        Date: class extends Date { static now() { return clock; } },
        MutationObserver: class { observe() {} },
        setTimeout: callback => { timers.set(++timerId, callback); return timerId; },
        clearTimeout: id => { timers.delete(id); },
        setInterval: callback => { interval = callback; },
        console: {log() {}, warn() {}},
    }, "session/session-protection.js");

    const send = action => new Promise(resolve => onMessage({action}, {}, resolve));
    assert.equal((await send("GET_STATUS")).answerCount, 2);
    assert.equal((await send("RESTORE_ANSWERS")).ok, false);
    assert.equal((await send("SAVE_ANSWERS_NOW")).ok, true);
    const manualKey = Object.keys(storage).find(key => key.startsWith("wwlp_manual_backup_"));
    assert.ok(!manualKey.includes("effectiveUser"));
    assert.equal(storage[manualKey].answers.AnSwEr3, undefined);

    first.value = "automatic copy";
    await document.emit("input", {target: first});
    await document.emit("change", {target: first});
    assert.equal(timers.size, 1);
    for (const [id, callback] of timers) {
        timers.delete(id);
        callback();
    }
    const autoKey = Object.keys(storage).find(key => key.startsWith("wwlp_backup_"));
    assert.equal(storage[autoKey].answers.AnSwEr1, "automatic copy");
    assert.equal(storage[manualKey].answers.AnSwEr1, "original");

    await document.emit("wwlp-session-command", {detail: {action: "RESTORE_ANSWERS"}});
    assert.equal(first.value, "original");
    first.value = "dock save";
    await document.emit("wwlp-session-command", {detail: {action: "SAVE_ANSWERS_NOW"}});
    first.value = "edited";
    assert.equal((await send("RESTORE_ANSWERS")).ok, true);
    assert.equal(first.value, "dock save");
    assert.equal((await send("GET_STATUS")).hasBackup, true);

    clock = 26 * 60_000;
    interval();
    assert.match(storage.wwlpProtectionStatus.message, /may expire soon/);
    clock = 31 * 60_000;
    interval();
    assert.match(storage.wwlpProtectionStatus.message, /limit has passed/);
    onStorage({protectionEnabled: {newValue: false}}, "local");
    await document.emit("input", {target: first});
    assert.equal(timers.size, 0);
});
