import {
	isPublicGitHubFactCurrent,
	type PublicGitHubSnapshot,
	parsePublicGitHubSnapshot,
	publicGitHubRepository,
} from "../src/public-github-contract.ts";

const minute = 60_000;
export const githubPollMs = 15 * minute;
export const githubRequestBudget = 30;
const hour = 60 * minute;
const timeoutMs = 5_000;
const maxBytes = 2 * 1024 * 1024;
const pageSize = 30;
const maxPages = 3;
const base = `https://api.github.com/repos/${publicGitHubRepository}`;
type Snapshot = PublicGitHubSnapshot;
type IssueResult = { ids: number[]; allIds: number[]; next: boolean };
type PullResult = { ids: number[]; drafts: number; next: boolean };
type CiValue = NonNullable<Snapshot["ci"]["value"]>;
type PageResult = IssueResult | PullResult | CiValue | null;
type Fact<T> = {
	status: "fresh" | "stale" | "unavailable" | "error";
	coverage: "complete" | "partial" | "unknown";
	provenance: "github-public-api";
	observedAt: string | null;
	fetchedAt: string | null;
	lastSuccessfulAt: string | null;
	value: T | null;
};
type Entry = { etag: string; value: PageResult };
type Fetcher = typeof fetch;

function initial<T>(): Fact<T> {
	return {
		status: "unavailable",
		coverage: "unknown",
		provenance: "github-public-api",
		observedAt: null,
		fetchedAt: null,
		lastSuccessfulAt: null,
		value: null,
	};
}
function plain(value: unknown): value is Record<string, unknown> {
	return typeof value === "object" && value !== null && !Array.isArray(value);
}
function positiveInt(value: unknown): value is number {
	return typeof value === "number" && Number.isSafeInteger(value) && value > 0;
}
function iso(value: number) {
	return new Date(value).toISOString();
}
function pageUrl(kind: "issues" | "pulls", page: number) {
	return `${base}/${kind}?state=open&per_page=${pageSize}&page=${page}`;
}
const ciUrl = `${base}/actions/runs?branch=main&event=push&per_page=1&page=1`;

