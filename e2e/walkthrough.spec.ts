import { expect, test } from "@playwright/test";

test("the walkthrough is opt-in and independent of the explore clock", async ({ page }) => {
  const audio: string[] = [];
  page.on("request", (request) => {
    if (request.url().includes("/walkthrough/franklin.mp3")) audio.push(request.url());
  });
  await page.goto("/");
  const watch = page.getByTestId("intro-walkthrough");
  await expect(watch).toBeVisible();
  expect(audio).toHaveLength(0);
  await watch.click();
  await expect(page.getByTestId("walkthrough")).toBeVisible();
  await expect.poll(() => audio.length).toBeGreaterThan(0);
  const position = page.getByTestId("walk-seek");
  await expect.poll(async () => Number(await position.inputValue()), { timeout: 15000 }).toBeGreaterThan(.15);
  await page.getByTestId("walk-play").click();
  await expect(page.getByTestId("walk-play")).toHaveText("Resume");
  await page.getByTestId("walk-chapter-3").click();
  await expect(page.getByTestId("walk-title")).toHaveText("Carnton and the wounded");
  await page.getByTestId("walk-cc").click();
  await expect(page.getByTestId("walk-caption")).toHaveCount(0);
  await page.getByTestId("walk-mute").click();
  await expect(page.getByTestId("walk-caption")).toBeVisible();
  await page.getByTestId("walk-transcript").click();
  await expect(page.getByTestId("walk-notes").locator("article")).toHaveCount(5);
  await page.getByTestId("walk-jump-1").click();
  await expect(page.getByTestId("walk-title")).toHaveText("The river and the house");
  await page.getByTestId("walk-exit").click();
  await expect(page.getByTestId("mode-explore")).toHaveClass(/active/);

  const clock = page.getByTestId("dock-clock-time");
  const before = await clock.textContent();
  await page.getByTestId("mode-walkthrough").click();
  await page.getByTestId("walk-chapter-4").click();
  await page.keyboard.press("Escape");
  await expect(page.getByTestId("walkthrough")).toHaveCount(0);
  await expect(clock).toHaveText(before!);
  await expect(page.getByTestId("mode-walkthrough")).toBeFocused();
});

test("portrait reduced-motion walkthrough uses the matching still without WebGL", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.addInitScript(() => {
    const get = HTMLCanvasElement.prototype.getContext;
    HTMLCanvasElement.prototype.getContext = function (this: HTMLCanvasElement, type: string, ...args: unknown[]) {
      if (type.startsWith("webgl")) return null;
      return Reflect.apply(get, this, [type, ...args]);
    } as typeof get;
  });
  await page.goto("/");
  await page.getByTestId("intro-walkthrough").click();
  await page.getByTestId("walk-play").click();
  await page.getByTestId("walk-chapter-2").click();
  await expect(page.locator(".walk-still")).toHaveAttribute("data-still", "farm");
  await expect(page.getByTestId("walk-exit")).toBeInViewport();
  await page.getByTestId("walk-chapter-3").click();
  await expect(page.getByTestId("walk-location")).toContainText("Carnton is off screen");
  await page.getByTestId("walk-exit").click();
  await expect(page.getByTestId("battlefield-canvas")).toBeVisible();
});
