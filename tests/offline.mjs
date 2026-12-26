import fs from "node:fs";
import { pathToFileURL } from "node:url";
import { chromium } from "playwright-core";

const asset = (ext) => {
	const files = fs.readdirSync("dist/assets").filter((f) => f.endsWith(ext));
	if (files.length !== 1) throw Error("Expected one bundle per extension");
	return fs.readFileSync("dist/assets/" + files[0], "utf8");
};
fs.mkdirSync("captures", { recursive: true });
const target = "captures/lab.html";
fs.writeFileSync(
	target,
	'<!doctype html><html lang="ja"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>UI Design Lab</title><style>' +
		asset(".css") +
		'</style><div id="root"></div><script type="module">' +
		asset(".js").replaceAll("</script", "<\\/script") +
		"</script></html>",
);
const b = await chromium.launch({
	channel: process.env.BROWSER_CHANNEL || "msedge",
	args: ["--disable-gpu"],
});
const p = await b.newPage({ viewport: { width: 1920, height: 1080 } });
const c = await p.context().newCDPSession(p);
await c.send("Performance.enable");
await p.context().setOffline(true);
const metrics = async () =>
	Object.fromEntries(
		(await c.send("Performance.getMetrics")).metrics.map((m) => [
			m.name,
			m.value,
		]),
	);
try {
	await p.goto(pathToFileURL(target).href);
	await p.getByLabel("スタイル").waitFor({ timeout: 5000 });
	for (const n of await p
		.getByLabel("スタイル")
		.locator("option")
		.allTextContents()) {
		await p.goto(pathToFileURL(target).href);
		await p.getByLabel("スタイル").selectOption(n, { timeout: 3000 });
		await p.getByLabel("シナリオ").selectOption("approval");
		await p.locator(".request").click({ timeout: 3000 });
		await p.keyboard.press("Escape");
		await p.getByLabel("シナリオ").selectOption("normal");
		await p.waitForTimeout(500);
		const a = await metrics();
		await p.waitForTimeout(3000);
		const z = await metrics();
		console.log(
			n,
			(z.TaskDuration - a.TaskDuration) * 1000,
			z.JSHeapUsedSize,
			z.LayoutCount - a.LayoutCount,
		);
	}
} finally {
	await b.close();
}
