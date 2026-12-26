import assert from "node:assert/strict";
import { chromium } from "playwright-core";
import { preview } from "vite";

const browser = await chromium.launch({
	channel: process.env.BROWSER_CHANNEL || "msedge",
	args: ["--disable-gpu"],
});
const server = await preview({ preview: { host: "127.0.0.1" } });
try {
	for (const [width, height] of [
		[1920, 1080],
		[1280, 720],
	]) {
		const page = await browser.newPage({
			viewport: { width, height },
			reducedMotion: "reduce",
		});
		await page.route("**/*", (route) =>
			new URL(route.request().url()).hostname === "127.0.0.1"
				? route.continue()
				: route.abort(),
		);
		await page.goto(server.resolvedUrls.local[0]);
		const select = page.getByLabel("シナリオ");
		const style = page.getByLabel("スタイル");
		await style.waitFor({ timeout: 5000 });
		for (const name of await style.locator("option").allTextContents()) {
			await style.selectOption(name);
			await select.waitFor({ timeout: 5000 });
			for (const [mode, expected] of Object.entries({
				normal: "応答あり",
				busy: "テスト実行中",
				approval: "1件 高リスク",
				incident: "サイト応答なし",
				rendering: "68%",
				night: "22:00",
				stale: "更新停止",
				unavailable: "取得不可",
				overflow: "ほか101件",
				expired: "期限切れ",
				superseded: "変更済み",
				recorded: "実行失敗",
			})) {
				await select.selectOption(mode);
				await page.waitForFunction(
					(m) =>
						document.querySelector("select[aria-label=シナリオ]").value === m,
					mode,
				);
				const content = await page.locator(".stage").innerText();
				assert(
					(await page.locator(".toolbar b").innerText()) === "デモデータ" &&
						content.includes(expected),
					mode,
				);
				if (["stale", "unavailable"].includes(mode))
					assert(!content.includes("応答あり"));
				if (name !== "基盤")
					assert.equal(
						await page
							.locator(".stage > [data-night]")
							.getAttribute("data-night"),
						String(mode === "night"),
					);
				if (name === "基盤")
					assert.equal(await page.locator(".row").count(), 21);
				assert(
					await page.evaluate(() =>
						[...document.querySelectorAll("html,section,article,.row")].every(
							(e) =>
								e.scrollWidth <= e.clientWidth + 1 &&
								e.scrollHeight <= e.clientHeight + 1,
						),
					),
					mode,
				);
				await page.screenshot({
					path: `captures/${name}-${width}-${mode}.png`,
				});
			}
			for (const mode of ["expired", "superseded", "recorded"]) {
				await select.selectOption(mode);
				await page.locator(".request").click();
				assert.equal(await page.locator("dialog[open] button").count(), 1);
				await page.keyboard.press("Escape");
			}
			const button = (name) => page.getByRole("button", { name, exact: true });
			for (const choice of ["承認", "却下", "修正依頼", "保留"]) {
				await select.selectOption("approval");
				const trigger = page.locator(".request");
				await trigger.focus();
				await page.keyboard.press("Enter");
				assert(await button(choice).isDisabled());
				if (choice === "承認")
					await page.screenshot({
						path: `captures/${name}-${width}-detail.png`,
					});
				if (choice === "承認") {
					await page.keyboard.press("Enter");
					await page.waitForFunction(
						() => document.activeElement?.textContent === "承認",
						null,
						{ timeout: 3000 },
					);
					await page.keyboard.press("Enter");
				} else {
					await button("再認証する（模擬）").click();
					await button(choice).click();
				}
				assert(
					(await page.getByRole("status").innerText()).includes(
						choice + "・未実行",
					),
				);
				await page.keyboard.press("Escape");
				assert(await trigger.evaluate((e) => e === document.activeElement));
				assert((await trigger.innerText()).includes("0件"));
				await trigger.click();
				assert.equal(await button(choice).count(), 0);
				await button("閉じる").click();
				await button("模擬決定をリセット").click();
			}
			console.log(
				name,
				await page.evaluate(() => [
					innerWidth,
					innerHeight,
					performance.getEntriesByType("navigation")[0].loadEventEnd,
				]),
			);
		}
		await page.close();
	}
} finally {
	await browser.close();
	await server.close();
}
