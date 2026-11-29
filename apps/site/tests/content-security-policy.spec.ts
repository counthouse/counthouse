import { expect, test, type Page } from "@playwright/test";

import { builtPages } from "../scripts/built-pages.mts";
import { htmlLang } from "../src/i18n/locales.ts";

declare global {
  interface Window {
    cspViolations: string[];
  }
}

// The policy comes from `public/_headers`, which the test server applies. Violations are recorded
// from before the first script runs.
async function recordViolations(page: Page) {
  await page.addInitScript(() => {
    window.cspViolations = [];
    document.addEventListener("securitypolicyviolation", (event) =>
      window.cspViolations.push(
        `${event.effectiveDirective} ${event.blockedURI}`,
      ),
    );
  });
}

const violations = (page: Page) => page.evaluate(() => window.cspViolations);

for (const path of [...builtPages(), "/no-such-page/"])
  test(`${path} loads without breaking the content security policy`, async ({
    page,
  }) => {
    await recordViolations(page);
    const response = await page.goto(path);
    expect(response?.headers()["content-security-policy"]).toContain(
      "default-src 'none'",
    );
    expect(await violations(page)).toEqual([]);
  });

// After load, Next prefetches the linked pages' data with `fetch`, which `connect-src` governs.
test("prefetching and following a link break no rule of the policy", async ({
  page,
}) => {
  await recordViolations(page);
  // `__next.*.txt` is Next's undocumented name for a page's data; a rename makes this wait time out.
  const prefetched = page.waitForResponse(/\/pt\/__next\..*\.txt/);
  await page.goto("/es/");
  await prefetched;
  await page.getByRole("link", { name: "Português" }).first().click();
  await expect(page).toHaveURL(/\/pt\/$/);
  await expect(page.locator("html")).toHaveAttribute("lang", htmlLang.pt);
  expect(await violations(page)).toEqual([]);
});
