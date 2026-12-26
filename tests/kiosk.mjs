import assert from "node:assert/strict";
import { chromium } from "playwright-core";
import { preview } from "vite";

const server = await preview({ preview: { host: "127.0.0.1" } });
let browser;
try {
	browser = await chromium.launch({
		channel: process.env.BROWSER_CHANNEL || "msedge",
		args: ["--disable-gpu"],
	});
	const base = server.resolvedUrls.local[0];
	const lab = await browser.newPage();
	await lab.goto(base);
	const select = lab.getByLabel("スタイル");
	await select.waitFor({ timeout: 5000 });
	const names = await select.locator("option").allTextContents();
	assert(names.length);
	for (const style of names) {
		await select.selectOption(style);
		await lab.getByLabel("シナリオ").selectOption("approval");
		const url = await lab
			.getByRole("link", { name: "常時表示" })
			.evaluate((e) => e.href);
		assert.equal(new URL(url).searchParams.get("style"), style);
		const page = await browser.newPage({
			viewport: { width: 1920, height: 1080 },
			timezoneId: "UTC",
			reducedMotion: "no-preference",
		});
		page.setDefaultTimeout(5000);
		const errors = [];
		page.on("pageerror", (e) => errors.push(e.message));
		const start = Date.parse("2026-12-31T21:54:00+09:00");
		await page.clock.install({ time: start });
		await page.clock.pauseAt(start + 60000);
		await page.goto(url);
		const screen = page.locator(".screen");
		const phase = async (p) =>
			page.locator(`.kiosk[data-phase="${p}"]`).waitFor({ state: "attached" });
		const link = async (p) =>
			page.locator(`.kiosk[data-link="${p}"]`).waitFor({ state: "attached" });
		async function capture(label, expected) {
			const body = await page.locator("body").innerText();
			assert(body.includes(expected), style + " " + label + " " + body);
			assert.equal(
				await page.locator("a,button,input,select,dialog,nav,.toolbar").count(),
				0,
			);
			const overflow = await page.evaluate(() =>
				[
					...document.querySelectorAll(
						"html,body,.kiosk,.screen,.stage,section,article,.row,.ribbon",
					),
				]
					.filter(
						(e) =>
							e.scrollHeight > e.clientHeight + 1 ||
							e.scrollWidth > e.clientWidth + 1,
					)
					.map((e) => [
						e.tagName,
						e.className,
						e.scrollWidth - e.clientWidth,
						e.scrollHeight - e.clientHeight,
					]),
			);
			assert.deepEqual(
				overflow,
				[],
				style + " " + label + " " + JSON.stringify(overflow),
			);
			await page.screenshot({ path: `captures/kiosk/${style}-${label}.png` });
		}
		await phase("day");
		await capture("day", "承認待ち 1件");
		assert((await screen.innerText()).includes("21:55"));
		const offset = () => screen.evaluate((e) => getComputedStyle(e).translate);
		const first = await offset();
		await page.clock.fastForward(300000);
		await phase("dim");
		assert.notEqual(first, await offset());
		await capture("dim", "減光中");
		assert.equal(
			await screen.evaluate((e) => getComputedStyle(e).opacity),
			"0.68",
		);
		await page.emulateMedia({ reducedMotion: "reduce" });
		await page.waitForFunction(
			() =>
				getComputedStyle(document.querySelector(".screen")).translate === "0px",
		);
		await page.setViewportSize({ width: 1024, height: 576 });
		await capture("small", "22:00");
		await page.context().setOffline(true);
		await link("offline");
		await capture("offline", "オフライン");
		assert.doesNotMatch(
			await screen.innerText(),
			/応答あり|承認待ち 1件|CI 成功/,
		);
		await page.context().setOffline(false);
		await link("recovering");
		await page.evaluate(() => window.dispatchEvent(new Event("pageshow")));
		await page.clock.fastForward(1100);
		await link("online");
		await capture("recovered", "承認待ち 1件");
		await page.context().setOffline(true);
		await link("offline");
		await page.context().setOffline(false);
		await link("recovering");
		await page.context().setOffline(true);
		await link("offline");
		await page.context().setOffline(false);
		await link("recovering");
		await page.clock.fastForward(1500);
		await link("recovering");
		await page.clock.fastForward(600);
		await link("online");
		await page.clock.fastForward(3600000 - 3200);
		await phase("blank");
		assert.equal(await page.locator(".stage").count(), 0);
		assert.equal(await page.locator("body").innerText(), "");
		await capture("blank", "");
		assert.equal(
			await page
				.locator(".kiosk")
				.evaluate((e) => getComputedStyle(e).backgroundColor),
			"rgb(0, 0, 0)",
		);
		await page.context().setOffline(true);
		await link("offline");
		await page.clock.fastForward(8 * 3600000);
		await phase("day");
		await capture("resume", "07:00");
		assert((await screen.innerText()).includes("12月31日 木 22:00"));
		await page.context().setOffline(false);
		await link("recovering");
		await page.clock.fastForward(1100);
		await link("online");
		await page.clock.fastForward(14 * 3600000);
		await capture("expiry", "承認待ち 0件");
		for (const [scenario, value] of Object.entries({
			incident: "サイト応答なし",
			stale: "更新停止",
			unavailable: "取得不可",
			overflow: "ほか101件",
		})) {
			const request = new URL(url);
			request.searchParams.set("scenario", scenario);
			await page.goto(request.href);
			await phase("day");
			await capture(scenario, value);
			if (scenario === "unavailable" || scenario === "stale")
				assert(!(await screen.innerText()).includes("応答あり"));
		}
		assert.deepEqual(errors, []);
		console.log(style, "kiosk checks passed");
		await page.close();
	}
} finally {
	await browser?.close();
	await server.close();
}
