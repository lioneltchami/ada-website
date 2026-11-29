// Run against an ADA preview: node scripts/verify-volunteer-navigation.mjs http://127.0.0.1:4321
import assert from "node:assert/strict";
import { chromium } from "playwright";

const base = process.argv[2] || "http://127.0.0.1:4321";
const browser = await chromium.launch({ channel: process.env.ADA_BROWSER || undefined });
const page = await browser.newPage({ reducedMotion: "reduce" });
if (process.env.ADA_OFFLINE_ASSETS === "1") {
  await page.route("**/*", (route) =>
    new URL(route.request().url()).origin === new URL(base).origin
      ? route.continue()
      : route.abort(),
  );
}

try {
  for (const { prefix, label, fragment, donate, heading } of [
    {
      prefix: "", label: "Volunteer", fragment: "volunteer", donate: "Donate",
      heading: "Volunteer Opportunities",
    },
    {
      prefix: "/fr", label: "Bénévolat", fragment: "benevole", donate: "Donner",
      heading: "Possibilités de bénévolat",
    },
  ]) {
    const href = `${prefix}/get-involved/#${fragment}`;
    for (const width of [320, 390, 1279, 1280, 1440]) {
      await page.setViewportSize({ width, height: 800 });
      const response = await page.goto(new URL(`${prefix}/stories/`, base).href, { waitUntil: "domcontentloaded" });
      assert(response?.ok(), `${prefix}: Stories did not load`);
      await page.evaluate(() => Promise.race([document.fonts.ready, new Promise((done) => setTimeout(done, 3_000))]).then(() => undefined));
      const toggle = page.locator("#mobile-menu-btn");
      const panel = page.locator("#mobile-menu");
      const desktopNav = page.locator("[data-desktop-navigation]");
      assert.equal(await toggle.isVisible(), width < 1280);
      assert.equal(await desktopNav.isVisible(), width >= 1280);
      assert.equal(await page.locator("#language-navigation").isVisible(), true);
      assert.equal(
        await page.locator("[data-header-actions]").getByRole("link", { name: donate, exact: true }).isVisible(),
        true,
      );
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), width);
      if (width < 1280) {
        await toggle.focus();
        await page.keyboard.press("Enter");
        assert.equal(await panel.isVisible(), true);
      } else {
        const layout = await page.evaluate(() => {
          const nav = document.querySelector("[data-desktop-navigation]");
          const links = [...nav.querySelectorAll("a")].map((node) => node.getBoundingClientRect());
          const brand = document.querySelector("[data-header-brand]").getBoundingClientRect();
          const actions = document.querySelector("[data-header-actions]").getBoundingClientRect();
          return { clear: links.every((link) => link.left >= brand.right && link.right <= actions.left) };
        });
        assert.equal(layout.clear, true, `${prefix}: links overlap masthead at ${width}px`);
      }
      const nav = width < 1280 ? panel : desktopNav;
      const link = nav.getByRole("link", { name: label, exact: true });
      assert.equal(await link.getAttribute("href"), href);
      await link.focus();
      await page.keyboard.press("Enter");
      await page.waitForURL((url) => url.pathname + url.hash === href);
      const target = page.locator(`#${fragment}`);
      assert.equal(await target.getByRole("heading", { name: heading, exact: true }).count(), 1);
      await page.waitForFunction((id) => {
        const target = document.getElementById(id);
        const header = document.getElementById("site-header");
        return target && header &&
          target.getBoundingClientRect().top >= header.getBoundingClientRect().bottom - 1 &&
          target.getBoundingClientRect().top < innerHeight;
      }, fragment);
      if (width < 1280) {
        await toggle.click();
        await link.click();
        assert.equal(await panel.isVisible(), false, "same-page fragment must close menu");
      }
      if (prefix === "/fr") {
        await target.getByRole("link", { name: "Nous contacter pour faire du bénévolat" }).click();
        await page.waitForURL((url) => url.pathname === "/fr/contact/" && url.hash === "#contact-form-heading");
        assert.equal(await page.getByRole("heading", { name: "Envoyez-nous un message" }).isVisible(), true);
        assert.equal(await page.locator("#contact-form").isVisible(), true);
      }
      console.log(`${prefix || "EN"} ${width}px: volunteer section reached; masthead preserved`);
    }
  }
} finally {
  await browser.close();
}
