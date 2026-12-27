import { z } from "zod";

const time = z.iso.datetime();
const text = z.string().trim().min(1);
export const fact = <T extends z.ZodType>(schema: T) =>
	z.strictObject({
		value: schema.nullable(),
		status: z.enum(["mock", "fresh", "stale", "unavailable", "error"]),
		severity: z.enum(["normal", "info", "warning", "critical", "unknown"]),
		source: text,
		provenance: z.enum(["measured", "self-report"]),
		observedAt: time,
		lastSuccessfulAt: time.nullable(),
	});
export type Fact<T> = Omit<z.infer<ReturnType<typeof fact>>, "value"> & {
	value: T | null;
};
const summary = fact(text);
const metric = z.strictObject({
	numerator: z.int().nonnegative(),
	denominator: z.int().positive(),
	unit: text,
	scope: text,
	evidence: text,
	timestamp: time,
});
const progress = z.strictObject({ milestone: text, custom: metric.optional() });
const approval = z.strictObject({
	id: text,
	revision: text,
	scope: text,
	source: text,
	environment: text,
	summary: text,
	evidence: text,
	risk: z.enum(["low", "high"]),
	expiresAt: time,
	state: z.enum(["pending", "recorded", "expired", "superseded"]),
	execution: z.enum(["pending", "success", "failure", "unknown"]),
});
export const snapshot = z.strictObject({
	schemaVersion: z.literal(1),
	generatedAt: time,
	demo: z.literal(true),
	locale: z.literal("ja-JP"),
	timezone: z.literal("Asia/Tokyo"),
	life: z.strictObject({
		clock: summary,
		weather: summary,
		forecast: summary,
		schedule: summary,
		events: summary,
		tasks: fact(z.array(text)),
	}),
	dev: z.strictObject({
		agent: summary,
		approvals: fact(z.array(approval)),
		project: fact(progress),
		github: summary,
		ci: summary,
		usage: summary,
	}),
	media: z.strictObject({
		render: summary,
		queue: summary,
		preview: fact(z.literal("landscape")),
		stage: fact(
			z.enum(["下書き", "制作", "レンダリング", "品質確認", "最終承認"]),
		),
	}),
	infra: z.strictObject({
		hosts: summary,
		load: summary,
		storage: summary,
		models: summary,
		health: summary,
	}),
});
export type Snapshot = z.infer<typeof snapshot>;
export function statusOf(f: Fact<unknown>) {
	if (f.status === "error") return "取得エラー";
	if (f.status === "unavailable") return "取得不可";
	if (f.status === "stale") return "更新停止";
	if (f.value === null || f.severity === "unknown") return "不明";
	return { critical: "障害", warning: "要確認", info: "情報", normal: "" }[
		f.severity
	];
}
/** A stale or inaccessible approval fact never implies zero pending requests. */
export function hasCurrentApprovalFact(s: Snapshot) {
	const f = s.dev.approvals;
	return (
		s.demo === true &&
		(f.status === "mock" || f.status === "fresh") &&
		f.severity !== "unknown" &&
		f.value !== null
	);
}
export function pending(s: Snapshot, at = Date.parse(s.generatedAt)) {
	const generated = Date.parse(s.generatedAt);
	if (
		!hasCurrentApprovalFact(s) ||
		!Number.isFinite(generated) ||
		!Number.isFinite(at) ||
		at < generated
	)
		return null;
	return (
		s.dev.approvals.value?.filter(
			(a) => a.state === "pending" && Date.parse(a.expiresAt) > at,
		) ?? null
	);
}

export const mockChoices = ["承認", "却下", "保留", "修正依頼"] as const;
export type Decision = {
	revision: string;
	id: string;
	choice: (typeof mockChoices)[number];
	actor: "デモ担当";
	time: string;
};

/** Lab decision boundary. Time is in the synthetic fixture's own clock. */
export function admitMockDecision(
	s: Snapshot,
	expected: Pick<Decision, "id" | "revision">,
	choice: unknown,
	verified: boolean,
	at: number,
): Decision | undefined {
	const requests = s.dev.approvals.value;
	const selectedChoice = mockChoices.find((allowed) => allowed === choice);
	const when = new Date(at);
	if (
		requests?.length !== 1 ||
		!selectedChoice ||
		!Number.isFinite(when.getTime()) ||
		at < Date.parse(s.generatedAt) ||
		!pending(s, at)?.length
	)
		return;
	const request = requests[0];
	if (
		request.id !== expected.id ||
		request.revision !== expected.revision ||
		(request.risk === "high" && verified !== true)
	)
		return;
	return {
		id: request.id,
		revision: request.revision,
		choice: selectedChoice,
		actor: "デモ担当",
		time: when.toISOString(),
	};
}

/** Use only inside a state updater; the first decision for a revision wins. */
export function rememberMockDecision(
	previous: Decision | undefined,
	candidate: Decision,
) {
	if (previous?.id === candidate.id && previous.revision === candidate.revision)
		return previous;
	return candidate;
}

/** Elapsed fixture time advances with either clock, never backwards. */
export function elapsedMockTime(
	start: number,
	wallElapsed: number,
	monotonicElapsed: number,
	previous = start,
) {
	return Math.max(previous, start + Math.max(0, wallElapsed, monotonicElapsed));
}

/** One clock per Lab scenario, including when its visual style is replaced. */
export function makeMockClock(
	start: number,
	wall: () => number,
	monotonic: () => number,
) {
	const wallStart = wall();
	const monotonicStart = monotonic();
	let latest = start;
	return () => {
		latest = elapsedMockTime(
			start,
			wall() - wallStart,
			monotonic() - monotonicStart,
			latest,
		);
		return latest;
	};
}

export function summarize(items: string[]) {
	return (
		items.slice(0, 2).join(" ・ ") +
			(items.length > 2 ? " ほか" + (items.length - 2) + "件" : "") || "なし"
	);
}
