import { type Fact, type Snapshot, snapshot } from "./domain.ts";
export const scenarios = {
	normal: "通常",
	busy: "AI 稼働",
	approval: "承認待ち",
	rendering: "レンダリング",
	incident: "障害",
	night: "夜間",
	unavailable: "取得不可",
	stale: "更新停止",
	overflow: "大量",
	expired: "期限切れ",
	superseded: "変更済み",
	recorded: "決定済み",
};
export type Scenario = keyof typeof scenarios;
export function fixture(mode: Scenario): Snapshot {
	const night = mode === "night";
	const now = night ? "2026-01-12T13:00:00Z" : "2026-01-12T01:00:00Z";
	const f = <T>(
		value: T,
		severity: Fact<T>["severity"] = "normal",
	): Fact<T> => ({
		value,
		status: "mock",
		severity,
		source: "Demo",
		provenance: "measured",
		observedAt: now,
		lastSuccessfulAt: now,
	});
	const rendering = mode === "rendering";
	const incident = mode === "incident";
	const state =
		mode === "expired" || mode === "superseded" || mode === "recorded"
			? mode
			: "pending";
	const request = {
		id: "sample",
		revision: "v1",
		scope: "プレビュー",
		source: "Demo",
		environment: "検証",
		summary: "差分の確認",
		evidence: "合成テスト",
		risk: "high",
		expiresAt:
			mode === "expired" ? "2026-01-12T00:00:00Z" : "2026-01-13T00:00:00Z",
		state,
		execution: mode === "recorded" ? "failure" : "unknown",
	} as const;
	const show =
		state !== "pending" || mode === "approval" || mode === "overflow";
	const s: Snapshot = {
		schemaVersion: 1,
		generatedAt: now,
		demo: true,
		locale: "ja-JP",
		timezone: "Asia/Tokyo",
		life: {
			clock: f(night ? "1月12日 月 22:00" : "1月12日 月 10:00"),
			weather: f("晴れ　12°C"),
			forecast: f("12時 14°C　週内 6〜16°C"),
			schedule: f("今日 14時 打合せ ／ 明日 休み"),
			events: f("1月16日　試写会"),
			tasks: f(
				mode === "overflow"
					? Array.from({ length: 103 }, (_, i) => "素材 " + (i + 1))
					: ["台本確認", "撮影準備"],
			),
		},
		dev: {
			agent: f(mode === "busy" ? "Dots　テスト実行中" : "Dots　待機"),
			approvals: f(show ? [request] : [], show ? "warning" : "normal"),
			project: {
				...f({
					milestone: "設計",
					custom: {
						numerator: 3,
						denominator: 5,
						unit: "件",
						scope: "画面",
						evidence: "合成報告",
						timestamp: now,
					},
				}),
				provenance: "self-report",
			},
			github: f("Issue 4　PR 2"),
			ci: incident ? f("CI 失敗", "critical") : f("CI 成功　配備なし"),
			usage: f("残り 80 / 100 回"),
		},
		media: {
			render: f(rendering ? "68%　残り 12分" : "待機"),
			queue: f("完了 3　確認待ち 1"),
			preview: f<"landscape">("landscape"),
			stage: f<NonNullable<Snapshot["media"]["stage"]["value"]>>(
				rendering ? "レンダリング" : "制作",
			),
		},
		infra: {
			hosts: f("Mac・Windows 接続中"),
			load: f(night ? "2% ／ 0% ／ 18%" : "23% ／ 8% ／ 42%"),
			storage: f("空き 2.4 TB"),
			models: f(night ? "停止" : "モデル A"),
			health: f(
				incident ? "サイト応答なし" : "応答あり",
				incident ? "critical" : "normal",
			),
		},
	};
	if (mode === "stale")
		Object.assign(s.infra.health, {
			status: "stale",
			observedAt: "2026-01-11T23:00:00Z",
			lastSuccessfulAt: "2026-01-11T23:00:00Z",
		});
	if (mode === "unavailable")
		Object.assign(s.infra.health, {
			status: "unavailable",
			severity: "unknown",
			value: null,
			lastSuccessfulAt: null,
		});
	return snapshot.parse(s);
}
