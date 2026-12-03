const assert = require("node:assert/strict");
const test = require("node:test");
const { loadScript, TestElement } = require("./extension-test-helpers.cjs");

test("on-page tools toggle the calculator and ask before loading Desmos", async () => {
    class ToolNode extends TestElement {
        constructor(tag) {
            super();
            this.tag = tag;
            this.offsetWidth = 300;
            this.offsetHeight = 300;
        }
        attachShadow() { this.shadowRoot = new ToolNode("shadow"); return this.shadowRoot; }
        append(...nodes) {
            for (const node of nodes) node.parent = this;
            super.append(...nodes);
        }
        remove() { this.parent.children.splice(this.parent.children.indexOf(this), 1); }
        insertBefore(node, sibling) { this.children.splice(this.children.indexOf(sibling), 0, node); }
    }
    const documentElement = new ToolNode("html");
    const storage = {};
    let focused = false;
    const states = [];
    const context = {
        document: {
            documentElement,
            createElement: tag => new ToolNode(tag),
            getElementById: id => documentElement.find(node => node.id === id),
        },
        window: {innerWidth: 800, innerHeight: 700, dispatchEvent: event => states.push(event.detail.open)},
        CustomEvent,
        WWCalcUI: {CSS: "", mount: () => ({focus: () => { focused = true; }})},
        chrome: {storage: {local: {
            get: (_key, done) => done(storage),
            set: values => Object.assign(storage, values),
        }}},
    };
    loadScript(context, "calculator/tools.js");
    loadScript(context, "calculator/tools.js");
    assert.equal(documentElement.children.length, 1);
    const shadow = documentElement.children[0].shadowRoot;
    const button = text => shadow.find(node => node.tag === "button" && node.textContent === text);
    await button("Calculator").emit("click");
    assert.equal(focused, true);
    assert.equal(storage.wwCalcOpen, true);
    await button("Calculator").emit("click");
    assert.deepEqual(states, [true, false]);

    const graph = button("Graphing");
    let opening = graph.emit("click");
    await Promise.resolve();
    assert.equal(button("Enable Desmos").disabled, true);
    await button("Cancel").emit("click");
    await opening;
    assert.equal(shadow.find(node => node.tag === "iframe"), undefined);

    opening = graph.emit("click");
    await Promise.resolve();
    const checkbox = shadow.find(node => node.type === "checkbox");
    checkbox.checked = true;
    await checkbox.emit("change");
    assert.equal(button("Enable Desmos").disabled, false);
    await button("Enable Desmos").emit("click");
    await opening;
    assert.equal(storage.wwDesmosAcknowledged, true);
    const frame = shadow.find(node => node.tag === "iframe");
    assert.equal(frame.src, "https://www.desmos.com/calculator");
    await graph.emit("click");
    assert.equal(graph.getAttribute("aria-pressed"), "false");
    await graph.emit("click");
    assert.equal(shadow.find(node => node.tag === "iframe"), frame);
    await button("3D").emit("click");
    assert.equal(button("3D").getAttribute("aria-pressed"), "true");
});

test("practice mode requires a prior attempt and restores the original answers on exit", async () => {
    const form = new TestElement();
    const result = new TestElement();
    const answer = Object.assign(new TestElement(), {tagName: "INPUT", type: "text", value: "original"});
    const choice = Object.assign(new TestElement(), {tagName: "INPUT", type: "checkbox", checked: true});
    answer.className = "correct";
    const document = {
        body: {innerText: ""},
        querySelector: selector => selector === "#problemMainForm" ? form : null,
        querySelectorAll: () => [result],
        createElement: () => new TestElement(),
    };
    form.ownerDocument = document;
    form.querySelector = selector => selector.includes("AnSwEr") ? answer : null;
    form.querySelectorAll = () => [answer, choice];
    const storage = {};
    loadScript({
        document, location: new URL("https://webwork.elearning.ubc.ca/webwork2/course/set/1/"),
        Event, setTimeout: callback => callback(),
        chrome: {storage: {local: {
            get: (_key, done) => done(storage),
            set: values => Object.assign(storage, values),
        }}},
    }, "calculator/practice-mode.js");

    const action = name => form.find(node => node.dataset.action === name);
    await new Promise(resolve => setImmediate(resolve));
    assert.equal(action("start").disabled, true);
    await action("start").emit("click");
    assert.equal(answer.value, "original");

    await form.emit("submit", {submitter: {name: "submitAnswers"}});
    await action("start").emit("click");
    assert.equal(answer.value, "");
    assert.equal(choice.checked, false);
    assert.equal(result.classList.contains("ww-practice-hidden"), true);

    await form.emit("submit", {
        submitter: {name: "previewAnswers"},
        preventDefault() {},
        stopImmediatePropagation() {},
    });
    assert.match(form.find(node => node.classList.contains("ww-practice-note")).textContent, /Preview/);
    answer.value = "practice";
    await action("exit").emit("click");
    assert.equal(answer.value, "original");
    assert.equal(answer.className, "correct");
    assert.equal(choice.checked, true);
    assert.equal(result.classList.contains("ww-practice-hidden"), false);
});
