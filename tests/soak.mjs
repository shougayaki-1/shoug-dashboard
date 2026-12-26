import assert from "node:assert/strict";
import { setTimeout as sleep } from "node:timers/promises";
import { chromium } from "playwright-core";
import { preview } from "vite";

// Wall time is opt-in, in seconds per style. Never change the OS clock.
const seconds = Number(process.env.SOAK_SECONDS ?? 0);
assert(
	Number.isInteger(seconds) && seconds >= 0 && seconds <= 86400,
	"SOAK_SECONDS must be an integer from 0 to 86400",
);
const start = Date.parse("2026-01-12T00:00:00+09:00");
const days = 7;

async function sample(page, session, style, label) {
	if (label.startsWith("synthetic-"))
		await session.send("HeapProfiler.collectGarbage");
	const { metrics } = await session.send("Performance.getMetrics");
	const { JSHeapUsedSize, TaskDuration, LayoutCount } = Object.fromEntries(
		metrics.map(({ name, value }) => [name, value]),
	);
	const { jsEventListeners, nodes } = await session.send(
		"Memory.getDOMCounters",
	);
	const active = await page.evaluate(() => ({
		elements: document.querySelectorAll("*").length,
		phase: document.querySelector(".kiosk")?.dataset.phase,
		width: innerWidth,
		height: innerHeight,
	}));
	// CDP counters include detached objects awaiting collection.
	console.log(
		JSON.stringify({
			style,
			label,
			...active,
			nodes,
			jsEventListeners,
			heapBytes: JSHeapUsedSize,
			taskSeconds: TaskDuration,
			layouts: LayoutCount,
		}),
	);
}

async function run(browser, base, style, realtime) {
	const page = await browser.newPage({
		viewport: { width: 1280, height: 720 },
		timezoneId: "UTC",
	});
	const errors = [];
	page.on("pageerror", (error) => errors.push(error.message));
	const session = await page.context().newCDPSession(page);
	await session.send("Performance.enable");
	const url = new URL(base);
	url.search = new URLSearchParams({
		kiosk: "1",
		style,
		scenario: "normal",
	}).toString();
	if (!realtime) await page.clock.setFixedTime(start);
	await page.goto(url.href);
	await page.locator(".kiosk").waitFor({ state: "attached", timeout: 5000 });
	await page.context().setOffline(true);
	await page.locator('.kiosk[data-link="offline"]').waitFor({
		state: "attached",
		timeout: 5000,
	});
	let dayElements;
	const check = async (expected) => {
		// Sample atomically even if a real-time schedule boundary is imminent.
		const { phase, link, stages, controls, elements } = await page.evaluate(
			() => {
				const kiosk = document.querySelector(".kiosk");
				return {
					elements: document.querySelectorAll("*").length,
					phase: kiosk?.dataset.phase,
					link: kiosk?.dataset.link,
					stages: document.querySelectorAll(".kiosk .stage").length,
					controls: document.querySelectorAll(".toolbar,dialog[open]").length,
				};
			},
		);
		assert.equal(link, "offline");
		if (expected) assert.equal(phase, expected, style);
		assert(["blank", "day", "dim"].includes(phase));
		assert.equal(stages, phase === "blank" ? 0 : 1);
		assert.equal(controls, 0);
		if (expected === "day") {
			dayElements ??= elements;
			assert.equal(elements, dayElements, "DOM count changed after resume");
		}
		assert.deepEqual(errors, []);
	};
	if (realtime) {
		const began = performance.now();
		for (let elapsed = 0; elapsed < seconds * 1000; ) {
			await check();
			await sample(page, session, style, `wall-${Math.round(elapsed)}ms`);
			await sleep(Math.min(60000, seconds * 1000 - elapsed));
			elapsed = performance.now() - began;
		}
		await check();
		await sample(
			page,
			session,
			style,
			`wall-${Math.round(performance.now() - began)}ms`,
		);
	} else {
		// Each jump imitates a resumed tab, not continuous real-time execution.
		for (let day = 0; day <= days; day++) {
			for (const [hour, phase] of [
				[7, "day"],
				[22, "dim"],
				[23, "blank"],
			]) {
				await page.clock.setFixedTime(start + (24 * day + hour) * 3600000);
				await page.evaluate(() => window.dispatchEvent(new Event("pageshow")));
				await page
					.locator(`.kiosk[data-phase="${phase}"][data-link="offline"]`)
					.waitFor({ state: "attached", timeout: 3000 });
				await check(phase);
				if (hour === 7) {
					await sample(page, session, style, `synthetic-day-${day}`);
					if (day === days) break;
				}
			}
		}
	}
	await page.close();
}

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
	const styles = await select.evaluate((e) =>
		Array.from(e.options, (o) => o.value),
	);
	assert(styles.length > 0);
	await lab.close();
	for (const style of styles) {
		await run(browser, base, style, false);
		if (seconds) await run(browser, base, style, true);
	}
} finally {
	await browser?.close();
	await server.close();
}
