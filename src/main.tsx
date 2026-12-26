import { useState } from "react";
import { createRoot } from "react-dom/client";
import { type Fact, pending, statusOf, summarize } from "./domain.ts";
import { fixture, type Scenario, scenarios } from "./fixtures.ts";
import "./style.css";

function Row<T>({
	label,
	item,
	format,
}: {
	label: string;
	item: Fact<T>;
	format?: (v: T) => React.ReactNode;
}) {
	const status = statusOf(item);
	return (
		<div className="row">
			<span>{label}</span>
			<strong>
				{status && <em>{status} </em>}
				{item.status === "stale"
					? item.lastSuccessfulAt?.slice(11, 16) + " UTC 時点"
					: item.value !== null &&
							["mock", "fresh"].includes(item.status) &&
							item.severity !== "unknown"
						? format
							? format(item.value)
							: String(item.value)
						: null}
			</strong>
		</div>
	);
}
function App() {
	const [mode, set] = useState<Scenario>("normal");
	const s = fixture(mode);
	const { life: l, dev: d, media: m, infra: i } = s;
	return (
		<main>
			<header>
				<b>デモデータ</b>
				<h1>概要</h1>
				<small>固定スナップショット ・ JST</small>
				<select
					aria-label="シナリオ"
					value={mode}
					onChange={(e) => set(e.target.value as Scenario)}
				>
					{Object.entries(scenarios).map(([key, v]) => (
						<option key={key} value={key}>
							{v}
						</option>
					))}
				</select>
			</header>
			<section>
				<h2>生活と予定</h2>
				<Row label="日時" item={l.clock} />
				<Row label="天気" item={l.weather} />
				<Row label="予報" item={l.forecast} />
				<Row label="予定" item={l.schedule} />
				<Row label="重要" item={l.events} />
				<Row label="未完了" item={l.tasks} format={summarize} />
			</section>
			<section>
				<h2>AI と開発</h2>
				<Row label="作業" item={d.agent} />
				<Row
					label="承認待ち"
					item={d.approvals}
					format={(a) => {
						const r = a[0];
						return (
							pending(s)?.length +
							"件 " +
							(r
								? {
										pending:
											Date.parse(r.expiresAt) <= Date.parse(s.generatedAt)
												? "期限切れ"
												: r.risk === "high"
													? "高リスク"
													: "低リスク",
										expired: "期限切れ",
										superseded: "変更済み",
										recorded:
											"決定済み・" +
											{
												pending: "実行待ち",
												success: "実行成功",
												failure: "実行失敗",
												unknown: "結果不明",
											}[r.execution],
									}[r.state]
								: "")
						);
					}}
				/>
				<Row
					label="進捗"
					item={d.project}
					format={(p) =>
						p.milestone +
						(d.project.provenance === "self-report"
							? "（自己申告）"
							: "（計測）") +
						(p.custom
							? p.custom.numerator + "/" + p.custom.denominator + p.custom.unit
							: "")
					}
				/>
				<Row label="GitHub" item={d.github} />
				<Row label="CI/CD" item={d.ci} />
				<Row label="AI 利用" item={d.usage} />
			</section>
			<section>
				<h2>映像制作</h2>
				<Row label="出力" item={m.render} />
				<Row label="キュー" item={m.queue} />
				<Row label="工程" item={m.stage} />
				<Row
					label="プレビュー"
					item={m.preview}
					format={() => (
						<span className="scene" role="img" aria-label="合成風景" />
					)}
				/>
			</section>
			<section>
				<h2>インフラ</h2>
				<Row label="端末" item={i.hosts} />
				<Row label="CPU/GPU/RAM" item={i.load} />
				<Row label="NAS" item={i.storage} />
				<Row label="Ollama" item={i.models} />
				<Row label="Web" item={i.health} />
			</section>
		</main>
	);
}
const root = document.getElementById("root");
if (root) createRoot(root).render(<App />);
