(() => {
"use strict";
// Expression evaluator (no eval, safe under extension CSP). Shared by the popup and the on-page calculator.

class CalcError extends Error {}

const CONSTANTS = { pi: Math.PI, e: Math.E };

const FUNCTIONS = {
  sqrt: Math.sqrt,
  cbrt: Math.cbrt,
  abs: Math.abs,
  exp: Math.exp,
  ln: Math.log,
  log: Math.log10,
  log10: Math.log10,
  sin: Math.sin,
  cos: Math.cos,
  tan: Math.tan,
  asin: Math.asin,
  acos: Math.acos,
  atan: Math.atan,
  arcsin: Math.asin,
  arccos: Math.acos,
  arctan: Math.atan,
  sinh: Math.sinh,
  cosh: Math.cosh,
  tanh: Math.tanh,
  sec: (x) => 1 / Math.cos(x),
  csc: (x) => 1 / Math.sin(x),
  cot: (x) => 1 / Math.tan(x),
  floor: Math.floor,
  ceil: Math.ceil,
  round: Math.round
};

function tokenize(src) {
  const tokens = [];
  let i = 0;
  let hadSpaceSinceLastToken = false;

  while (i < src.length) {
    const ch = src[i];

    if (/\s/.test(ch)) {
      hadSpaceSinceLastToken = true;
      i++;
      continue;
    }

    const prevToken = tokens[tokens.length - 1];

    const num = /^(\d+\.?\d*|\.\d+)([eE][+-]?\d+)?/.exec(src.slice(i));
    if (num) {
      const rawNum = num[0];
      const afterNum = src[i + rawNum.length];

      // Reject whitespace separating numbers (e.g. "1 000") or extra decimals (e.g. "1.2.3")
      if (
        (hadSpaceSinceLastToken && prevToken && prevToken.type === "num") ||
        afterNum === "."
      ) {
        throw new CalcError("Invalid expression");
      }

      // Avoid treating "2e" (Euler's constant) as an exponent: regex requires digits after e.
      tokens.push({ type: "num", value: parseFloat(rawNum) });
      i += rawNum.length;
      hadSpaceSinceLastToken = false;
      continue;
    }

    if (ch === ".") {
      throw new CalcError("Invalid expression");
    }

    const id = /^[A-Za-z_][A-Za-z0-9_]*/.exec(src.slice(i));
    if (id) {
      tokens.push({ type: "id", value: id[0].toLowerCase() });
      i += id[0].length;
      hadSpaceSinceLastToken = false;
      continue;
    }

    if (src.startsWith("**", i)) {
      tokens.push({ type: "op", value: "^" });
      i += 2;
      hadSpaceSinceLastToken = false;
      continue;
    }
    if ("+-*/^()!".includes(ch)) {
      tokens.push({ type: "op", value: ch });
      i++;
      hadSpaceSinceLastToken = false;
      continue;
    }
    if (ch === "×") {
      tokens.push({ type: "op", value: "*" });
      i++;
      hadSpaceSinceLastToken = false;
      continue;
    }
    if (ch === "÷") {
      tokens.push({ type: "op", value: "/" });
      i++;
      hadSpaceSinceLastToken = false;
      continue;
    }
    if (ch === "π") {
      tokens.push({ type: "id", value: "pi" });
      i++;
      hadSpaceSinceLastToken = false;
      continue;
    }

    throw new CalcError("Invalid expression");
  }
  return tokens;
}

function factorial(n) {
  if (!Number.isInteger(n) || n < 0) throw new CalcError("Factorial needs a non-negative integer");
  if (n > 170) throw new CalcError("Result is too large");
  let r = 1;
  for (let k = 2; k <= n; k++) r *= k;
  return r;
}

const TRIG_IN = new Set(["sin", "cos", "tan", "sec", "csc", "cot"]);
const TRIG_OUT = new Set(["asin", "acos", "atan", "arcsin", "arccos", "arctan"]);

function callFunction(name, arg, deg) {
  let a = arg;
  if (deg && TRIG_IN.has(name)) {
    a = (arg * Math.PI) / 180;
  }

  if (TRIG_IN.has(name)) {
    // At odd multiples of pi/2 (or 90 deg), cos(a) is ~0 so tan and sec are undefined
    if ((name === "tan" || name === "sec") && Math.abs(Math.cos(a)) < 1e-15) {
      throw new CalcError("Result is undefined");
    }
    // At multiples of pi (or 180 deg), sin(a) is ~0 so csc and cot are undefined
    if ((name === "csc" || name === "cot") && Math.abs(Math.sin(a)) < 1e-15) {
      throw new CalcError("Result is undefined");
    }
  }

  let r = FUNCTIONS[name](a);

  if (deg && TRIG_IN.has(name)) {
    if (name === "sin" && arg % 180 === 0) r = 0;
    if (name === "cos" && Math.abs(arg % 180) === 90) r = 0;
    if (name === "tan" && arg % 180 === 0) r = 0;
  }

  if (deg && TRIG_OUT.has(name)) {
    r = (r * 180) / Math.PI;
  }

  return r;
}

function evaluate(src, options) {
  const deg = !!options && options.angle === "deg";
  const tokens = tokenize(src);
  let pos = 0;

  const peek = () => tokens[pos];
  const isOp = (v) => peek() && peek().type === "op" && peek().value === v;

  // expression := term (('+' | '-') term)*
  function parseExpression() {
    let left = parseTerm();
    while (isOp("+") || isOp("-")) {
      const op = tokens[pos++].value;
      const right = parseTerm();
      left = op === "+" ? left + right : left - right;
    }
    return left;
  }

  // Does the next token start an operand? (used for implicit multiplication like 2(3) or 2pi)
  function startsOperand() {
    const t = peek();
    if (!t) return false;
    return t.type === "num" || t.type === "id" || (t.type === "op" && t.value === "(");
  }

  // term := unary (('*' | '/' | implicit) unary)*
  function parseTerm() {
    let left = parseUnary();
    for (;;) {
      if (isOp("*")) {
        pos++;
        left *= parseUnary();
      } else if (isOp("/")) {
        pos++;
        const right = parseUnary();
        if (right === 0) throw new CalcError("Cannot divide by zero");
        left /= right;
      } else if (startsOperand()) {
        left *= parseUnary();
      } else {
        return left;
      }
    }
  }

  // unary := ('-' | '+') unary | power
  function parseUnary() {
    if (isOp("-")) { pos++; return -parseUnary(); }
    if (isOp("+")) { pos++; return parseUnary(); }
    return parsePower();
  }

  // power := postfix ('^' unary)?   (right associative, so 2^3^2 = 2^9 and 2^-1 works)
  function parsePower() {
    const base = parsePostfix();
    if (isOp("^")) {
      pos++;
      return Math.pow(base, parseUnary());
    }
    return base;
  }

  // postfix := primary '!'*
  function parsePostfix() {
    let v = parsePrimary();
    while (isOp("!")) { pos++; v = factorial(v); }
    return v;
  }

  function parsePrimary() {
    const t = tokens[pos];
    if (!t) throw new CalcError("Expression ended unexpectedly");

    if (t.type === "num") { pos++; return t.value; }

    if (t.type === "id") {
      pos++;
      if (t.value in FUNCTIONS) {
        if (!isOp("(")) throw new CalcError(`${t.value} needs parentheses, like ${t.value}(2)`);
        pos++;
        const arg = parseExpression();
        if (!isOp(")")) throw new CalcError("Missing closing parenthesis");
        pos++;
        return callFunction(t.value, arg, deg);
      }
      if (t.value in CONSTANTS) return CONSTANTS[t.value];
      throw new CalcError(`Unknown name "${t.value}"`);
    }

    if (t.value === "(") {
      pos++;
      const v = parseExpression();
      if (!isOp(")")) throw new CalcError("Missing closing parenthesis");
      pos++;
      return v;
    }

    throw new CalcError(`Unexpected "${t.value}"`);
  }

  if (tokens.length === 0) throw new CalcError("Enter an expression");
  const result = parseExpression();
  if (pos < tokens.length) {
    const t = tokens[pos];
    throw new CalcError(t.value === ")" ? "Extra closing parenthesis" : `Unexpected "${t.value}"`);
  }
  if (Number.isNaN(result)) throw new CalcError("Result is undefined");
  if (!Number.isFinite(result)) throw new CalcError("Result is too large");
  return result;return result;
}

function formatResult(n) {
  // Trim floating-point noise (0.1 + 0.2 -> 0.3)
  const cleaned = parseFloat(n.toPrecision(12));
  return Object.is(cleaned, -0) ? "0" : String(cleaned);
}


globalThis.WWCalc = { evaluate, formatResult, CalcError };
})();
