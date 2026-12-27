import assert from "node:assert/strict";
import { chromium } from "playwright-core";
import { preview } from "vite";
import { demoSnapshot } from "../src/feed.ts";
import { fixture } from "../src/fixtures.ts";
import { defaults } from "../src/schedule.ts";
import { integratedStyles } from "./style-coverage.mjs";

const synthetic = fixture("approval");
const request = synthetic.dev.approvals.value?.[0];
assert(request);
const elapsed =
	Date.parse(request.expiresAt) - Date.parse(synthetic.generatedAt);
assert.equal(elapsed, 23 * 60 * 60 * 1000);
const wall = Date.parse("2026-01-12T01:00:00Z");
const server = await preview({ preview: { host: "127.0.0.1" } });
const base = new URL(server.resolvedUrls.local[0]);
let browser;

try {
	browser = await chromium.launch({
		channel: process.env.BROWSER_CHANNEL || "msedge",
		args: ["--disable-gpu"],
	});
	const choose = (page, name) =>
		page.getByRole("button", { name, exact: true });
	const dialog = (page) => page.locator("dialog[open]");
	const status = (page) => dialog(page).getByRole("status");
	const getStyle = (page) => page.getByLabel("スタイル");
	const getScenario = (page) => page.getByLabel("シナリオ");

	async function isolatedPage(run, feed) {
		const page = await browser.newPage({
			viewport: { width: 1280, height: 720 },
			reducedMotion: "reduce",
		});
		const unexpected = [];
		const errors = [];
		page.setDefaultTimeout(5000);
		page.on("pageerror", (error) => errors.push(error.message));
		await page.route("**/*", async (route) => {
			const req = route.request();
			const url = new URL(req.url());
			if (url.origin !== base.origin || req.method() !== "GET") {
				unexpected.push({ origin: url.origin, method: req.method() });
				return route.abort();
			}
			if (url.pathname === "/__demo__/snapshot") {
				assert(feed, "Lab must not request any provider or feed");
				assert.equal(url.search, "?scenario=approval");
				return feed(route);
			}
			return route.continue();
		});
		try {
			// Playwright's browser clock only; never alter the host clock.
			await page.clock.install({ time: wall - 1000 });
			await page.clock.pauseAt(wall);
			await run(page);
			assert.deepEqual(unexpected, [], "No external or write requests");
			assert.deepEqual(errors, [], "No browser page errors");
		} finally {
			await page.close();
		}
	}

	let styles;
	await isolatedPage(async (page) => {
		await page.goto(base.href);
		styles = (await integratedStyles(getStyle(page))).filter(
			(name) => name !== "基盤",
		);
		assert.deepEqual([...styles].sort(), ["apple", "google", "microsoft"]);
	});

	async function openVerified(page, style) {
		await page.goto(base.href);
		assert((await integratedStyles(getStyle(page))).includes(style));
		await getStyle(page).selectOption(style);
		assert.equal(await page.evaluate(() => Date.now()), wall);
		await getScenario(page).selectOption("approval");
		const trigger = page.locator(".request");
		assert.match(await trigger.innerText(), /承認待ち 1件/);
		// Explicit synthetic events work with the paused browser clock.
		await trigger.dispatchEvent("click");
		await dialog(page).waitFor();
		const approve = choose(page, "承認");
		assert(await approve.isDisabled());
		await choose(page, "再認証する（模擬）").dispatchEvent("click");
		await choose(page, "再認証済み（模擬）").waitFor();
		assert(await approve.isEnabled());
	}

	async function expired(page) {
		await page.getByRole("status").filter({ hasText: "期限切れ" }).waitFor();
		assert.match(await status(page).innerText(), /期限切れ/);
		assert.doesNotMatch(await status(page).innerText(), /・未実行/);
		assert.equal(await dialog(page).locator(".choices button").count(), 0);
		assert.match(await page.locator(".request").innerText(), /0件 期限切れ/);
	}

	for (const style of styles) {
		// 1. A dialog already open and reauthenticated becomes read-only at
		// the exact fixture expiry, not merely when the dialog is reopened.
		await isolatedPage(async (page) => {
			await openVerified(page, style);
			await page.clock.fastForward(elapsed - 1);
			assert.equal(await page.evaluate(() => Date.now()), wall + elapsed - 1);
			assert(await choose(page, "承認").isEnabled());
			await page.clock.fastForward(1);
			assert.equal(await page.evaluate(() => Date.now()), wall + elapsed);
			await expired(page);
			await choose(page, "閉じる").dispatchEvent("click");
			await getStyle(page).selectOption(styles.find((name) => name !== style));
			await getStyle(page).selectOption(style);
			assert.match(await page.locator(".request").innerText(), /期限切れ/);
		});

		// 2. Change Date without running the scheduled timeout. The click
		// handler itself must reject an action at exact expiry.
		await isolatedPage(async (page) => {
			await openVerified(page, style);
			const approve = choose(page, "承認");
			await page.clock.setFixedTime(wall + elapsed);
			assert.equal(await page.evaluate(() => Date.now()), wall + elapsed);
			assert(await approve.isEnabled(), "Pre-expiry render still visible");
			await approve.dispatchEvent("click");
			await expired(page);
		});

		// 3. Dispatch two different choices in the same JavaScript task,
		// proving the second target is still mounted after the first click.
		await isolatedPage(async (page) => {
			await openVerified(page, style);
			const pair = await dialog(page).evaluate((element) => {
				const buttons = [...element.querySelectorAll(".choices button")];
				const a = buttons.find((button) => button.textContent === "承認");
				const b = buttons.find((button) => button.textContent === "却下");
				if (!a || !b || a.disabled || b.disabled) return null;
				a.click();
				const sameRender = b.isConnected && !b.disabled;
				if (sameRender) b.click();
				return { sameRender, secondDispatched: sameRender };
			});
			assert.deepEqual(pair, { sameRender: true, secondDispatched: true });
			await status(page).waitFor();
			const saved = await status(page).innerText();
			assert.match(saved, /承認・未実行/);
			assert.doesNotMatch(saved, /却下/);
			assert.equal(await dialog(page).locator(".choices button").count(), 0);
		});

		// 4. A previously accepted synthetic pending count is withheld
		// after a same-origin response whose approval fact is stale.
		let stale = false;
		let reads = 0;
		let generated = wall;
		await isolatedPage(
			async (page) => {
				await page.addInitScript(
					({ origin, prefs }) => {
						if (location.origin === origin) {
							localStorage.setItem("shoug.device.v1", JSON.stringify(prefs));
						}
					},
					{
						origin: base.origin,
						prefs: {
							style,
							distance: "near",
							hidden: [],
							source: "loopback",
							schedule: defaults,
						},
					},
				);
				const url = new URL(base);
				url.search = new URLSearchParams({
					kiosk: "1",
					style,
					scenario: "approval",
				}).toString();
				await page.goto(url.href);
				const online = page.locator('.kiosk[data-link="online"]');
				await online.waitFor();
				assert.match(await page.locator(".stage").innerText(), /承認待ち 1件/);
				const priorReads = reads;
				stale = true;
				generated += 60000;
				await page.clock.fastForward(60000);
				await page.locator('.kiosk[data-link="error"]').waitFor();
				assert(reads > priorReads, "Stale response actually reached browser");
				const text = await page.locator(".stage").innerText();
				assert.match(text, /承認状況 不明/);
				assert.doesNotMatch(text, /承認待ち 1件|承認待ち 0件/);
				assert.equal(
					await page.locator("button,input,select,dialog").count(),
					0,
				);
			},
			async (route) => {
				reads++;
				const at = new Date(generated);
				const body = demoSnapshot("approval", at, at);
				if (stale) {
					assert.equal(body.dev.approvals.value?.length, 1);
					body.dev.approvals.status = "stale";
				}
				await route.fulfill({ status: 200, json: body });
			},
		);
		console.log(
			style,
			"approval freshness: exact expiry, click guard, rapid first wins, stale count",
		);
	}
} finally {
	await browser?.close();
	await server.close();
}
