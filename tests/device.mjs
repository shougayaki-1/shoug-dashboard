import assert from "node:assert/strict";
import { chromium } from "playwright-core";
import { preview } from "vite";
import { demoSnapshot } from "../src/feed.ts";

const server = await preview({ preview: { host: "127.0.0.1" } });
let browser;
try {
	browser = await chromium.launch({
		channel: process.env.BROWSER_CHANNEL || "msedge",
		args: ["--disable-gpu"],
	});
	const page = await browser.newPage({
		viewport: { width: 1280, height: 720 },
	});
	page.setDefaultTimeout(5000);
	const url = server.resolvedUrls.local[0];
	const button = (name) => page.getByRole("button", { name, exact: true });
	await page.goto(url);
	await button("端末設定").click();
	const style = page.getByLabel("初期デザイン");
	const choice = await style.locator("option").last().innerText();
	await style.selectOption(choice);
	await page.getByLabel("データ源").selectOption("loopback");
	await page.getByLabel("表示開始").fill("22:30");
	await button("この端末に保存").click();
	await page.getByRole("alert").waitFor();
	await page.getByLabel("表示開始").fill("06:30");
	await page.getByLabel("微小移動").uncheck();
	await page.screenshot({ path: "captures/device/settings.png" });
	await button("この端末に保存").click();
	await page.reload();
	assert.equal(await page.getByLabel("スタイル").inputValue(), choice);
	await button("端末設定").click();
	assert.equal(await page.getByLabel("表示開始").inputValue(), "06:30");
	await button("キャンセル").click();
	const at = new Date("2026-01-12T10:00:00+09:00");
	await page.clock.setFixedTime(at);
	let invalid = true;
	await page.route("**/__demo__/snapshot?*", async (route) => {
		const response = await route.fetch();
		assert.equal(response.status(), 200);
		const json = await response.json();
		const stamp = new Date(json.generatedAt);
		assert.deepEqual(json, demoSnapshot("normal", stamp, stamp));
		// Align synthetic server time with the browser clock independent of CI's hour.
		const body = demoSnapshot("normal", at, at);
		if (invalid) body.demo = false;
		await route.fulfill({ response, json: body });
	});
	await page.getByRole("link", { name: "常時表示" }).click();
	const state = async (link) =>
		page.locator('.kiosk[data-link="' + link + '"]').waitFor();
	await state("error");
	assert(!(await page.locator("body").innerText()).includes("応答あり"));
	await page.screenshot({ path: "captures/device/retry.png" });
	invalid = false;
	await state("online");
	assert((await page.locator(".ribbon").innerText()).includes("ローカル接続"));
	await page.context().setOffline(true);
	await state("offline");
	await page.context().setOffline(false);
	await state("online");
	assert((await page.locator("body").innerText()).includes("応答あり"));
	await page.screenshot({ path: "captures/device/online.png" });
} finally {
	await browser?.close();
	await server.close();
}
