import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { z } from "zod";
import { hiddenSchema, type ModuleId } from "./modules.ts";
import { Options } from "./Options.tsx";
import { type DisplayConfig, defaults } from "./schedule.ts";
import "./settings.css";

const storageKey = "shoug.device.v1";
export type Preferences = {
	style: string;
	distance: "near" | "far";
	hidden: ModuleId[];
	source: "bundled" | "loopback";
	schedule: DisplayConfig;
};
function initial(styles: string[]): Preferences {
	return {
		distance: "near",
		hidden: [],
		style: styles.includes("microsoft")
			? "microsoft"
			: (styles.at(-1) ?? "基盤"),
		source: "bundled",
		schedule: defaults,
	};
}
export function localAllowed() {
	return (
		location.protocol === "http:" &&
		["127.0.0.1", "localhost"].includes(location.hostname)
	);
}
const minute = z.int().min(0).max(1439);
const schema = z.strictObject({
	distance: z.enum(["near", "far"]).default("near"),
	hidden: hiddenSchema,
	style: z.string(),
	source: z.enum(["bundled", "loopback"]),
	schedule: z
		.strictObject({
			dayMinute: minute,
			dimMinute: minute,
			blankMinute: minute,
			drift: z.boolean(),
		})
		.refine((s) => s.dayMinute < s.dimMinute && s.dimMinute < s.blankMinute),
});

export { schema as preferencesSchema };

