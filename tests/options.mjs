import assert from "node:assert/strict";
import { chromium } from "playwright-core";
import { preview } from "vite";
import { integratedStyles } from "./style-coverage.mjs";

const server = await preview({ preview: { host: "127.0.0.1" } });
let browser;
try {
	browser = await chromium.launch({
		channel: process.env.BROWSER_CHANNEL || "msedge",
		args: ["--disable-gpu"],
	});
	const p = await browser.newPage({ viewport: { width: 1024, height: 576 } });
	p.setDefaultTimeout(4500);
	const url = server.resolvedUrls.local[0];
	const read = (step) =>
		p.request.get(
			new URL("/__demo__/snapshot?scenario=rendering&step=" + step, url).href,
		);
	assert.equal(
		(await (await read(6)).json()).media.render.value,
		"85%　残り 6分",
	);
	assert.equal((await read(13)).status(), 400);
	const button = (name) => p.getByRole("button", { name });
	const options = async () => {
		await button("端末設定").click();
		await button("距離と表示項目").click();
	};
	const apply = () => button("この画面だけに適用").click();
	await p.goto(url);
	const style = p.getByLabel("スタイル");
	const scenario = p.getByLabel("シナリオ");
	const names = await integratedStyles(style);
	for (const name of names) {
		await p.goto(url);
		await style.selectOption(name);
		await scenario.selectOption("approval");
		const size = () =>
			p
				.locator(".request")
				.evaluate((e) => parseFloat(getComputedStyle(e).fontSize));
		const near = await size();
		await options();
		await button(/離れて/).click();
		await apply();
		const far = await size();
		assert(far > near, name);
		async function shot(id, text) {
			const body = await p.locator(".stage").innerText();
			assert(body.includes(text), name + " " + id + " " + body);
			await p.screenshot({ path: `captures/options/${name}-${id}.png` });
			const overflow = await p.evaluate(() =>
				[...document.querySelectorAll("html,section,article,.row,.stage")]
					.filter(
						(e) =>
							e.scrollWidth > e.clientWidth + 1 ||
							e.scrollHeight > e.clientHeight + 1,
					)
					.map((e) => e.className),
			);
			assert.deepEqual(overflow, [], name + " " + id + " " + overflow);
		}
		await shot("far", "高リスク");
		await options();
		await button(/最小限/).click();
		await p.getByLabel("ストレージ").check();
		await apply();
		assert(!(await p.locator(".stage").innerText()).includes("GitHub"));
		await shot("custom", "2.4 TB");
		await options();
		await button(/要点/).click();
		await p.screenshot({ path: "captures/options/settings.png" });
		await apply();
		await scenario.selectOption("incident");
		await shot("focus", "サイト応答なし");
		await options();
		await button(/最小限/).click();
		await apply();
		await shot("alert", "CI 失敗");
		await scenario.selectOption("normal");
		assert(!(await p.locator(".stage").innerText()).includes("CI 成功"));
		console.log(name, "approval px", near, far);
	}
	await scenario.selectOption("rendering");
	const href = await p
		.getByRole("link", { name: "常時表示" })
		.evaluate((a) => a.href);
	await p.clock.install({ time: new Date("2026-01-12T00:59:00Z") });
	await p.clock.pauseAt(new Date("2026-01-12T01:00:00Z"));
	await p.goto(href);
	await p.getByText(/68%/).first().waitFor();
	await p.context().setOffline(true);
	await p.locator('[data-link="offline"]').waitFor();
	await p.clock.fastForward(6 * 60000);
	await p.context().setOffline(false);
	await p.locator('[data-link="recovering"]').waitFor();
	await p.clock.fastForward(1100);
	await p.getByText(/85%/).first().waitFor();
	await p.clock.fastForward(6 * 60000);
	await p
		.getByText(/出力完了/)
		.first()
		.waitFor();
	assert((await p.locator(".stage").innerText()).includes("品質確認"));
	await p.screenshot({ path: "captures/options/completed.png" });
} finally {
	await browser?.close();
	await server.close();
}
