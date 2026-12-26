import type { ComponentType, ReactNode } from "react";
import { pending, type Snapshot } from "./domain.ts";
import { fixture, type Scenario } from "./fixtures.ts";
import { effectiveHidden } from "./modules.ts";
import type { Preferences } from "./Settings.tsx";
import { displayAt } from "./schedule.ts";
import { useDisplay } from "./useDisplay.ts";
import "./kiosk.css";

export function Kiosk({
	View,
	mode,
	preferences,
}: {
	View: ComponentType<{
		snapshot: Snapshot;
		hidden?: ReadonlySet<string>;
		approval: ReactNode;
	}>;
	mode: Scenario;
	preferences: Preferences;
}) {
	const { source, schedule } = preferences;
	const { now, reduced, link, last, data, incident, delay } = useDisplay(
		mode,
		source,
		schedule,
	);
	const { phase, x, y, clock } = displayAt(now, {
		...schedule,
		drift: schedule.drift && !reduced,
	});
	if (phase === "blank")
		return (
			<main
				className="kiosk"
				data-phase={phase}
				data-link={link}
				aria-label="消灯中"
			/>
		);
	const sample = data ?? fixture(mode);
	const s = {
		...sample,
		generatedAt: now.toISOString(),
		life: { ...sample.life, clock: { ...sample.life.clock, value: clock } },
	};
	const count = data ? pending(s)?.length : undefined;
	const offline = !data;
	if (offline) {
		for (const group of [s.life, s.dev, s.media, s.infra])
			for (const fact of Object.values(group)) {
				if (fact !== s.life.clock) {
					fact.status = "unavailable";
					fact.value = null;
					fact.severity = "unknown";
				}
			}
	}
	const issues = [s.life, s.dev, s.media, s.infra]
		.flatMap((group) => Object.values(group))
		.filter(
			(f) =>
				f.status === "error" ||
				f.status === "unavailable" ||
				f.status === "stale" ||
				f.value === null ||
				f.severity === "unknown",
		).length;
	const stamp = last ? displayAt(last).clock : "なし";
	return (
		<div className="kiosk" data-phase={phase} data-link={link}>
			<div className="screen" style={{ translate: x + "px " + y + "px" }}>
				<div className="ribbon">
					<b>デモデータ</b>
					<span>{phase === "dim" ? "減光中 ・ JST" : "JST"}</span>
					{data && issues > 0 && <strong>欠測・更新停止 {issues}件</strong>}
					{offline ? (
						<strong>
							{link === "offline"
								? "オフライン"
								: link === "error"
									? "取得失敗 ・ " + delay + "秒後に再試行"
									: link === "recovering"
										? "再接続中"
										: "読込中"}{" "}
							・ 更新停止　最終表示 {stamp}
							{incident && last ? "　直前に障害" : ""}
						</strong>
					) : (
						<span>
							{source === "loopback" ? "ローカル接続" : "同梱デモ"}　 ・{" "}
							{stamp.slice(-5)} 更新 ・ 閲覧専用
						</span>
					)}
				</div>
				<div className="stage" data-distance={preferences.distance}>
					<View
						snapshot={s}
						hidden={effectiveHidden(s, preferences.hidden)}
						approval={
							<strong className={count && !offline ? "attention" : undefined}>
								{offline || count === undefined
									? "承認状況 不明"
									: "承認待ち " + count + "件"}
							</strong>
						}
					/>
				</div>
			</div>
		</div>
	);
}
