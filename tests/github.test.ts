import assert from "node:assert/strict";
import { test } from "node:test";
import {
	createGitHubCollector,
	githubPollMs,
	githubRequestBudget,
} from "../server/github.ts";

const start = Date.parse("2026-12-27T00:00:00Z");
const repo = "/repos/shougayaki-1/shoug-dashboard";
const hidden = "synthetic-private-not-for-display";
const sha = "ab".repeat(20);
const issue = (id: number, pr = false) => ({
	id,
	state: "open",
	title: hidden,
	body: hidden,
	user: { login: hidden },
	...(pr ? { pull_request: { url: hidden } } : {}),
});
const pull = (id: number, draft = false) => ({
	id,
	state: "open",
	draft,
	title: hidden,
	user: { login: hidden },
});
const ci = (patch: Record<string, unknown> = {}) => ({
	total_count: 1,
	workflow_runs: [
		{
			id: 77,
			head_branch: "main",
			event: "push",
			head_sha: sha,
			status: "completed",
			conclusion: "success",
			updated_at: "2026-12-26T23:00:00Z",
			name: hidden,
			html_url: hidden,
			...patch,
		},
	],
});
const next = '<https://untrusted.test/anything>; rel="next"';
const response = (value: unknown, headers: Record<string, string> = {}) =>
	Response.json(value, { headers });
