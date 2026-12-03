const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

function loadScript(context, file) {
    const filename = path.join(__dirname, "..", "extension", file);
    return vm.runInNewContext(fs.readFileSync(filename, "utf8"), context, { filename });
}

class TestElement {
    constructor() {
        this.children = [];
        this.events = new Map();
        this.attributes = new Map();
        this.style = {};
        this.dataset = {};
        this.value = "";
        this.selectionStart = this.selectionEnd = 0;
        this.className = "";
        this.textContent = "";
        this.classList = {
            contains: name => this.className.split(" ").includes(name),
            add: name => {
                if (!this.classList.contains(name)) this.className += " " + name;
            },
            remove: name => { this.className = this.className.split(" ").filter(n => n !== name).join(" "); },
            toggle: (name, enabled) => {
                if (enabled) this.classList.add(name);
                else this.classList.remove(name);
            },
        };
    }
    append(...children) { this.children.push(...children); }
    appendChild(child) { this.append(child); return child; }
    prepend(...children) { this.children.unshift(...children); }
    replaceChildren(...children) { this.children = children; }
    setAttribute(name, value) { this.attributes.set(name, value); }
    getAttribute(name) { return this.attributes.get(name); }
    removeAttribute(name) { this.attributes.delete(name); }
    addEventListener(type, listener) {
        if (!this.events.has(type)) this.events.set(type, []);
        this.events.get(type).push(listener);
    }
    emit(type, details = {}) {
        const event = { target: this, preventDefault() {}, ...details };
        return Promise.all((this.events.get(type) ?? []).map(listener => listener.call(this, event)));
    }
    dispatchEvent(event) { void this.emit(event.type); }
    focus() { this.focused = true; }
    setSelectionRange(start, end) { [this.selectionStart, this.selectionEnd] = [start, end]; }
    setRangeText(text, start, end) {
        this.value = this.value.slice(0, start) + text + this.value.slice(end);
        this.setSelectionRange(start + text.length, start + text.length);
    }
    find(predicate) {
        if (predicate(this)) return this;
        for (const child of this.children) {
            const found = child.find?.(predicate);
            if (found) return found;
        }
    }
}

module.exports = { loadScript, TestElement };
