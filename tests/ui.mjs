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
		const select = page.getByRole("combobox");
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
			const content = await page.locator("main").innerText();
			assert(
				content.includes("デモデータ") && content.includes(expected),
				mode,
			);
			if (["stale", "unavailable"].includes(mode))
				assert(!content.includes("応答あり"));
			assert.equal(await page.locator(".row").count(), 21);
			assert(
				await page.evaluate(() =>
					[...document.querySelectorAll("html,section,.row")].every(
						(e) =>
							e.scrollWidth <= e.clientWidth + 1 &&
							e.scrollHeight <= e.clientHeight + 1,
					),
				),
				mode,
			);
			await page.screenshot({ path: `captures/${width}-${mode}.png` });
		}
		console.log(
			await page.evaluate(() => [
				innerWidth,
				innerHeight,
				performance.getEntriesByType("navigation")[0].loadEventEnd,
			]),
		);
		await page.close();
	}
} finally {
	await browser.close();
	await server.close();
}
