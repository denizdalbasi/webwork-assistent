const assert = require("node:assert/strict");
const test = require("node:test");
const { loadScript, TestElement } = require("./extension-test-helpers.cjs");

test("calculator respects precedence, notation, functions and angle modes", () => {
    const context = {};
    loadScript(context, "calculator/calc-engine.js");
    const { evaluate, formatResult } = context.WWCalc;
    const cases = [
        ["2 + 3*4 - 6/2", 11], ["(2 + 3)×4÷2", 10], ["2^3^2", 512],
        ["-2**2", -4], ["2^-1", 0.5], ["+3!!", 720], ["0!", 1],
        ["2(3+4)", 14], ["2 3", 6], ["2π", 2 * Math.PI], ["2e", 2 * Math.E],
        [".5 + 2e-2", 0.52], ["sqrt(16)+abs(-3)+log10(100)+ln(e)", 10],
        ["sin(pi)+cos(pi)+tan(0)", -1], ["sin(30)+cos(60)", 1, "deg"],
        ["asin(1)+arccos(0)+atan(1)", 225, "deg"],
        ["sec(60)+csc(30)+cot(45)", 5, "deg"],
    ];
    for (const [expression, expected, angle] of cases) {
        const result = angle ? evaluate(expression, { angle }) : evaluate(expression);
        assert.ok(Math.abs(result - expected) < 1e-10, expression);
    }
    assert.equal(formatResult(evaluate("0.1 + 0.2")), "0.3");
    assert.equal(formatResult(-0), "0");
});

test("calculator rejects invalid expressions with a useful error", () => {
    const context = {};
    loadScript(context, "calculator/calc-engine.js");
    const { evaluate, CalcError } = context.WWCalc;
    for (const [expression, message] of [
        [" ", /Enter an expression/], ["2@", /Unexpected character/],
        ["2+", /ended unexpectedly/], ["2)", /Extra closing parenthesis/],
        ["*2", /Unexpected/], ["missing", /Unknown name/], ["sin 2", /needs parentheses/],
        ["sin(2", /Missing closing parenthesis/], ["(1+2", /Missing closing parenthesis/],
        ["1/0", /Cannot divide by zero/], ["(-1)!", /non-negative integer/],
        ["1.5!", /non-negative integer/], ["171!", /too large/], ["sqrt(-1)", /undefined/],
        ["tan(90)", /undefined/], ["sec(90)", /undefined/],
        ["csc(0)", /undefined/], ["cot(0)", /undefined/],
    ]) {
        assert.throws(() => evaluate(expression, { angle: "deg" }),
            error => error instanceof CalcError && message.test(error.message), expression);
    }
});

test("calculator UI saves angle mode, displays errors and reuses history", async () => {
    let storedAngle;
    let storageChanged;
    const document = {
        createElement: () => new TestElement(),
        createTextNode: text => ({textContent: text}),
    };
    const context = { document, chrome: { storage: {
        local: { get: (_key, done) => done({wwCalcAngle: "rad"}), set: value => { storedAngle = value.wwCalcAngle; } },
        onChanged: { addListener: callback => { storageChanged = callback; } },
    } } };
    loadScript(context, "calculator/calc-engine.js");
    loadScript(context, "calculator/calc-ui.js");
    const container = new TestElement();
    const {input} = context.WWCalcUI.mount(container);
    const byText = text => container.find(node => node.textContent === text);
    const byClass = name => container.find(node => node.classList.contains(name));

    await byText("Degrees").emit("click");
    assert.equal(storedAngle, "deg");
    assert.equal(byClass("wwc-badge").textContent, "DEG");

    input.value = "sin(30)";
    await input.emit("keydown", {key: "Enter"});
    assert.equal(input.value, "0.5");
    assert.match(byClass("wwc-tag").textContent, /DEG/);
    input.value = "1/0";
    await input.emit("keydown", {key: "Enter"});
    assert.match(byClass("wwc-error").textContent, /divide by zero/);
    assert.equal(input.getAttribute("aria-invalid"), "true");

    await byClass("wwc-history").children[0].children[0].emit("click");
    assert.equal(input.value, "0.5");
    assert.equal(byClass("wwc-error").hidden, true);
    storageChanged({wwCalcAngle: {newValue: "rad"}}, "local");
    assert.equal(byClass("wwc-badge").textContent, "RAD");
});
