import { type ComponentType, type ReactNode, useState } from "react";
import { Approval } from "./Approval.tsx";
import {
	type Decision,
	makeMockClock,
	rememberMockDecision,
	type Snapshot,
} from "./domain.ts";
import { fixture, type Scenario, scenarios } from "./fixtures.ts";
import { Inspector } from "./Inspector.tsx";
import { Kiosk } from "./Kiosk.tsx";
import { effectiveHidden } from "./modules.ts";
import {
	loadPreferences,
	localAllowed,
	type Preferences,
	preferencesSchema,
	Settings,
} from "./Settings.tsx";
import "./lab.css";

type View = ComponentType<{
	snapshot: Snapshot;
	hidden?: ReadonlySet<string>;
	approval: ReactNode;
}>;
const views = new Map<string, View>([["基盤", Inspector]]);
for (const [path, module] of Object.entries(
	import.meta.glob<{ default: View }>("./styles/*/index.tsx", { eager: true }),
))
	views.set(path.split("/")[2], module.default);

const styles = [...views.keys()];
function load() {
	const params = new URLSearchParams(location.hash.slice(1));
	if (
		new URLSearchParams(location.search).get("kiosk") === "1" &&
		params.has("session")
	) {
		try {
			const p = preferencesSchema.parse(
				JSON.parse(params.get("session") ?? ""),
			);
			if (
				styles.includes(p.style) &&
				(p.source === "bundled" || localAllowed())
			)
				return p;
		} catch {
			/* ignore incomplete session */
		}
	}
	return loadPreferences(styles);
}

function scenarioClock(mode: Scenario) {
	return makeMockClock(Date.parse(fixture(mode).generatedAt), Date.now, () =>
		performance.now(),
	);
}

export function Lab() {
	const [preferences, save] = useState<Preferences>(load);
	const [style, change] = useState(preferences.style);
	const [{ mode, decision, clock }, setSession] = useState<{
		mode: Scenario;
		decision?: Decision;
		clock: () => number;
	}>(() => ({ mode: "normal", clock: scenarioClock("normal") }));
	const View = views.get(style) ?? Inspector;
	const params = new URLSearchParams(location.search);
	if (params.get("kiosk") === "1") {
		const scenario = params.get("scenario") ?? "";
		return (
			<Kiosk
				preferences={preferences}
				View={views.get(params.get("style") ?? "") ?? View}
				mode={
					Object.hasOwn(scenarios, scenario) ? (scenario as Scenario) : "normal"
				}
			/>
		);
	}
	const s = fixture(mode);
	return (
		<>
			<header className="toolbar">
				<b>デモデータ</b>
				<span>UI Design Lab　/　JST 固定</span>
				<select
					aria-label="スタイル"
					value={style}
					onChange={(e) => change(e.target.value)}
				>
					{Array.from(views.keys()).map((k) => (
						<option key={k}>{k}</option>
					))}
				</select>
				<select
					aria-label="シナリオ"
					value={mode}
					onChange={(e) => {
						const mode = e.target.value as Scenario;
						setSession({ mode, clock: scenarioClock(mode) });
					}}
				>
					{Object.entries(scenarios).map(([k, v]) => (
						<option key={k} value={k}>
							{v}
						</option>
					))}
				</select>
				<button
					type="button"
					disabled={!decision}
					onClick={() => setSession((old) => ({ ...old, decision: undefined }))}
				>
					模擬決定をリセット
				</button>
				<Settings
					value={{ ...preferences, style }}
					styles={styles}
					onSave={(p) => {
						save(p);
						change(p.style);
					}}
				/>
				<a
					title="閲覧専用 ・ 端末設定の時間帯で表示"
					href={
						"?" +
						new URLSearchParams({
							kiosk: "1",
							style,
							scenario: mode,
						}) +
						(JSON.stringify(loadPreferences(styles)) ===
						JSON.stringify(preferences)
							? ""
							: "#" +
								new URLSearchParams({ session: JSON.stringify(preferences) }))
					}
				>
					常時表示
				</a>
			</header>
			<div className="stage" data-distance={preferences.distance}>
				<View
					snapshot={s}
					hidden={effectiveHidden(s, preferences.hidden)}
					approval={
						<Approval
							key={mode}
							snapshot={s}
							decision={decision}
							clock={clock}
							record={(candidate) =>
								setSession((old) => {
									if (old.mode !== mode || old.clock !== clock) return old;
									const next = rememberMockDecision(old.decision, candidate);
									return next === old.decision
										? old
										: { ...old, decision: next };
								})
							}
						/>
					}
				/>
			</div>
		</>
	);
}
