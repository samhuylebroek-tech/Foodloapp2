/**
 * M11 — De kaartscanner opent de camera onder de strikte CSP en Permissions-Policy
 * (camera=(self)). Nepcamera van Chrome; CSP-schendingen laten de test falen (helpers.ts).
 */
import { expect, meldAan, resetDemo, test } from "./helpers";

test.use({
  permissions: ["camera"],
  launchOptions: {
    args: ["--use-fake-ui-for-media-stream", "--use-fake-device-for-media-stream"],
    ...(process.env["CHROME_PATH"] ? { executablePath: process.env["CHROME_PATH"] } : {}),
  },
});

test("klantenkaart scannen opent de camera zonder CSP- of Permissions-Policy-fout", async ({
  page,
  extern,
}) => {
  await resetDemo();
  await meldAan(page);
  await page.goto("/kaarten");
  await page.getByRole("button", { name: "Kaart", exact: true }).click();
  await expect(page.getByRole("dialog", { name: "Kaart toevoegen" })).toBeVisible();
  await page.getByRole("button", { name: "Scan je kaart" }).click();
  await expect
    .poll(() =>
      page.evaluate(() => {
        const v = document.querySelector("video");
        return Boolean(v && v.srcObject);
      }),
    )
    .toBe(true);
  void extern;
});