function fixture(
	handler: (
		url: URL,
		headers: Headers,
		round: number,
	) => Response | Promise<Response>,
) {
	let time = start;
	let monotonicTime = 0;
	let round = 0;
	const calls: { url: string; headers: Headers; init: RequestInit }[] = [];
	const client = createGitHubCollector({
		now: () => time,
		monotonicNow: () => monotonicTime,
		fetcher: async (input, init) => {
			const url = new URL(String(input));
			assert.equal(url.origin, "https://api.github.com");
			assert.ok(url.pathname.startsWith(`${repo}/`));
			assert.ok(init);
			assert.equal(init.method, "GET");
			assert.equal(init.credentials, "omit");
			assert.equal(init.redirect, "error");
			assert.equal(init.cache, "no-store");
			assert.equal(init.referrerPolicy, "no-referrer");
			const headers = new Headers(init.headers);
			assert.equal(headers.has("authorization"), false);
			assert.equal(headers.has("cookie"), false);
			assert.ok(init.signal);
			calls.push({ url: url.href, headers, init });
			return handler(url, headers, round);
		},
	});
	return {
		client,
		calls,
		tick: (ms = githubPollMs) => {
			time += ms;
			monotonicTime += ms;
			round++;
		},
		jumpWall: (ms: number) => {
			time += ms;
		},
		setMonotonic: (ms: number) => {
			monotonicTime = ms;
		},
		rewind: (ms: number) => {
			time -= ms;
		},
	};
}
function good(url: URL) {
	if (url.pathname.endsWith("/issues"))
		return response([issue(1), issue(2, true), issue(3)]);
	if (url.pathname.endsWith("/pulls"))
		return response([pull(5, true), pull(6)]);
	return response(ci());
}
test("literal public scope; counts exclude PRs; only observed main run, no private fields", async () => {
	const f = fixture(good);
	const s = await f.client.getSnapshot();
	assert.deepEqual(s.issues.value, { open: 2 });
	assert.deepEqual(s.prs.value, { open: 2, draft: 1 });
	assert.deepEqual(s.ci.value, {
		state: "success",
		headSha: sha,
		headVerified: false,
		runId: 77,
		runUpdatedAt: "2026-12-26T23:00:00.000Z",
	});
	assert.equal(s.ci.observedAt, "2026-12-26T23:00:00.000Z");
	assert.equal(s.ci.lastSuccessfulAt, new Date(start).toISOString());
	assert.equal(f.calls.length, 3);
	assert.doesNotMatch(
		JSON.stringify(s),
		/synthetic-private|untrusted.test|username|html_url/,
	);
	assert.equal(new URL(f.calls[2].url).searchParams.get("branch"), "main");
	assert.equal(new URL(f.calls[2].url).searchParams.get("event"), "push");
});
test("singleflight and 15-minute poll", async () => {
	const f = fixture(good);
	const first = f.client.getSnapshot();
	assert.equal(f.client.getSnapshot(), first);
	await first;
	f.tick(githubPollMs - 1);
	assert.deepEqual((await f.client.getSnapshot()).issues.value, { open: 2 });
	assert.equal(f.calls.length, 3);
	f.tick(1);
	await f.client.getSnapshot();
	assert.equal(f.calls.length, 6);
});
test("normal ETag 304 retains run observation, renews confirmed counts, charges requests", async () => {
	const f = fixture((url, headers, round) => {
		if (round === 0) {
			const r = good(url);
			r.headers.set("etag", '"v1"');
			return r;
		}
		assert.equal(headers.get("if-none-match"), '"v1"');
		return new Response(null, { status: 304 });
	});
	const before = await f.client.getSnapshot();
	f.tick();
	const after = await f.client.getSnapshot();
	assert.deepEqual(before.ci.value, after.ci.value);
	assert.equal(before.ci.observedAt, after.ci.observedAt);
	assert.equal(
		after.issues.observedAt,
		new Date(start + githubPollMs).toISOString(),
	);
	assert.equal(
		after.ci.lastSuccessfulAt,
		new Date(start + githubPollMs).toISOString(),
	);
	assert.equal(f.calls.length, 6);
});
test("pagination only uses generated URLs and preserves exact complete counts", async () => {
	const f = fixture((url) => {
		const page = Number(url.searchParams.get("page"));
		if (url.pathname.endsWith("/issues"))
			return response(
				page === 1 ? [issue(1), issue(2, true)] : [issue(3)],
				page === 1 ? { link: next } : {},
			);
		if (url.pathname.endsWith("/pulls"))
			return response(
				page === 1 ? [pull(1, true)] : [pull(2)],
				page === 1 ? { link: next } : {},
			);
		return response(ci());
	});
	const s = await f.client.getSnapshot();
	assert.deepEqual(s.issues.value, { open: 2 });
	assert.deepEqual(s.prs.value, { open: 2, draft: 1 });
	assert.equal(f.calls.length, 5);
	assert.ok(f.calls.every((c) => !c.url.includes("untrusted.test")));
});
test("pagination cap, repeated IDs including PR rows, and mid-page errors never yield false zero", async () => {
	for (const mode of ["cap", "dupe", "error"]) {
		const f = fixture((url) => {
			const n = Number(url.searchParams.get("page"));
			if (!url.pathname.endsWith("/issues")) return good(url);
			if (mode === "error" && n === 2)
				return response({}, { "content-type": "application/problem+json" });
			return response([issue(mode === "dupe" ? 1 : n, true)], { link: next });
		});
		const s = await f.client.getSnapshot();
		assert.equal(s.issues.value, null);
		assert.equal(s.issues.coverage, "partial");
		assert.notEqual(s.issues.status, "fresh");
		assert.deepEqual(s.prs.value, { open: 2, draft: 1 });
		assert.ok(f.calls.length <= 5);
	}
});
test("full page without Link continues rather than assuming terminal cardinality", async () => {
	const f = fixture((url) => {
		if (!url.pathname.endsWith("/issues")) return good(url);
		return response(
			url.searchParams.get("page") === "1"
				? Array.from({ length: 30 }, (_, i) => issue(i + 1))
				: [issue(31)],
		);
	});
	assert.deepEqual((await f.client.getSnapshot()).issues.value, { open: 31 });
	assert.equal(f.calls.length, 4);
});
test("empty complete list is zero; no CI run is unavailable, not successful", async () => {
	const f = fixture((url) =>
		url.pathname.endsWith("/runs")
			? response({ total_count: 0, workflow_runs: [] })
			: response([]),
	);
	const s = await f.client.getSnapshot();
	assert.deepEqual(s.issues.value, { open: 0 });
	assert.deepEqual(s.prs.value, { open: 0, draft: 0 });
	assert.equal(s.ci.value, null);
	assert.equal(s.ci.status, "unavailable");
	assert.equal(s.ci.coverage, "complete");
});
test("malformed body, unsupported status, missing drafts, unexpected run and failures degrade only affected fact", async () => {
	const vals = [
		new Response("not JSON", {
			headers: { "content-type": "application/json" },
		}),
		response([{ id: 1, state: "closed" }]),
		new Response(null, { status: 304 }),
		new Response(null, { status: 302 }),
		response({}, { "content-type": "text/html" }),
		response([], { link: "invalid" }),
		response([], { "content-length": "9999999" }),
	];
	for (const bad of vals) {
		const f = fixture((url) =>
			url.pathname.endsWith("/issues") ? bad : good(url),
		);
		const s = await f.client.getSnapshot();
		assert.equal(s.issues.value, null);
		assert.equal(s.issues.status, "error");
		assert.equal(s.prs.status, "fresh");
	}
	for (const patch of [
		{ head_branch: "other" },
		{ event: "pull_request" },
		{ head_sha: "not SHA" },
		{ updated_at: "2026-12-28T00:00:00Z" },
	]) {
		const f = fixture((url) =>
			url.pathname.endsWith("/runs") ? response(ci(patch)) : good(url),
		);
		assert.equal((await f.client.getSnapshot()).ci.value, null);
	}
});
test("CI failure, pending, cancellation, and unknown are never reported success", async () => {
	for (const [patch, expected] of [
		[{ conclusion: "failure" }, "failure"],
		[{ status: "in_progress", conclusion: null }, "pending"],
		[{ conclusion: "cancelled" }, "cancelled"],
		[{ conclusion: "neutral" }, "unknown"],
		[{ status: "new" }, "unknown"],
	] as const) {
		const f = fixture((url) =>
			url.pathname.endsWith("/runs") ? response(ci(patch)) : good(url),
		);
		assert.equal((await f.client.getSnapshot()).ci.value?.state, expected);
	}
});
test("rate and retry hold block other topics; stale values never presented; no fake fetchedAt", async () => {
	const f = fixture((url, _headers, round) =>
		round === 0
			? good(url)
			: new Response(null, { status: 429, headers: { "retry-after": "3600" } }),
	);
	await f.client.getSnapshot();
	f.tick();
	const s = await f.client.getSnapshot();
	assert.equal(f.calls.length, 4);
	for (const key of ["issues", "prs", "ci"] as const)
		assert.equal(s[key].value, null);
	assert.equal(
		s.issues.fetchedAt,
		new Date(start + githubPollMs).toISOString(),
	);
	assert.equal(s.prs.fetchedAt, new Date(start).toISOString());
	f.tick();
	await f.client.getSnapshot();
	assert.equal(f.calls.length, 4);
});
test("zero remaining honors provider reset even after success", async () => {
	const f = fixture((url) =>
		url.pathname.endsWith("/issues")
			? response([issue(1)], {
					"x-ratelimit-remaining": "0",
					"x-ratelimit-reset": String((start + 3600000) / 1000),
				})
			: good(url),
	);
	const s = await f.client.getSnapshot();
	assert.deepEqual(s.issues.value, { open: 1 });
	assert.equal(s.prs.value, null);
	assert.equal(s.prs.fetchedAt, null);
	assert.equal(f.calls.length, 1);
});
test("rolling hard budget includes requests across four generous pages and boundary jitter", async () => {
	const f = fixture((url) => {
		if (url.pathname.endsWith("/runs")) return response(ci());
		const n = Number(url.searchParams.get("page"));
		return response(
			[url.pathname.endsWith("/issues") ? issue(n) : pull(n)],
			n < 3 ? { link: next } : {},
		);
	});
	for (let i = 0; i < 4; i++) {
		await f.client.getSnapshot();
		f.tick(githubPollMs);
	}
	assert.equal(f.calls.length, 28);
	// At exactly one hour the first seven requests expire.
	await f.client.getSnapshot();
	assert.equal(f.calls.length, 35);
	assert.ok(28 <= githubRequestBudget);
	// A backward clock must neither renew evidence nor issue a request.
	f.rewind(1);
	const stale = await f.client.getSnapshot();
	assert.equal(stale.issues.value, null);
	assert.equal(f.calls.length, 35);
});
test("failed replacement clears its validator; no old values on errors", async () => {
	const f = fixture((url, headers, round) => {
		if (!url.pathname.endsWith("/issues")) return good(url);
		if (round === 0) return response([issue(1)], { etag: '"v1"' });
		if (round === 1) return response({ invalid: true }, { etag: '"bad"' });
		assert.equal(headers.has("if-none-match"), false);
		return response([]);
	});
	await f.client.getSnapshot();
	f.tick();
	assert.equal((await f.client.getSnapshot()).issues.value, null);
	f.tick();
	assert.deepEqual((await f.client.getSnapshot()).issues.value, { open: 0 });
});

