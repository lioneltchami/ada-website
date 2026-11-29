// Run against a local static server serving dist/client. All API calls are mocked.
import assert from "node:assert/strict";
import { chromium } from "playwright";

const base = new URL(process.argv[2] || "http://127.0.0.1:4322");
assert(["127.0.0.1", "localhost"].includes(base.hostname), "Use a local preview only");
const browser = await chromium.launch();
const inquiryPages = [
  { path: "/contact/", formId: "contact-form", fallback: /email us directly/i, success: /message sent/i },
  { path: "/fr/contact/", formId: "contact-form", fallback: /écrivez-nous directement/i, success: /message envoyé/i },
  { path: "/get-involved/", formId: "volunteer-form", fallback: /email us directly/i, success: /application submitted/i },
];
try {
  for (const { path, formId, fallback, success } of inquiryPages) {
    for (const javaScriptEnabled of [false, true]) {
      const context = await browser.newContext({ javaScriptEnabled, serviceWorkers: "block" });
      const calls = [];
      try {
        await context.route("**/*", async (route) => {
          const req = route.request();
          const url = new URL(req.url());
          if (url.origin !== base.origin) return route.abort();
          if (url.pathname === "/api/contact") {
            calls.push({ method: req.method(), search: url.search, body: req.postData(), type: req.headers()["content-type"] });
            return route.fulfill({ status: calls.length === 1 ? 500 : 200, json: {} });
          }
          return route.continue();
        });
        const page = await context.newPage();
        const target = new URL(path, base).href;
        assert((await page.goto(target))?.ok(), path);
        const form = page.locator(`#${formId}`);
        const fieldset = form.locator("fieldset[data-form-fields]");
        const name = form.locator('[name="name"]');
        const submit = form.locator('[type="submit"]');
        const directEmail = page.getByText(fallback).getByRole("link", { name: "info@apotidev.org" });
        assert(await directEmail.isVisible());
        assert.equal(await directEmail.getAttribute("href"), "mailto:info@apotidev.org");
        assert.equal((await form.getAttribute("method"))?.toLowerCase(), "post");
        assert.equal(await form.getAttribute("action"), "/api/contact");
        if (!javaScriptEnabled) {
          assert.notEqual(await fieldset.getAttribute("disabled"), null);
          for (const control of await fieldset.locator("input, textarea, select, button").all()) {
            assert(await control.isDisabled());
          }
          await directEmail.focus();
          await page.keyboard.press("Enter");
          assert.equal(calls.length, 0);
          assert.equal(page.url(), target);
        } else {
          await name.fill("Synthetic Tester");
          await form.locator('[name="email"]').fill("dummy@example.test");
          const subject = form.locator('[name="subject"]');
          if (await subject.count()) await subject.fill("Synthetic subject");
          const message = "Synthetic test message, not an inquiry.";
          await form.locator('[name="message"]').fill(message);
          await submit.click();
          await form.locator("p[data-form-msg]").waitFor();
          assert(await submit.isEnabled(), "Retry must be available after error");
          assert.equal(await name.inputValue(), "Synthetic Tester");
          await submit.click();
          await form.getByText(success).first().waitFor();
          assert.equal(await name.inputValue(), "");
          assert.equal(calls.length, 2);
          for (const call of calls) {
            assert.equal(call.method, "POST");
            assert.equal(call.search, "");
            assert.equal(call.type, "application/json");
            const body = JSON.parse(call.body);
            assert.equal(body.name, "Synthetic Tester");
            assert.equal(body.email, "dummy@example.test");
            if (formId === "contact-form") {
              assert.equal(body.subject, "Synthetic subject");
              assert.equal(body.message, message);
            } else {
              assert.match(body.subject, /^Volunteer Application/);
              assert(body.message.endsWith(message));
            }
          }
          assert.equal(page.url(), target);
        }
        console.log(`${path}: ${javaScriptEnabled ? "mocked failure, retry, and successful JSON POST" : "fields disabled and email available without JavaScript"}`);
      } finally {
        await context.close();
      }
    }
  }
} finally {
  await browser.close();
}
