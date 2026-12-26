import { type ComponentType, type ReactNode, useState } from "react";
import { Approval, type Decision } from "./Approval.tsx";
import type { Snapshot } from "./domain.ts";
import { fixture, type Scenario, scenarios } from "./fixtures.ts";
import { Inspector } from "./Inspector.tsx";
import "./lab.css";

type View = ComponentType<{ snapshot: Snapshot; approval: ReactNode }>;
const views = new Map<string, View>([["基盤", Inspector]]);
for (const [path, module] of Object.entries(
	import.meta.glob<{ default: View }>("./styles/*/index.tsx", { eager: true }),
))
	views.set(path.split("/")[2], module.default);
export function Lab() {
	const [style, change] = useState(
		views.has("microsoft")
			? "microsoft"
			: (Array.from(views.keys()).at(-1) ?? "基盤"),
	);
	const [mode, set] = useState<Scenario>("normal");
	const [decision, record] = useState<Decision>();
	const View = views.get(style) ?? Inspector;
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
						set(e.target.value as Scenario);
						record(undefined);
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
					onClick={() => record(undefined)}
				>
					模擬決定をリセット
				</button>
			</header>
			<div className="stage">
				<View
					snapshot={s}
					approval={
						<Approval
							key={mode}
							snapshot={s}
							decision={decision}
							record={record}
						/>
					}
				/>
			</div>
		</>
	);
}
