import assert from "node:assert/strict";
import { request } from "node:http";
import { resolve } from "node:path";
import { chromium } from "playwright-core";
import {
	publicGitHubSnapshotPath,
	startPublicGitHubServer,
} from "../server/public-github-server.ts";
import { publicGitHubRepository } from "../src/public-github-contract.ts";

const fixture = () => {
	const now = new Date().toISOString();
	const received = {
		status: "fresh",
		coverage: "complete",
		provenance: "github-public-api",
		observedAt: now,
		fetchedAt: now,
		lastSuccessfulAt: now,
	};
	return {
		schemaVersion: 1,
		source: "github-public",
		repository: publicGitHubRepository,
		generatedAt: now,
		issues: { ...received, value: { open: 123 } },
		prs: { ...received, value: { open: 7, draft: 2 } },
		ci: {
			...received,
			value: {
				state: "success",
				headSha: "a".repeat(40),
				runId: 123,
				runUpdatedAt: now,
				headVerified: false,
			},
		},
	};
};
let next = fixture;
let reads = 0;
const server = await startPublicGitHubServer({
	collector: {
		getSnapshot: async () => {
			reads += 1;
			return next();
		},
	},
	port: 0,
	staticRoot: resolve("dist-live"),
});
let browser;
try {
	const raw = (path, method = "GET", headers = {}) =>
		new Promise((ok, fail) => {
			const r = request(
				server.origin,
				{ path, method, headers, timeout: 5_000 },
				(res) => {
					const chunks = [];
					res.on("data", (x) => chunks.push(x));
					res.on("error", fail);
					res.on("end", () =>
						ok({
							status: res.statusCode,
							headers: res.headers,
							body: Buffer.concat(chunks).toString("utf8"),
						}),
					);
				},
			);
			r.on("error", fail);
			r.on("timeout", () => r.destroy(new Error("Loopback timeout")));
			r.end();
		});
	assert.match(server.origin, /^http:\/\/127\.0\.0\.1:\d+$/);
	const ok = await raw(publicGitHubSnapshotPath);
	assert.equal(ok.status, 200);
	assert.match(ok.headers["content-type"], /^application\/json/);
	assert.equal(ok.headers["cache-control"], "no-store");
	assert.equal(ok.headers["access-control-allow-origin"], undefined);
	assert.equal(ok.headers["set-cookie"], undefined);
	assert.equal(JSON.parse(ok.body).repository, publicGitHubRepository);
	assert.equal(JSON.parse(ok.body).issues.value.open, 123);
	assert.equal(reads, 1);
	for (const method of ["HEAD", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"]) {
		const res = await raw(publicGitHubSnapshotPath, method);
		assert.equal(res.status, 405, method);
		assert.equal(res.headers.allow, "GET");
	}
	for (const headers of [
		{ Host: "synthetic.invalid" },
		{ Origin: "http://synthetic.invalid" },
		{ Origin: "null" },
		{ "Sec-Fetch-Site": "cross-site" },
		{ "Sec-Fetch-Site": "same-site" },
		{ Authorization: "Bearer synthetic" },
		{ Cookie: "synthetic=1" },
	]) {
		const res = await raw(publicGitHubSnapshotPath, "GET", headers);
		assert.equal(res.status, 403, JSON.stringify(headers));
		assert.equal(res.headers["access-control-allow-origin"], undefined);
		assert.equal(res.body, "");
	}
	for (const path of [
		`${publicGitHubSnapshotPath}?repo=another`,
		`${publicGitHubSnapshotPath}/`,
		"/api/v1/public-github/%73napshot",
		"/api/v1/private/snapshot",
		"/assets/../live.html",
		"/assets/unknown.js",
		"/internal/config",
		"http://synthetic.invalid/",
	]) {
		assert.equal((await raw(path)).status, 404, path);
	}
	assert.equal(reads, 1, "rejected routes do not touch collector");
	const doc = await raw("/live.html");
	assert.equal(doc.status, 200);
	assert.match(doc.headers["content-security-policy"], /connect-src 'self'/);
	assert.equal(doc.headers["x-frame-options"], "DENY");
	assert.equal(reads, 1, "static document does not touch collector");
	for (const invalid of [
		() => ({ ...fixture(), repository: "synthetic/another" }),
		() => ({ ...fixture(), demo: true }),
		() => {
			const value = fixture();
			value.issues.coverage = "partial";
			return value;
		},
		() => ({ ...fixture(), unexpected: "x".repeat(33_000) }),
		() => {
			throw new Error("synthetic private provider detail");
		},
	]) {
		next = invalid;
		const res = await raw(publicGitHubSnapshotPath);
		assert.equal(res.status, 503);
		assert.equal(res.body, "", "invalid payload/provider error is withheld");
	}
	next = fixture;
	browser = await chromium.launch({
		channel: process.env.BROWSER_CHANNEL || "msedge",
		args: ["--disable-gpu"],
	});
	const context = await browser.newContext({
		viewport: { width: 1280, height: 720 },
		serviceWorkers: "block",
	});
	const external = [];
	const seen = [];
	await context.route("**/*", async (route) => {
		const r = route.request();
		const url = new URL(r.url());
		if (url.origin !== server.origin) {
			external.push(url.origin);
			return route.abort();
		}
		if (url.pathname === publicGitHubSnapshotPath) {
			seen.push({ method: r.method(), url, headers: await r.allHeaders() });
		}
		return route.continue();
	});
	const page = await context.newPage();
	page.setDefaultTimeout(5_000);
	const card = (id) => page.locator(`section[aria-labelledby="${id}"]`);
	const show = async (id, label, value) => {
		await card(id)
			.locator(".fact-status")
			.getByText(label, { exact: true })
			.waitFor();
		assert.equal(
			(await card(id).locator(".metric-value").innerText()).trim(),
			value,
		);
	};
	await page.goto(server.origin + "/live.html");
	await show("issues", "取得済み", "123");
	await card("prs").getByText("Draft 2", { exact: true }).waitFor();
	await card("ci").getByText("成功", { exact: true }).waitFor();
	await card("ci").getByText("最新観測ラン・現在のHEADは未照合").waitFor();
	assert((await page.locator("body").innerText()).includes("未接続"));
	assert(!(await page.locator("body").innerText()).includes("DEMO"));

	next = () => {
		const data = fixture();
		data.issues = {
			...data.issues,
			status: "unavailable",
			coverage: "partial",
			value: null,
		};
		data.prs = { ...data.prs, status: "stale", value: null };
		data.ci = { ...data.ci, status: "error", coverage: "unknown", value: null };
		return data;
	};
	await page.reload();
	await show("issues", "一部のみ確認", "—");
	await card("prs").getByText("情報が古い", { exact: true }).waitFor();
	await card("prs").getByText("Draft —", { exact: true }).waitFor();
	await card("ci").getByText("取得エラー", { exact: true }).waitFor();
	assert(
		!(await card("ci").locator(".metric-value").innerText()).includes("成功"),
	);
	// A failed fetch or stale snapshot cannot restore the previous healthy number.
	next = () => {
		throw new Error("synthetic failure");
	};
	await page.reload();
	await show("issues", "取得できない", "—");
	next = fixture;
	await page.reload();
	await show("issues", "取得済み", "123");
	await context.setOffline(true);
	await page.getByRole("status").filter({ hasText: "通信断" }).waitFor();
	await show("issues", "取得できない", "—");
	await context.setOffline(false);
	await page.reload();
	await show("issues", "取得済み", "123");

	assert.equal(external.length, 0, "no browser-to-provider network");
	assert(seen.length >= 4);
	for (const { method, url, headers } of seen) {
		assert.equal(method, "GET");
		assert.equal(url.search, "");
		assert.equal(headers.authorization, undefined);
		assert.equal(headers.cookie, undefined);
	}
	await context.close();
	console.log("Public GitHub local BFF + UI synthetic regression passed");
} finally {
	await browser?.close();
	await server.close();
}
