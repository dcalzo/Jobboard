const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const vm = require("node:vm");

const template = fs.readFileSync("views/company/pagamento/index.html", "utf8");
const script = template.match(/<script>\s*([\s\S]*?)<\/script>/)[1];

function createPage(clipboard, secure, copyResult, isPixNotice = false) {
    const field = {
        value: "example-payment-value",
        selected: false,
        focus() {},
        select() { this.selected = true; },
        setSelectionRange() {}
    };
    const status = {
        textContent: "",
        role: "status",
        classList: { contains: name => isPixNotice && name === "pix-copy-notice" },
        setAttribute(name, value) { assert.equal(name, "role"); this.role = value; }
    };
    const timers = [];
    const clearedTimers = [];
    const document = {
        getElementById(id) {
            if (id === "paymentPageData") return { textContent: '{"allTasks":[]}' };
            if (id === "field") return field;
            if (id === "status") return status;
            throw new Error(`Unexpected element: ${id}`);
        },
        addEventListener() {},
        execCommand(command) {
            assert.equal(command, "copy");
            return copyResult;
        }
    };
    const context = {
        document,
        navigator: { clipboard },
        window: {
            isSecureContext: secure,
            setTimeout(callback, delay) {
                timers.push({ callback, delay });
                return timers.length;
            },
            clearTimeout(id) { clearedTimers.push(id); }
        }
    };
    vm.runInNewContext(script, context);
    return { ...context, field, status, timers, clearedTimers };
}

test("copies the exact field value using the clipboard", async () => {
    let copied;
    const page = createPage({ writeText: async value => { copied = value; } }, true);
    await page.copyPaymentText("field", "status");
    assert.equal(copied, page.field.value);
    assert.equal(page.status.textContent, "Copied to clipboard.");
});

test("copies selected text when the clipboard API is unavailable", async () => {
    const page = createPage(undefined, false, true);
    await page.copyPaymentText("field", "status");
    assert.equal(page.field.selected, true);
    assert.equal(page.status.textContent, "Copied to clipboard.");
});

test("reports clipboard failures and selects the text for manual copying", async () => {
    const page = createPage({ writeText: async () => { throw new Error("Permission denied"); } }, true);
    await page.copyPaymentText("field", "status");
    assert.equal(page.field.selected, true);
    assert.match(page.status.textContent, /Unable to copy automatically/);

    const fallbackPage = createPage(undefined, false, false);
    await fallbackPage.copyPaymentText("field", "status");
    assert.match(fallbackPage.status.textContent, /Unable to copy automatically/);
});

test("PIX copy shows a confirmation balloon and clears it after five seconds", async () => {
    const page = createPage({ writeText: async () => {} }, true, undefined, true);
    await page.copyPaymentText("field", "status");
    assert.equal(page.status.textContent, "Copied to clipboard.");
    assert.equal(page.status.role, "status");
    assert.equal(page.timers[0].delay, 5000);
    await page.copyPaymentText("field", "status");
    assert.ok(page.clearedTimers.includes(1));
    page.timers[1].callback();
    assert.equal(page.status.textContent, "");
});

test("PIX copy failure shows a persistent error instead of a success balloon", async () => {
    const page = createPage({ writeText: async () => { throw new Error("Permission denied"); } }, true, undefined, true);
    await page.copyPaymentText("field", "status");
    assert.equal(page.status.role, "alert");
    assert.match(page.status.textContent, /Unable to copy automatically/);
    assert.equal(page.timers.length, 0);
});