test("wall forward jumps cannot accelerate dispatch cadence or expire rolling attempts", async () => {
	const f = fixture((url) => {
		if (url.pathname.endsWith("/runs")) return response(ci());
		const n = Number(url.searchParams.get("page"));
		return response(
			[url.pathname.endsWith("/issues") ? issue(n) : pull(n)],
			n < 3 ? { link: next } : {},
		);
	});
	for (let i = 0; i < 4; i++) {
		await f.client.getSnapshot();
		if (i < 3) f.tick();
	}
	assert.equal(f.calls.length, 28);
	f.jumpWall(24 * 60 * 60_000);
	assert.equal((await f.client.getSnapshot()).issues.value, null);
	assert.equal(f.calls.length, 28);
	f.tick(githubPollMs - 1);
	await f.client.getSnapshot();
	assert.equal(f.calls.length, 28);
	f.tick(1);
	await f.client.getSnapshot();
	assert.equal(f.calls.length, 35);
});
test("provider relative and absolute holds require elapsed time despite wall forward jump", async () => {
	const cases: Record<string, string>[] = [
		{ "retry-after": "3600" },
		{ "retry-after": new Date(start + 3600000).toUTCString() },
		{
			"x-ratelimit-remaining": "0",
			"x-ratelimit-reset": String((start + 3600000 - 1000) / 1000),
		},
	];
	for (const headers of cases) {
		const f = fixture((url, _headers, round) =>
			round === 0
				? new Response(null, {
						status: 429,
						headers,
					})
				: good(url),
		);
		await f.client.getSnapshot();
		assert.equal(f.calls.length, 1);
		f.jumpWall(24 * 60 * 60_000);
		for (let i = 0; i < 3; i++) {
			f.tick();
			await f.client.getSnapshot();
			assert.equal(f.calls.length, 1);
		}
		f.tick();
		await f.client.getSnapshot();
		assert.equal(f.calls.length, 4);
	}
});
test("invalid or reversed monotonic clock closes dispatch and withholds earlier values", async () => {
	for (const bad of [NaN, Infinity, -1, 1]) {
		const f = fixture(good);
		await f.client.getSnapshot();
		f.tick();
		await f.client.getSnapshot();
		assert.equal(f.calls.length, 6);
		f.setMonotonic(bad);
		assert.equal((await f.client.getSnapshot()).issues.value, null);
		f.setMonotonic(3600000);
		assert.equal((await f.client.getSnapshot()).issues.value, null);
		assert.equal(f.calls.length, 6);
	}
});
test("rolling cap charges later pages by actual elapsed dispatch, not poll start", async () => {
	let f: ReturnType<typeof fixture>;
	let first = true;
	f = fixture((url) => {
		if (first) {
			first = false;
			f.tick(githubPollMs - 1);
		}
		if (url.pathname.endsWith("/runs")) return response(ci());
		const n = Number(url.searchParams.get("page"));
		return response(
			[url.pathname.endsWith("/issues") ? issue(n) : pull(n)],
			n < 3 ? { link: next } : {},
		);
	});
	await f.client.getSnapshot();
	f.tick(1);
	for (let i = 0; i < 3; i++) {
		await f.client.getSnapshot();
		f.tick();
	}
	assert.equal(f.calls.length, 28);
	// Only first dispatch has reached one hour; six delayed page requests
	// remain chargeable. Even after a wall jump at most three new calls fit.
	f.jumpWall(24 * 60 * 60_000);
	await f.client.getSnapshot();
	assert.equal(f.calls.length, 31);
});
