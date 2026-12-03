const assert = require("node:assert/strict");
const test = require("node:test");
const { loadScript, TestElement } = require("./extension-test-helpers.cjs");

test("live preview renders answer edits and dynamically added fields", async () => {
    const panels = [];
    class Input extends TestElement {
        closest() { return null; }
        matches() { return true; }
        insertAdjacentElement(_position, panel) { panels.push(panel); }
    }
    const answer = Object.assign(new Input(), {name: "AnSwEr1", value: "sqrt(4)+pi"});
    const rejected = Object.assign(new Input(), {name: "AnSwEr2", disabled: true});
    let onStorage;
    let onMutation;
    const rendered = [];
    const document = {
        head: new TestElement(),
        getElementById: () => null,
        querySelector: () => null,
        querySelectorAll: selector => selector === ".wwlp-panel" ? panels : [answer, rejected],
        createElement: () => {
            const element = new TestElement();
            element.querySelector = selector => element.find(node => node.classList.contains(selector.slice(1)));
            return element;
        },
    };
    loadScript({
        document,
        window: {location: {pathname: "/webwork2/course/set/1/"}},
        HTMLInputElement: Input, HTMLTextAreaElement: class {}, Node: {ELEMENT_NODE: 1},
        MutationObserver: class {
            constructor(callback) { onMutation = callback; }
            observe() {}
        },
        chrome: {
            runtime: {getURL: path => path},
            storage: {
                local: {get: (defaults, done) => done(defaults)},
                onChanged: {addListener: callback => { onStorage = callback; }},
            },
        },
        katex: {render: (latex, target) => { rendered.push(latex); target.textContent = latex; }},
        trackLeaderboardQuestion() {},
        studyQuestionStats: { track: async () => {} },
        console: {log() {}},
    }, "content.js");

    assert.equal(panels.length, 1);
    assert.equal(rendered.at(-1), String.raw`\sqrt{4}+\pi`);
    answer.value = "sin(x^2)*2 + 3/4";
    await answer.emit("input");
    assert.equal(rendered.at(-1), String.raw`\sin\left(x^{2}\right) \cdot 2 + \frac{3}{4}`);

    onStorage({previewEnabled: {newValue: false}}, "local");
    assert.equal(panels[0].hidden, true);
    const previous = rendered.length;
    await answer.emit("change");
    assert.equal(rendered.length, previous);
    onStorage({previewEnabled: {newValue: true}}, "local");
    assert.equal(panels[0].hidden, false);
    assert.equal(panels.length, 1);

    const dynamic = Object.assign(new Input(), {name: "AnSwEr3", value: "theta", nodeType: 1});
    onMutation([{addedNodes: [dynamic]}]);
    assert.equal(panels.length, 2);
    assert.equal(rendered.at(-1), String.raw`\theta`);
});
