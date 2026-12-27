import { focused, type ModuleId, modules, modulesKeys } from "./modules.ts";
import type { Preferences } from "./Settings.tsx";

const groups: [string, ModuleId[]][] = [
	["生活と予定", ["forecast", "events", "tasks"]],
	["AI と開発", ["github", "ci", "usage"]],
	["映像制作", ["preview"]],
	["インフラ", ["load", "storage", "models"]],
];
export function Options({
	draft,
	set,
}: {
	draft: Preferences;
	set: (p: Preferences) => void;
}) {
	const hidden = new Set(draft.hidden);
	const presets: [string, ModuleId[]][] = [
		["すべて", []],
		["要点", focused],
		["最小限", modulesKeys()],
	];
	return (
		<div className="display-options">
			<fieldset>
				<legend>見る距離</legend>
				<div className="choices-grid">
					{(["near", "far"] as const).map((d) => (
						<button
							key={d}
							type="button"
							aria-pressed={draft.distance === d}
							onClick={() => set({ ...draft, distance: d })}
						>
							{d === "near" ? "手元 ・ 約 1 m" : "離れて ・ 約 2 m"}
						</button>
					))}
				</div>
			</fieldset>
			<fieldset>
				<legend>情報量　{21 - hidden.size} / 21 項目</legend>
				<div className="choices-grid">
					{presets.map(([name, keys]) => (
						<button
							type="button"
							key={name}
							aria-pressed={
								keys.length === hidden.size && keys.every((k) => hidden.has(k))
							}
							onClick={() => set({ ...draft, hidden: keys })}
						>
							{name}　{21 - keys.length}
						</button>
					))}
				</div>
			</fieldset>
			<div className="module-list">
				{groups.map(([group, keys]) => (
					<div key={group}>
						<b>{group}</b>
						{keys.map((key) => (
							<label key={key}>
								<input
									type="checkbox"
									checked={!hidden.has(key)}
									onChange={(e) => {
										if (e.target.checked) hidden.delete(key);
										else hidden.add(key);
										set({ ...draft, hidden: [...hidden] });
									}}
								/>
								{modules[key]}
							</label>
						))}
					</div>
				))}
			</div>
			<p>
				承認待ちと Web
				障害は常に表示。非表示の項目も警告・障害・取得エラー時は再表示します。
			</p>
			<p>
				距離は文字サイズの目安です。非表示にしても合成データの取得は続きます。
			</p>
		</div>
	);
}