// Trust only the pagination relationship on the fixed, generated next request.
// GitHub may furnish repository-ID URLs in Link; never follow such URLs. We
// use only presence of rel=next to request our own exact allowlisted page.
function nextPage(headers: Headers, count: number) {
	const link = headers.get("link");
	if (!link) return count === pageSize;
	if (link.length > 8192) throw Error("Invalid pagination");
	const next = /;\s*rel\s*=\s*"next"(?:\s*;|\s*,|\s*$)/i.test(link);
	if (!/;\s*rel\s*=\s*"(?:next|prev|first|last)"(?:\s*;|\s*,|\s*$)/i.test(link))
		throw Error("Invalid pagination");
	// A full terminal page may gain another page without changing its ETag.
	return next || count === pageSize;
}
function issuePage(data: unknown, headers: Headers): IssueResult {
	if (!Array.isArray(data) || data.length > pageSize)
		throw Error("Invalid issues page");
	const ids: number[] = [];
	const allIds: number[] = [];
	for (const item of data) {
		if (!plain(item) || !positiveInt(item.id) || item.state !== "open")
			throw Error("Invalid issue row");
		allIds.push(item.id);
		if (!Object.hasOwn(item, "pull_request")) ids.push(item.id);
		else if (!plain(item.pull_request)) throw Error("Invalid issue type");
	}
	return { ids, allIds, next: nextPage(headers, data.length) };
}
function pullPage(data: unknown, headers: Headers): PullResult {
	if (!Array.isArray(data) || data.length > pageSize)
		throw Error("Invalid pulls page");
	const ids: number[] = [];
	let drafts = 0;
	for (const item of data) {
		if (
			!plain(item) ||
			!positiveInt(item.id) ||
			item.state !== "open" ||
			typeof item.draft !== "boolean"
		)
			throw Error("Invalid pull row");
		ids.push(item.id);
		if (item.draft) drafts++;
	}
	return { ids, drafts, next: nextPage(headers, data.length) };
}
function ciPage(data: unknown, _headers: Headers, at: number): CiValue | null {
	if (
		!plain(data) ||
		!Array.isArray(data.workflow_runs) ||
		data.workflow_runs.length > 1 ||
		typeof data.total_count !== "number" ||
		!Number.isSafeInteger(data.total_count) ||
		data.total_count < 0
	)
		throw Error("Invalid CI page");
	if (data.workflow_runs.length === 0) {
		if (data.total_count !== 0) throw Error("Incomplete CI page");
		return null;
	}
	const run = data.workflow_runs[0];
	if (
		!plain(run) ||
		!positiveInt(run.id) ||
		run.head_branch !== "main" ||
		run.event !== "push" ||
		typeof run.head_sha !== "string" ||
		!/^[a-f0-9]{40}$/.test(run.head_sha) ||
		typeof run.updated_at !== "string" ||
		!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,3})?Z$/.test(
			run.updated_at,
		) ||
		!Number.isFinite(Date.parse(run.updated_at)) ||
		Date.parse(run.updated_at) > at ||
		typeof run.status !== "string" ||
		data.total_count < 1
	)
		throw Error("Invalid CI run");
	let state: CiValue["state"] = "unknown";
	if (run.status === "completed") {
		switch (run.conclusion) {
			case "success":
				state = "success";
				break;
			case "failure":
			case "timed_out":
			case "action_required":
			case "startup_failure":
				state = "failure";
				break;
			case "cancelled":
				state = "cancelled";
				break;
		}
	} else if (
		["queued", "in_progress", "requested", "waiting", "pending"].includes(
			run.status,
		)
	) {
		state = "pending";
	}
	return {
		state,
		headSha: run.head_sha,
		runId: run.id,
		runUpdatedAt: iso(Date.parse(run.updated_at)),
		headVerified: false,
	};
}
async function bodyJson(
	response: Response,
	signal: AbortSignal,
): Promise<unknown> {
	if (
		!response.body ||
		response.headers.get("content-type")?.split(";")[0]?.trim() !==
			"application/json"
	) {
		void response.body?.cancel().catch(() => {});
		throw Error("Invalid response");
	}
	const length = response.headers.get("content-length");
	if (length !== null && (!/^\d+$/.test(length) || Number(length) > maxBytes)) {
		void response.body?.cancel().catch(() => {});
		throw Error("Oversized response");
	}
	const reader = response.body.getReader();
	const decoder = new TextDecoder("utf-8", { fatal: true });
	let text = "";
	let bytes = 0;
	try {
		for (;;) {
			signal.throwIfAborted();
			const { done, value } = await reader.read();
			signal.throwIfAborted();
			if (done) break;
			bytes += value.byteLength;
			if (bytes > maxBytes) throw Error("Oversized response");
			text += decoder.decode(value, { stream: true });
		}
		return JSON.parse(text + decoder.decode());
	} finally {
		void reader.cancel().catch(() => {});
		reader.releaseLock();
	}
}

