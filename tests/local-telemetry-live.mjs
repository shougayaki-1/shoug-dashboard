import assert from "node:assert/strict";
import { request } from "node:http";
import { resolve } from "node:path";
import { chromium } from "playwright-core";
import {
	localTelemetrySnapshotPath,
	startLocalTelemetryServer,
} from "../server/local-telemetry-server.ts";

const fixture = () => {
	const now = new Date().toISOString();
	const received = {
		status: "fresh",
		coverage: "complete",
		observedAt: now,
		fetchedAt: now,
		lastSuccessfulAt: now,
	};
	const mac = (value) => ({ ...received, provenance: "local-mac", value });
	const ollama = (value) => ({
		...received,
		provenance: "local-ollama",
		value,
	});
	return {
		schemaVersion: 1,
		source: "local-mac-ollama",
		generatedAt: now,
		mac: mac({ online: true }),
		cpu: mac({ load1: 2.5 }),
		memory: mac({ totalBytes: 16 * 1024 ** 3, freeBytes: 8 * 1024 ** 3 }),
		storage: mac({
			capacityBytes: 256 * 1024 ** 3,
			freeBytes: 128 * 1024 ** 3,
		}),
		ollama: ollama({ reachable: true }),
		runningModels: ollama({ count: 17 }),
		installedModels: ollama({ count: 23 }),
	};
};
function fixtureFromResponse(snapshot) {
	const expected = fixture();
	expected.generatedAt = snapshot.generatedAt;
	for (const key of [
		"mac",
		"cpu",
		"memory",
		"storage",
		"ollama",
		"runningModels",
		"installedModels",
	]) {
		for (const field of ["observedAt", "fetchedAt", "lastSuccessfulAt"]) {
			expected[key][field] = snapshot.generatedAt;
		}
	}
	return expected;
}
let next = fixture;
let reads = 0;
const server = await startLocalTelemetryServer({
	collector: {
		getSnapshot: async () => {
			reads += 1;
			return next();
		},
	},
	port: 0,
	staticRoot: resolve("dist-local"),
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
	const ok = await raw(localTelemetrySnapshotPath);
	assert.equal(ok.status, 200);
	assert.match(ok.headers["content-type"], /^application\/json/);
	assert.equal(ok.headers["cache-control"], "no-store");
	assert.equal(ok.headers["access-control-allow-origin"], undefined);
	assert.equal(ok.headers["set-cookie"], undefined);
	assert.deepEqual(
		JSON.parse(ok.body),
		fixtureFromResponse(JSON.parse(ok.body)),
	);
	assert.equal(JSON.parse(ok.body).runningModels.value.count, 17);
	assert.equal(reads, 1);
	for (const method of ["HEAD", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"]) {
		const res = await raw(localTelemetrySnapshotPath, method);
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
		const res = await raw(localTelemetrySnapshotPath, "GET", headers);
		assert.equal(res.status, 403, JSON.stringify(headers));
		assert.equal(res.headers["access-control-allow-origin"], undefined);
		assert.equal(res.body, "");
	}
	for (const path of [
		`${localTelemetrySnapshotPath}?url=http://synthetic.invalid`,
		`${localTelemetrySnapshotPath}/`,
		"/api/v1/local-telemetry/%73napshot",
		"/api/v1/public-github/snapshot",
		"/api/ps",
		"/api/tags",
		"/api/chat",
		"/api/generate",
		"/api/pull",
		"/api/v1/local-telemetry/control",
		"/live.html",
		"/api/v1/private/snapshot",
		"/assets/../local.html",
		"/assets/unknown.js",
		"/internal/config",
		"http://synthetic.invalid/",
	]) {
		assert.equal((await raw(path)).status, 404, path);
	}
	assert.equal(reads, 1, "rejected routes do not touch collector");
	const doc = await raw("/local.html");
	assert.equal(doc.status, 200);
	assert.match(doc.headers["content-security-policy"], /connect-src 'self'/);
	assert.equal(doc.headers["x-frame-options"], "DENY");
	assert.equal(reads, 1, "static document does not touch collector");
	for (const invalid of [
		() => ({ ...fixture(), source: "synthetic/another" }),
		() => ({ ...fixture(), demo: true }),
		() => {
			const value = fixture();
			value.runningModels.coverage = "partial";
			return value;
		},
		() => ({ ...fixture(), unexpected: "x".repeat(33_000) }),
		() => {
			const value = fixture();
			value.runningModels.value = {
				count: 17,
				names: ["synthetic-private-model"],
			};
			return value;
		},
		() => {
			const value = fixture();
			value.installedModels = { ...value.runningModels, value: { count: -1 } };
			return value;
		},
		() => {
			throw new Error("synthetic private provider detail");
		},
	]) {
		next = invalid;
		const res = await raw(localTelemetrySnapshotPath);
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
	let browserResponse = null;
	let hold = false;
	let releasePending = () => {};
	await context.route("**/*", async (route) => {
		const r = route.request();
		const url = new URL(r.url());
		if (url.origin !== server.origin) {
			external.push(url.origin);
			return route.abort();
		}
		if (
			url.pathname.startsWith("/api/") &&
			url.pathname !== localTelemetrySnapshotPath
		) {
			external.push(url.pathname);
			return route.abort();
		}
		if (url.pathname === localTelemetrySnapshotPath) {
			seen.push({ method: r.method(), url, headers: await r.allHeaders() });
			if (hold) {
				await new Promise((resolve) => {
					releasePending = resolve;
				});
				await route.abort().catch(() => {});
				return;
			}
			if (browserResponse) return route.fulfill(browserResponse);
		}
		return route.continue();
	});
	const page = await context.newPage();
	page.setDefaultTimeout(5_000);
	const card = (id) => page.locator(`section[aria-labelledby="${id}"]`);
	const show = async (id, label, value) => {
		await card(id)
			.locator(".local-fact-status")
			.getByText(label, { exact: true })
			.waitFor();
		assert.equal(
			(await card(id).locator(".local-metric-value").innerText()).trim(),
			value,
		);
	};
	await page.goto(server.origin + "/local.html");
	await show("local-mac", "取得済み", "Mac観測あり");
	await show("local-ollama", "取得済み", "Ollama応答あり");
	await card("local-running")
		.locator(".local-metric-value")
		.getByText(/17/)
		.waitFor();
	await card("local-installed")
		.locator(".local-metric-value")
		.getByText(/23/)
		.waitFor();
	await card("local-cpu")
		.locator(".local-metric-value")
		.getByText(/2\.5/)
		.waitFor();
	assert(
		!(
			await card("local-cpu").locator(".local-metric-value").innerText()
		).includes("%"),
	);
	assert((await page.locator("body").innerText()).includes("未接続"));
	assert(!(await page.locator("body").innerText()).includes("DEMO"));
	// Zero is a real observation, not a missing value. Partial data must hide its value.
	next = () => {
		const data = fixture();
		data.runningModels.value.count = 0;
		data.memory = {
			...data.memory,
			status: "unavailable",
			coverage: "partial",
			value: null,
		};
		data.cpu = { ...data.cpu, status: "stale", value: null };
		data.ollama = {
			...data.ollama,
			status: "error",
			coverage: "unknown",
			value: null,
		};
		data.installedModels = {
			provenance: "local-ollama",
			status: "unsupported",
			coverage: "unknown",
			value: null,
			observedAt: null,
			fetchedAt: null,
			lastSuccessfulAt: null,
		};
		return data;
	};
	await page.reload();
	await show("local-memory", "一部のみ確認", "—");
	await show("local-cpu", "情報が古い", "—");
	await show("local-ollama", "取得エラー", "—");
	await card("local-running")
		.locator(".local-metric-value")
		.getByText(/0/)
		.waitFor();
	await card("local-installed").getByText("未対応", { exact: true }).waitFor();
	// Upstream failure is not healthy zero; no stale model names, hostnames, or secret details.
	next = () => {
		throw new Error("synthetic-private-provider-detail");
	};
	await page.reload();
	await show("local-mac", "取得できない", "—");
	assert(
		!(await page.locator("body").innerText()).includes(
			"synthetic-private-provider-detail",
		),
	);
	next = fixture;
	for (const malformed of [
		{ status: 200, contentType: "text/html", body: "<p>synthetic invalid</p>" },
		{ status: 200, contentType: "application/json", body: "x".repeat(33_000) },
		{
			status: 200,
			contentType: "application/json",
			body: JSON.stringify({ ...fixture(), demo: true }),
		},
	]) {
		browserResponse = malformed;
		await page.reload();
		await show("local-mac", "取得できない", "—");
	}
	browserResponse = null;
	await page.reload();
	await show("local-mac", "取得済み", "Mac観測あり");
	await context.setOffline(true);
	await page
		.locator(".local-transport-status")
		.getByText(/通信断/)
		.waitFor();
	await show("local-mac", "取得できない", "—");
	await context.setOffline(false);
	await page.reload();
	await show("local-mac", "取得済み", "Mac観測あり");
	// Show a currently fresh BFF receipt, then jump the client clock past 60s
	// without delivering the next poll. TTL must hide all facts independently
	// of network timeout or a subsequent server response.
	await page.clock.install({ time: new Date() });
	await page.reload();
	await show("local-mac", "取得済み", "Mac観測あり");
	hold = true;
	try {
		await page.clock.fastForward(61_000);
		for (const id of [
			"local-mac",
			"local-cpu",
			"local-memory",
			"local-storage",
			"local-ollama",
			"local-running",
			"local-installed",
		])
			await show(id, "情報が古い", "—");
		assert.equal(await page.evaluate(() => navigator.onLine), true);
		await page
			.locator(".local-transport-status")
			.getByText("期限切れまたは端末時刻不一致", { exact: true })
			.waitFor();
		// Advance the next poll timeout: the expired receipt must stay hidden.
		await page.clock.fastForward(6_000);
		await show("local-mac", "取得できない", "—");
	} finally {
		releasePending();
	}
	assert.equal(external.length, 0, "no browser-to-Ollama or external network");
	assert(seen.length >= 4);
	for (const { method, url, headers } of seen) {
		assert.equal(method, "GET");
		assert.equal(url.search, "");
		assert.equal(headers.authorization, undefined);
		assert.equal(headers.cookie, undefined);
	}
	await context.close();
	console.log("Local telemetry loopback BFF + UI synthetic regression passed");
} finally {
	await browser?.close();
	await server.close();
}
