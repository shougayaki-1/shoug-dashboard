import { type ComponentType, type ReactNode, useEffect, useState } from "react";
import { pending, type Snapshot } from "./domain.ts";
import { fixture, type Scenario } from "./fixtures.ts";
import { defaults, displayAt } from "./schedule.ts";
import "./kiosk.css";

type Link = "online" | "offline" | "recovering";
function useDisplay() {
	const [started] = useState(() => new Date());
	const [now, tick] = useState(started);
	const [reduced, reduce] = useState(
		() => matchMedia("(prefers-reduced-motion: reduce)").matches,
	);
	const [link, setLink] = useState<Link>(() =>
		navigator.onLine ? "online" : "offline",
	);
	const [last, setLast] = useState<Date | null>(null);
	useEffect(() => {
		const motion = matchMedia("(prefers-reduced-motion: reduce)");
		const updateMotion = () => reduce(motion.matches);
		let timer: number;
		let retry: number | undefined;
		let failures = 0;
		let connected = navigator.onLine;
		function refresh() {
			window.clearTimeout(timer);
			const date = new Date();
			tick(date);
			if (!navigator.onLine) disconnect();
			else if (connected) {
				if (displayAt(date).phase !== "blank" && !document.hidden)
					setLast(date);
			} else reconnect();
			timer = window.setTimeout(refresh, 60000 - (date.getTime() % 60000));
		}
		function disconnect() {
			window.clearTimeout(retry);
			retry = undefined;
			connected = false;
			setLink("offline");
		}
		function reconnect() {
			if (connected || !navigator.onLine || retry !== undefined) return;
			setLink("recovering");
			// Only re-read the bundled fixture. Network adapters are outside Phase 01.
			retry = window.setTimeout(
				() => {
					if (!navigator.onLine) {
						disconnect();
						return;
					}
					retry = undefined;
					connected = true;
					failures = 0;
					setLink("online");
					refresh();
				},
				Math.min(1000 * 2 ** failures++, 30000),
			);
		}
		motion.addEventListener("change", updateMotion);
		window.addEventListener("pageshow", refresh);
		window.addEventListener("offline", disconnect);
		window.addEventListener("online", reconnect);
		document.addEventListener("visibilitychange", refresh);
		refresh();
		return () => {
			window.clearTimeout(timer);
			window.clearTimeout(retry);
			motion.removeEventListener("change", updateMotion);
			window.removeEventListener("pageshow", refresh);
			window.removeEventListener("offline", disconnect);
			window.removeEventListener("online", reconnect);
			document.removeEventListener("visibilitychange", refresh);
		};
	}, []);
	return { now, started, reduced, link, last };
}

export function Kiosk({
	View,
	mode,
}: {
	View: ComponentType<{ snapshot: Snapshot; approval: ReactNode }>;
	mode: Scenario;
}) {
	const { now, started, reduced, link, last } = useDisplay();
	const { phase, x, y, clock } = displayAt(now, {
		...defaults,
		drift: !reduced,
	});
	if (phase === "blank")
		return (
			<main
				className="kiosk"
				data-phase={phase}
				data-link={link}
				aria-label="消灯中 ・ 07:00 JST に再開"
			/>
		);
	const s = fixture(mode);
	// Keep a fixed lifetime per synthetic request across ticks and reconnects.
	const offset = started.getTime() - Date.parse(s.generatedAt);
	for (const request of s.dev.approvals.value ?? []) {
		request.expiresAt = new Date(
			Date.parse(request.expiresAt) + offset,
		).toISOString();
	}
	const incident = s.infra.health.severity === "critical";
	s.generatedAt = now.toISOString();
	s.life.clock.value = clock;
	const count = pending(s)?.length;
	const offline = link !== "online";
	if (offline) {
		for (const group of [s.life, s.dev, s.media, s.infra]) {
			for (const fact of Object.values(group)) {
				if (fact !== s.life.clock) {
					fact.status = "unavailable";
					fact.value = null;
					fact.severity = "unknown";
				}
			}
		}
	}
	const stamp = last ? displayAt(last).clock : "なし";
	return (
		<div className="kiosk" data-phase={phase} data-link={link}>
			<div className="screen" style={{ translate: x + "px " + y + "px" }}>
				<div className="ribbon">
					<b>デモデータ</b>
					<span>{phase === "dim" ? "減光中　23:00 消灯" : "JST"}</span>
					{offline ? (
						<strong>
							{link === "offline" ? "オフライン" : "再接続中"} ・
							更新停止　最終表示 {stamp}
							{incident && last ? "　直前に障害" : ""}
						</strong>
					) : (
						<span>合成データ ・ 閲覧専用</span>
					)}
				</div>
				<div className="stage">
					<View
						snapshot={s}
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
