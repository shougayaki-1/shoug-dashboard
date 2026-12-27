import assert from "node:assert/strict";
import { test } from "node:test";
import { chromium } from "playwright-core";
import { createServer } from "vite";

const endpoint = "/api/v1/public-github/snapshot";
const repository = "shougayaki-1/shoug-dashboard";
const now = Date.parse("2026-01-12T01:00:00.000Z");
const iso = (ms = now) => new Date(ms).toISOString();
const fact = (value) => ({
	status: "fresh",
	coverage: "complete",
	provenance: "github-public-api",
	observedAt: iso(),
	fetchedAt: iso(),
	lastSuccessfulAt: iso(),
	value,
});
const fixture = () => ({
	schemaVersion: 1,
	source: "github-public",
	repository,
	generatedAt: iso(),
	issues: fact({ open: 0 }),
	prs: fact({ open: 17, draft: 3 }),
	ci: {
		...fact({
			state: "failure",
			headSha: "a".repeat(40),
			runId: 1,
			runUpdatedAt: iso(now - 3600000),
			headVerified: false,
		}),
		observedAt: iso(now - 3600000),
	},
});

test("live entry uses strictly synthetic snapshot responses; no external or mutation requests", async (t) => {
	const server = await createServer({
		configFile: false,
		envFile: false,
		server: { host: "127.0.0.1", port: 0, strictPort: true },
	});
	await server.listen();
	const address = server.httpServer.address();
	assert.equal(typeof address, "object");
	const origin = `http://127.0.0.1:${address.port}`;
	let browser;
	try {
		browser = await chromium.launch({
			channel: process.env.BROWSER_CHANNEL || "chrome",
			args: ["--disable-gpu"],
		});
		const rejected = [];
		const withPage = async (viewport, callback) => {
			const context = await browser.newContext({ viewport });
			const page = await context.newPage();
			let mode = "fresh";
			let calls = 0;
			let releasePending = () => {};
			await page.clock.install({ time: new Date(now) });
			await context.route("**/*", async (route) => {
				const req = route.request();
				const url = new URL(req.url());
				if (url.origin !== origin || req.method() !== "GET") {
					rejected.push([url.origin, req.method()]);
					await route.abort();
					return;
				}
				if (url.pathname !== endpoint) {
					await route.continue();
					return;
				}
				assert.equal(url.search, "");
				assert.equal(req.headers().authorization, undefined);
				assert.equal(req.headers().cookie, undefined);
				calls++;
				if (mode === "hold") {
					await new Promise((resolve) => {
						releasePending = resolve;
					});
					await route.abort().catch(() => {});
					return;
				}
				if (mode === "failure") {
					await route.fulfill({ status: 503, body: "fixture unavailable" });
					return;
				}
				const snapshot = fixture();
				if (mode === "partial") {
					snapshot.issues = {
						...snapshot.issues,
						status: "stale",
						value: null,
					};
					snapshot.prs = {
						...snapshot.prs,
						status: "unavailable",
						coverage: "partial",
						value: null,
					};
					snapshot.ci = {
						...snapshot.ci,
						value: { ...snapshot.ci.value, state: "success" },
					};
				}
				if (mode === "invalid") snapshot.repository = "another/repo";
				await route.fulfill({ json: snapshot });
			});
			try {
				await callback(
					page,
					(value) => {
						mode = value;
					},
					() => calls,
				);
			} finally {
				releasePending();
				await context.close();
			}
		};
		const panel = (page, id) =>
			page.locator(`section.metric[aria-labelledby="${id}"]`);
		const value = (page, id) => panel(page, id).locator(".metric-value");
		const noOverflow = async (page) => {
			assert.equal(
				await page.evaluate(
					() => document.documentElement.scrollWidth <= innerWidth + 1,
				),
				true,
			);
		};

		await t.test(
			"desktop: public zero, exact PR and observed CI; critical metrics fit",
			async () => {
				await withPage({ width: 1280, height: 720 }, async (page, _, calls) => {
					await page.goto(`${origin}/live.html`);
					await panel(page, "issues").getByText("取得済み").waitFor();
					assert.equal((await value(page, "issues").innerText()).trim(), "0");
					assert.match(await value(page, "prs").innerText(), /17\s*Draft 3/);
					assert.match(await value(page, "ci").innerText(), /失敗/);
					assert.match(
						await value(page, "ci").innerText(),
						/現在のHEADは未照合/,
					);
					assert.equal(
						await page.getByText("未接続", { exact: true }).count(),
						18,
					);
					assert.equal(calls(), 1);
					await noOverflow(page);
					for (const id of ["issues", "prs", "ci"]) {
						const box = await panel(page, id).boundingBox();
						assert.ok(box && box.y + box.height <= 720);
					}
				});
			},
		);
		await t.test(
			"mobile: partial, stale and observed CI distinct, with keyboard and no overflow",
			async () => {
				await withPage({ width: 390, height: 844 }, async (page, setMode) => {
					setMode("partial");
					await page.goto(`${origin}/live.html`);
					await panel(page, "prs").getByText("一部のみ確認").waitFor();
					assert.match(await value(page, "issues").innerText(), /—/);
					assert.match(await panel(page, "issues").innerText(), /情報が古い/);
					assert.match(await value(page, "prs").innerText(), /—/);
					assert.match(await value(page, "ci").innerText(), /成功/);
					assert.equal(await page.locator("button, input, form").count(), 0);
					await page.keyboard.press("Tab");
					assert.equal(
						await page.evaluate(() => document.activeElement.textContent),
						"公開 GitHub 情報へ",
					);
					await page.keyboard.press("Enter");
					assert.equal(await page.evaluate(() => location.hash), "#dev");
					await noOverflow(page);
				});
			},
		);
		await t.test(
			"poll failure hides old value and next invalid response cannot revive it",
			async () => {
				await withPage(
					{ width: 1280, height: 720 },
					async (page, setMode, calls) => {
						await page.goto(`${origin}/live.html`);
						await panel(page, "issues").getByText("取得済み").waitFor();
						setMode("failure");
						await page.clock.fastForward(61_000);
						await page
							.getByText("取得できない・値を非表示", { exact: true })
							.waitFor();
						assert.equal((await value(page, "issues").innerText()).trim(), "—");
						assert.equal(calls(), 2);
						setMode("invalid");
						await Promise.all([
							page.waitForResponse(
								(res) => new URL(res.url()).pathname === endpoint,
							),
							page.clock.fastForward(61_000),
						]);
						await page.waitForFunction(() =>
							document
								.querySelector(".transport-status")
								.textContent.includes("非表示"),
						);
						assert.equal((await value(page, "issues").innerText()).trim(), "—");
						assert.equal(calls(), 3);
					},
				);
			},
		);
		await t.test(
			"client elapsed TTL hides previous values even while an online poll has no response",
			async () => {
				await withPage({ width: 1280, height: 720 }, async (page, setMode) => {
					await page.goto(`${origin}/live.html`);
					await panel(page, "issues").getByText("取得済み").waitFor();
					setMode("hold");
					await page.clock.fastForward(20 * 60_000 + 1_000);
					await panel(page, "issues").getByText("情報が古い").waitFor();
					assert.equal((await value(page, "issues").innerText()).trim(), "—");
					assert.match(await value(page, "prs").innerText(), /—/);
					assert.match(await value(page, "ci").innerText(), /—/);
				});
			},
		);
		await t.test(
			"offline event immediately hides all values before next regular poll",
			async () => {
				await withPage({ width: 1280, height: 720 }, async (page, _, calls) => {
					await page.goto(`${origin}/live.html`);
					await panel(page, "issues").getByText("取得済み").waitFor();
					await page.context().setOffline(true);
					await page.getByText("通信断・値を非表示", { exact: true }).waitFor();
					assert.equal((await value(page, "issues").innerText()).trim(), "—");
					assert.equal(calls(), 1);
				});
			},
		);
		assert.deepEqual(rejected, []);
	} finally {
		await browser?.close();
		await server.close();
	}
});