class Held extends Error {}
export function createGitHubCollector({
	fetcher = fetch,
	now = Date.now,
	monotonicNow = () => performance.now(),
}: {
	fetcher?: Fetcher;
	now?: () => number;
	monotonicNow?: () => number;
} = {}) {
	const attempts: number[] = [];
	const cache = new Map<string, Entry>();
	let latestClock = 0;
	let clockRolledBack = false;
	let nextPoll = 0;
	let heldUntil = 0;
	let monotonicHeldUntil = 0;
	let latestMonotonic = 0;
	let invalidMonotonic = false;
	let issues: Snapshot["issues"] = initial();
	let prs: Snapshot["prs"] = initial();
	let ci: Snapshot["ci"] = initial();
	let inflight: Promise<Snapshot> | undefined;
	let dispatched = 0;

	function clock() {
		const t = now();
		if (!Number.isSafeInteger(t) || t < 0 || t > 8.64e15)
			throw Error("Invalid clock");
		clockRolledBack = t < latestClock;
		if (clockRolledBack) return latestClock;
		latestClock = t;
		return t;
	}
	// Elapsed time is independent of wall-clock changes. A broken or rolled
	// back monotonic source permanently closes this collector's dispatch gate.
	function elapsed() {
		const t = monotonicNow();
		if (
			!Number.isFinite(t) ||
			t < latestMonotonic ||
			t < 0 ||
			t > Number.MAX_SAFE_INTEGER
		) {
			invalidMonotonic = true;
			return latestMonotonic;
		}
		latestMonotonic = t;
		return t;
	}
	function holdFrom(response: Response, t: number, sentAt: number) {
		let until = 0;
		let duration = 0;
		const earliestWall = Math.min(t, sentAt);
		const retry = response.headers.get("retry-after");
		if (retry !== null) {
			const retryMs = /^\d+$/.test(retry)
				? t + Number(retry) * 1000
				: Date.parse(retry);
			if (Number.isFinite(retryMs)) {
				until = Math.max(until, retryMs);
				duration = Math.max(
					duration,
					/^\d+$/.test(retry) ? Number(retry) * 1000 : retryMs - earliestWall,
				);
			} else {
				until = Math.max(until, t + githubPollMs);
				duration = Math.max(duration, githubPollMs);
			}
		}
		if (response.headers.get("x-ratelimit-remaining") === "0") {
			const value = response.headers.get("x-ratelimit-reset");
			const reset =
				value !== null && /^\d+$/.test(value) ? Number(value) * 1000 : NaN;
			until = Math.max(
				until,
				Number.isFinite(reset)
					? Math.max(reset + 1000, t + githubPollMs)
					: t + githubPollMs,
			);
			duration = Math.max(
				duration,
				githubPollMs,
				Number.isFinite(reset) ? reset + 1000 - earliestWall : 0,
			);
		}
		if ([403, 429].includes(response.status)) {
			until = Math.max(until, t + githubPollMs);
			duration = Math.max(duration, githubPollMs);
		}
		heldUntil = Math.max(heldUntil, until);
		monotonicHeldUntil = Math.max(monotonicHeldUntil, elapsed() + duration);
	}
	async function getPage<T extends PageResult>(
		url: string,
		parse: (data: unknown, headers: Headers, at: number) => T,
	): Promise<T> {
		const t = clock();
		const m = elapsed();
		while (attempts.length && attempts[0] <= m - hour) attempts.shift();
		if (
			clockRolledBack ||
			invalidMonotonic ||
			t < heldUntil ||
			m < monotonicHeldUntil ||
			attempts.length >= githubRequestBudget
		)
			throw new Held();
		// Charge every dispatched request, even on timeout, 304, and failure.
		attempts.push(m);
		dispatched++;
		const previous = cache.get(url);
		const headers: Record<string, string> = {
			Accept: "application/vnd.github+json",
			"X-GitHub-Api-Version": "2026-03-10",
		};
		if (previous) headers["If-None-Match"] = previous.etag;
		const signal = AbortSignal.timeout(timeoutMs);
		const response = await fetcher(url, {
			method: "GET",
			headers,
			signal,
			redirect: "error",
			credentials: "omit",
			cache: "no-store",
			referrerPolicy: "no-referrer",
		});
		signal.throwIfAborted();
		holdFrom(response, clock(), t);
		if (response.redirected || (response.url && response.url !== url)) {
			cache.delete(url);
			void response.body?.cancel().catch(() => {});
			throw Error("Unexpected response origin");
		}
		if (response.status === 304 && previous) {
			const validator = response.headers.get("etag");
			if (validator !== null && validator !== previous.etag) {
				cache.delete(url);
				void response.body?.cancel().catch(() => {});
				throw Error("Unexpected receipt validator");
			}
			void response.body?.cancel().catch(() => {});
			return previous.value as T;
		}
		if (response.status !== 200) {
			cache.delete(url);
			void response.body?.cancel().catch(() => {});
			if ([403, 429].includes(response.status)) throw new Held();
			throw Error("Provider response unavailable");
		}
		// A failed/malformed replacement must not keep an older validator usable.
		cache.delete(url);
		const result = parse(
			await bodyJson(response, signal),
			response.headers,
			clock(),
		);
		const etag = response.headers.get("etag");
		if (etag && etag.length <= 256 && /^(?:W\/)?"[^"\r\n]*"$/.test(etag))
			cache.set(url, { etag, value: result });
		else cache.delete(url);
		return result;
	}
	function withheld<T>(
		prior: Fact<T>,
		status: Fact<T>["status"],
		coverage: Fact<T>["coverage"],
		at: number | null,
	): Fact<T> {
		return {
			...prior,
			status,
			coverage,
			value: null,
			fetchedAt: at === null ? prior.fetchedAt : iso(at),
		};
	}
	function fresh<T>(value: T, at: number, observed: string = iso(at)): Fact<T> {
		return {
			status: "fresh",
			coverage: "complete",
			provenance: "github-public-api",
			value,
			fetchedAt: iso(at),
			lastSuccessfulAt: iso(at),
			observedAt: observed,
		};
	}
	async function collectCounts() {
		const collect = async <T extends { open: number }>(
			kind: "issues" | "pulls",
			prior: Fact<T>,
		): Promise<Fact<T>> => {
			const seen = new Set<number>();
			const allSeen = new Set<number>();
			let draft = 0;
			let pages = 0;
			const before = dispatched;
			try {
				for (let page = 1; page <= maxPages; page++) {
					const result =
						kind === "issues"
							? await getPage(pageUrl(kind, page), issuePage)
							: await getPage(pageUrl(kind, page), pullPage);
					pages++;
					for (const id of "allIds" in result && Array.isArray(result.allIds)
						? (result.allIds as number[])
						: result.ids) {
						if (allSeen.has(id))
							return withheld(prior, "error", "partial", clock());
						allSeen.add(id);
					}
					for (const id of result.ids) seen.add(id);
					if ("drafts" in result && typeof result.drafts === "number")
						draft += result.drafts;
					if (!result.next) {
						const value =
							kind === "issues"
								? { open: seen.size }
								: { open: seen.size, draft };
						return fresh(value as T, clock());
					}
				}
				return withheld(prior, "unavailable", "partial", clock());
			} catch (e) {
				return withheld(
					prior,
					e instanceof Held ? "unavailable" : "error",
					pages ? "partial" : "unknown",
					dispatched === before ? null : clock(),
				);
			}
		};
		issues = await collect("issues", issues);
		prs = await collect("pulls", prs);
		const before = dispatched;
		try {
			const value = await getPage(ciUrl, ciPage);
			const at = clock();
			ci = value
				? fresh(value, at, value.runUpdatedAt)
				: {
						...initial<CiValue>(),
						coverage: "complete",
						fetchedAt: iso(at),
						lastSuccessfulAt: iso(at),
					};
		} catch (e) {
			ci = withheld(
				ci,
				e instanceof Held ? "unavailable" : "error",
				"unknown",
				dispatched === before ? null : clock(),
			);
		}
	}
	function snapshot(): Snapshot {
		const t = clock();
		elapsed();
		function age<T>(f: Fact<T>): Fact<T> {
			return f.status === "fresh" &&
				(clockRolledBack ||
					invalidMonotonic ||
					!isPublicGitHubFactCurrent(f, t))
				? { ...f, status: "stale", value: null }
				: f;
		}
		return parsePublicGitHubSnapshot({
			schemaVersion: 1,
			source: "github-public",
			repository: publicGitHubRepository,
			generatedAt: iso(t),
			issues: age(issues),
			prs: age(prs),
			ci: age(ci),
		});
	}
	return {
		getSnapshot(): Promise<Snapshot> {
			if (inflight) return inflight;
			clock();
			const m = elapsed();
			if (clockRolledBack || invalidMonotonic || m < nextPoll)
				return Promise.resolve(snapshot());
			nextPoll = m + githubPollMs;
			inflight = collectCounts()
				.then(snapshot)
				.finally(() => {
					inflight = undefined;
				});
			return inflight;
		},
	};
}
