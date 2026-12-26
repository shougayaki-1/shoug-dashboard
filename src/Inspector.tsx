import { type Fact, type Snapshot, statusOf, summarize } from "./domain.ts";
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
export function Inspector({
	snapshot: s,
	approval,
}: {
	snapshot: Snapshot;
	approval: React.ReactNode;
}) {
	const { life: l, dev: d, media: m, infra: i } = s;
	return (
		<main className="inspector">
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
				<Row label="承認待ち" item={d.approvals} format={() => approval} />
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
