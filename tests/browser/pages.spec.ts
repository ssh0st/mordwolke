import { test, expect } from "@playwright/test";
const pages = [
  ["/", "Обзор инфраструктуры"],
  ["/servers", "Серверы"],
  ["/servers/srv-001", "srv-001"],
  ["/datacenters", "Дата-центры"],
  ["/incidents", "Инциденты"],
  ["/analytics", "Историческая аналитика"],
  ["/infrastructure", "Состояние сервисов"],
];
for (const [url, title] of pages)
  test(title, async ({ page }) => {
    await page.goto(url);
    await expect(page).toHaveTitle(title + " · MordWolke");
    await expect(page.getByRole("link", { name: "MordWolke" })).toBeVisible();
    await expect(
      page.getByRole("heading", { name: title, exact: true }),
    ).toBeVisible();
    await expect(page.getByRole("alert")).toHaveCount(0);
    await expect(page.locator("section.panel").first()).toBeVisible();
    if (url === "/servers") {
      await expect(page.getByText("В эфире", { exact: true })).toBeVisible();
      await page.getByPlaceholder("Имя сервера").fill("srv-001");
      await page.getByRole("button", { name: "Применить" }).click();
      await expect(page).toHaveURL(/search=srv-001/);
      await expect(page.locator("tbody tr")).toHaveCount(1);
    }
    if (url === "/analytics") {
      const button = page.getByRole("button", { name: "Скачать CSV" });
      await expect(button).toBeEnabled();
      const download = page.waitForEvent("download");
      await button.click();
      expect((await download).suggestedFilename()).toBe("cloud-analytics.csv");
    }
    if (url === "/") {
      await expect(page.getByText("В эфире", { exact: true })).toBeVisible();
      await page.getByRole("button", { name: "Переключить тему" }).click();
      await expect(page.locator("html")).toHaveAttribute("data-theme", "light");
      await page.reload();
      await expect(page.locator("html")).toHaveAttribute("data-theme", "light");
    }
  });
