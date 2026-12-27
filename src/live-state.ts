import {
	isPublicGitHubFactCurrent,
	type PublicGitHubSnapshot,
	publicGitHubFreshnessMs,
	publicGitHubSnapshot,
} from "./public-github-contract.ts";

export const liveEndpoint = "/api/v1/public-github/snapshot";
export const livePollMs = 60_000;
export const liveTimeoutMs = 10_000;
const maxBytes = 32_768;
const maxClockSkewMs = 120_000;

export type LiveReceipt = {
	snapshot: PublicGitHubSnapshot;
	receivedWall: number;
	receivedMonotonic: number;
};
export type LiveState =
	| { state: "loading" | "offline" | "unavailable" }
	| { state: "ready"; receipt: LiveReceipt };

// The server's observation time is different from the latest workflow run's
// update time. Use elapsed time since the received snapshot too, so changing
// the device clock cannot make old facts fresh again.
export function receiptTime(
	receipt: LiveReceipt,
	wall: number,
	monotonic: number,
): number | null {
	const generated = Date.parse(receipt.snapshot.generatedAt);
	const elapsed = monotonic - receipt.receivedMonotonic;
	if (
		![generated, wall, monotonic, receipt.receivedWall, elapsed].every(
			Number.isFinite,
		) ||
		elapsed < 0 ||
		generated > receipt.receivedWall + maxClockSkewMs ||
		wall < receipt.receivedWall + elapsed - maxClockSkewMs
	) {
		return null;
	}
	const now = Math.max(
		wall,
		generated + elapsed,
		receipt.receivedWall + elapsed,
	);
	return now - generated > publicGitHubFreshnessMs ? null : now;
}

export type FactStatus =
	"current" | "partial" | "stale" | "unavailable" | "error" | "unknown";
type Fact = PublicGitHubSnapshot["issues" | "prs" | "ci"];

export function presentFact<T extends Fact>(
	fact: T,
	now: number | null,
): { status: FactStatus; value: T["value"] | null } {
	if (fact.status === "error") return { status: "error", value: null };
	if (fact.status === "stale" || now === null)
		return { status: "stale", value: null };
	if (fact.coverage === "partial") return { status: "partial", value: null };
	if (fact.status === "unavailable")
		return { status: "unavailable", value: null };
	if (fact.coverage !== "complete") return { status: "unknown", value: null };
	return isPublicGitHubFactCurrent(fact, now)
		? { status: "current", value: fact.value }
		: { status: "stale", value: null };
}

/** One fixed same-origin request. No client credentials, query or redirects. */
export async function readLiveSnapshot(
	signal: AbortSignal,
	fetcher: typeof fetch = fetch,
): Promise<LiveReceipt> {
	const response = await fetcher(liveEndpoint, {
		method: "GET",
		signal,
		credentials: "omit",
		cache: "no-store",
		redirect: "error",
		referrerPolicy: "no-referrer",
	});
	if (
		!response.ok ||
		response.redirected ||
		!/^application\/json(?:\s*;|$)/i.test(
			response.headers.get("content-type") ?? "",
		) ||
		Number(response.headers.get("content-length") ?? 0) > maxBytes ||
		!response.body
	) {
		throw new Error("Public GitHub response not available");
	}
	const reader = response.body.getReader();
	const chunks: Uint8Array[] = [];
	let size = 0;
	try {
		while (true) {
			const { done, value } = await reader.read();
			if (done) break;
			size += value.byteLength;
			if (size > maxBytes) {
				await reader.cancel();
				throw new Error("Public GitHub response too large");
			}
			chunks.push(value);
		}
	} finally {
		reader.releaseLock();
	}
	const bytes = new Uint8Array(size);
	let offset = 0;
	for (const chunk of chunks) {
		bytes.set(chunk, offset);
		offset += chunk.byteLength;
	}
	const parsed = publicGitHubSnapshot.safeParse(
		JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(bytes)),
	);
	if (!parsed.success) throw new Error("Invalid public GitHub response");
	const receipt = {
		snapshot: parsed.data,
		receivedWall: Date.now(),
		receivedMonotonic: performance.now(),
	};
	if (
		receiptTime(receipt, receipt.receivedWall, receipt.receivedMonotonic) ===
		null
	)
		throw new Error("Old public GitHub response");
	return receipt;
}