export function loadPreferences(styles: string[]): Preferences {
	try {
		const result = schema.safeParse(
			JSON.parse(localStorage.getItem(storageKey) ?? "null"),
		);
		if (
			result.success &&
			styles.includes(result.data.style) &&
			(result.data.source === "bundled" || localAllowed())
		)
			return result.data;
	} catch {
		// Storage may be blocked or contain an incomplete write.
	}
	return initial(styles);
}
function environment() {
	return {
		width: window.innerWidth,
		height: window.innerHeight,
		dpr: window.devicePixelRatio,
		online: navigator.onLine,
		reduced: matchMedia("(prefers-reduced-motion: reduce)").matches,
	};
}
function Diagnostics() {
	const [info, set] = useState(environment);
	useEffect(() => {
		const motion = matchMedia("(prefers-reduced-motion: reduce)");
		const refresh = () => set(environment());
		const events = ["resize", "online", "offline"];
		for (const event of events) window.addEventListener(event, refresh);
		motion.addEventListener("change", refresh);
		return () => {
			for (const event of events) window.removeEventListener(event, refresh);
			motion.removeEventListener("change", refresh);
		};
	}, []);
	return (
		<div className="device-readout">
			<div>
				表示領域
				<strong>
					{info.width} × {info.height} CSS px
				</strong>
			</div>
			<div>
				画素比<strong>DPR {info.dpr.toFixed(2)}</strong>
			</div>
			<div>
				ブラウザ<strong>{info.online ? "オンライン" : "オフライン"}</strong>
			</div>
			<div>
				動きの軽減<strong>{info.reduced ? "オン" : "オフ"}</strong>
			</div>
		</div>
	);
}
const times = [
	["dayMinute", "表示開始"],
	["dimMinute", "減光開始"],
	["blankMinute", "黒画面"],
] as const;
function format(m: number) {
	return Number.isFinite(m)
		? [Math.floor(m / 60), m % 60]
				.map((n) => String(n).padStart(2, "0"))
				.join(":")
		: "";
}
export function Settings({
	value,
	styles,
	onSave,
}: {
	value: Preferences;
	styles: string[];
	onSave: (p: Preferences) => void;
}) {
	const modal = useRef<HTMLDialogElement>(null);
	const [draft, set] = useState(value);
	const [error, report] = useState("");
	const [options, showOptions] = useState(false);
	const [open, toggle] = useState(false);
	useEffect(() => {
		if (open) modal.current?.showModal();
	}, [open]);
	const { schedule } = draft;
	return (
		<>
			<button
				type="button"
				onClick={() => {
					set(value);
					showOptions(false);
					report("");
					toggle(true);
				}}
			>
				端末設定
			</button>
			{createPortal(
				<dialog
					ref={modal}
					className="device-settings"
					aria-labelledby="device-title"
					onClose={() => toggle(false)}
				>
					{open && (
						<form
							onSubmit={(e) => {
								e.preventDefault();
								const result = schema.safeParse(draft);
								if (!result.success) {
									showOptions(false);
									report(
										"表示開始、減光開始、黒画面の順に、同じ日の時刻を指定してください。",
									);
									return;
								}
								if (
									!styles.includes(result.data.style) ||
									(result.data.source === "loopback" && !localAllowed())
								) {
									report("この環境で利用できる設定を選んでください。");
									return;
								}
								if (
									(e.nativeEvent as SubmitEvent).submitter?.getAttribute(
										"value",
									) === "persist"
								) {
									try {
										localStorage.setItem(
											storageKey,
											JSON.stringify(result.data),
										);
									} catch {
										report(
											"保存できませんでした。「この画面だけに適用」で一時的に使えます。",
										);
										return;
									}
								}
								onSave(result.data);
								modal.current?.close();
							}}
						>
							<div className="setting-nav">
								<h2 id="device-title">端末設定</h2>
								<button
									type="button"
									aria-pressed={!options}
									onClick={() => showOptions(false)}
								>
									接続と時間
								</button>
								<button
									type="button"
									aria-pressed={options}
									onClick={() => showOptions(true)}
								>
									距離と表示項目
								</button>
							</div>
							{options ? (
								<Options draft={draft} set={set} />
							) : (
								<>
									<Diagnostics />
									<div className="device-fields">
										<label>
											初期デザイン
											<select
												value={draft.style}
												onChange={(e) =>
													set({ ...draft, style: e.target.value })
												}
											>
												{styles.map((style) => (
													<option key={style}>{style}</option>
												))}
											</select>
										</label>
										<label>
											データ源
											<select
												value={draft.source}
												onChange={(e) =>
													set({
														...draft,
														source:
															e.target.value === "loopback"
																? "loopback"
																: "bundled",
													})
												}
											>
												<option value="bundled">同梱デモ</option>
												<option value="loopback" disabled={!localAllowed()}>
													ローカル接続
												</option>
											</select>
										</label>
									</div>
									<p>
										{localAllowed()
											? "常時表示で使うデータ源です。ローカル接続はこの端末内の合成データのみを読み取ります。"
											: "ローカル接続は localhost または 127.0.0.1 の HTTP 版で利用できます。"}
									</p>
									<fieldset>
										<legend>常時表示の時間帯（JST）</legend>
										<div className="device-fields">
											{times.map(([key, title]) => (
												<label key={key}>
													{title}
													<input
														required
														type="time"
														step={60}
														value={format(schedule[key])}
														onChange={(e) => {
															report("");
															set({
																...draft,
																schedule: {
																	...schedule,
																	[key]: e.target.valueAsNumber / 60000,
																},
															});
														}}
													/>
												</label>
											))}
										</div>
										<label className="device-drift">
											<input
												type="checkbox"
												checked={schedule.drift}
												onChange={(e) =>
													set({
														...draft,
														schedule: { ...schedule, drift: e.target.checked },
													})
												}
											/>
											微小移動
										</label>
										<p>
											5 分ごとに最大 2 px
											移動します。端末で動きの軽減がオンの場合は停止します。
										</p>
										<p>
											輝度は端末で 35%
											を目安に調整してください。黒画面でも端末の電源設定は変わりません。
										</p>
									</fieldset>
								</>
							)}
							{error && <p role="alert">{error}</p>}
							<footer>
								<button
									type="button"
									onClick={() => {
										set(initial(styles));
										report("");
									}}
								>
									初期値に戻す
								</button>
								<button type="button" onClick={() => modal.current?.close()}>
									キャンセル
								</button>
								<button type="submit" value="session">
									この画面だけに適用
								</button>
								<button type="submit" value="persist">
									この端末に保存
								</button>
							</footer>
						</form>
					)}
				</dialog>,
				document.body,
			)}
		</>
	);
}
