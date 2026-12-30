// Run with the same PW and EXE paths as check-layout.mjs against a local static export.
import assert from "node:assert/strict";
import { createRequire } from "node:module";
const { chromium } = createRequire(import.meta.url)(process.env.PW);
const baseURL = "http://127.0.0.1:4178";
const browser = await chromium.launch({ executablePath: process.env.EXE, headless: true });
try {
  for (const width of [320, 375, 390, 1280]) {
    const page = await browser.newPage({
      baseURL, viewport: { width, height: 820 }, hasTouch: true,
      colorScheme: width % 3 === 0 ? "dark" : "light",
    });
    page.setDefaultTimeout(8000);
    const errors = [];
    page.on("pageerror", e => errors.push(e.message));
    const link = name => page.getByRole("link", { name });
    const checkWidth = async () => {
      const actual = await page.evaluate(() => document.documentElement.scrollWidth);
      assert.ok(actual <= width, page.url() + " overflow " + actual + " at " + width);
    };
    await page.goto("/concepts/dns/", { waitUntil: "networkidle" });
    await checkWidth();
    await link("Quick quiz").tap();
    const quiz = page.locator("#quick-quiz");
    const choose = name => quiz.getByRole("button", { name, exact: true }).tap();
    for (const [i, answer] of ["Recursive resolver", "TTL", "TTL"].entries()) {
      await choose(answer);
      await checkWidth();
      await choose(i === 2 ? "See results" : "Next question");
    }
    await quiz.getByText("2 of 3 correct").waitFor();
    await choose("Try again");
    await quiz.getByText("Question 1 of 3").waitFor();
    await link("My notes").tap();
    const note = page.getByLabel("My notes", { exact: true });
    const text = "DNS reminder\n" + "x".repeat(120);
    await note.fill(text);
    await page.getByText("Saved in this browser").waitFor();
    await page.reload({ waitUntil: "networkidle" });
    await page.getByText("Saved in this browser", { exact: true }).waitFor();
    assert.equal(await note.inputValue(), text);
    await page.goto("/concepts/authentication/", { waitUntil: "networkidle" });
    assert.equal(await note.inputValue(), "");
    await page.goto("/");
    await link(/Continue learning.*Authentication/).waitFor();
    await checkWidth();
    await link("My progress & bookmarks").tap();
    await link(/Continue learning.*Authentication/).waitFor();
    await checkWidth();
    await page.locator("#notes a").tap();
    await page.waitForURL("**/concepts/dns/#personal-note");
    await page.getByText("Saved in this browser").waitFor();
    assert.equal(await note.inputValue(), text);
    await note.fill("Edited");
    await page.reload({ waitUntil: "networkidle" });
    await page.getByText("Saved in this browser", { exact: true }).waitFor();
    assert.equal(await note.inputValue(), "Edited");
    await note.fill("");
    await link("All notes").tap();
    await page.locator("#notes").getByText(/Write a note/).waitFor();
    await link(/Continue learning.*DNS/).tap();
    await page.waitForURL("**/concepts/dns/");
    await page.waitForLoadState("networkidle");
    assert.equal(await note.inputValue(), "");
    assert.deepEqual(errors, []);
    await page.close();
    console.log("Learning flows passed at", width);
  }
} finally {
  await browser.close();
}
