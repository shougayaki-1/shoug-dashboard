import { type Fact, type Snapshot, statusOf, summarize } from "../../domain.ts";
import "./material.css";

function show<T>(fact: Fact<T>, format?: (value: T) => React.ReactNode) {
	const status = statusOf(fact);
	if (fact.status === "stale")
		return (
			<em>
				更新停止{" "}
				{fact.lastSuccessfulAt &&
					new Date(fact.lastSuccessfulAt).toLocaleTimeString("ja-JP", {
						timeZone: "Asia/Tokyo",
						hour: "2-digit",
						minute: "2-digit",
					})}
			</em>
		);
	if (
		fact.value === null ||
		fact.severity === "unknown" ||
		fact.status === "unavailable" ||
		fact.status === "error"
	)
		return <em>{status}</em>;
	return (
		<>
			{status && <em>{status} </em>}
			{format ? format(fact.value) : String(fact.value)}
		</>
	);
}

function Landscape() {
	return (
		<svg
			role="img"
			aria-label="最新プレビュー・山と湖の合成風景"
			viewBox="0 0 400 220"
			preserveAspectRatio="xMidYMid slice"
		>
			<title>合成風景</title>
			<rect width="400" height="220" fill="#c99bdc" />
			<circle cx="270" cy="90" r="64" fill="#ffe7ac" />
			<path
				d="M0 90L80 30 180 120 230 80 300 130 400 60V220H0Z"
				fill="#966fbc"
			/>
			<path d="M0 70Q120 90 190 160Q340 80 400 110V220H0Z" fill="#534692" />
			<path d="M0 150H400V220H0Z" fill="#6c6ec2" />
			<path
				d="M220 155h100l-60 4 38 4-50 2 32 6-20 2 8 4-36-5 12-5-40-5 38-3Z"
				fill="#ffdcaa"
			/>
			<path
				d="M0 134Q80 140 165 176L0 200ZM400 142L288 194 120 220H400Z"
				fill="#302947"
			/>
		</svg>
	);
}

export default function MaterialDashboard({
	snapshot: s,
	approval,
	hidden,
}: {
	snapshot: Snapshot;
	approval: React.ReactNode;
	hidden?: ReadonlySet<string>;
}) {
	const { life: l, dev: d, media: m, infra: i } = s;
	const hour = (new Date(s.generatedAt).getUTCHours() + 9) % 24;
	return (
		<div className="mdLab" data-night={hour >= 19 || hour < 7}>
			<section className="mdDay" aria-label="生活と予定">
				<div className="mdClock">
					{show(l.clock, (v) => {
						const last = v.lastIndexOf(" ");
						if (last < 0) return v;
						return (
							<>
								<div>{v.slice(0, last)}</div>
								<strong>{v.slice(last + 1)}</strong>
							</>
						);
					})}
					<div className="mdWeather">{show(l.weather)}</div>
					{!hidden?.has("forecast") && <div>{show(l.forecast)}</div>}
				</div>
				<div className="mdLine">
					<small>スケジュール</small>
					{show(l.schedule)}
				</div>
				{!hidden?.has("events") && (
					<div className="mdLine">
						<small>大切な予定</small>
						{show(l.events)}
					</div>
				)}
				{!hidden?.has("tasks") && (
					<div className="mdLine">
						<small>未完了タスク</small>
						{show(l.tasks, summarize)}
					</div>
				)}
			</section>
			<section className="mdDev">
				<h2>AI と開発</h2>
				<div className="mdCluster">
					<div
						className="mdAgent"
						data-active={
							!statusOf(d.agent) && d.agent.value?.includes("実行中")
						}
					>
						{show(d.agent)}
					</div>
					<div className="mdAction">{approval}</div>
				</div>
				<div className="mdLine">
					<small>
						プロジェクト ・{" "}
						{d.project.provenance === "self-report" ? "自己申告" : "計測"}
					</small>
					{show(d.project, (p) => (
						<>
							{p.milestone}{" "}
							{p.custom && (
								<b>
									{p.custom.scope} {p.custom.numerator}/{p.custom.denominator}
									{p.custom.unit}
								</b>
							)}
						</>
					))}
				</div>
				{!hidden?.has("github") && (
					<div className="mdPair">
						<small>GitHub</small>
						{show(d.github)}
					</div>
				)}
				{!hidden?.has("ci") && (
					<div className="mdPair">
						<small>CI/CD</small>
						{show(d.ci)}
					</div>
				)}
				{!hidden?.has("usage") && (
					<div className="mdPair">
						<small>AI 利用枠</small>
						{show(d.usage)}
					</div>
				)}
			</section>
			<section className="mdMedia">
				<h2>映像制作</h2>
				{!hidden?.has("preview") && (
					<div className="mdPreview">
						{show(m.preview, () => (
							<Landscape />
						))}
					</div>
				)}
				<div
					className="mdRender"
					data-active={
						!statusOf(m.render) &&
						!statusOf(m.stage) &&
						m.stage.value === "レンダリング"
					}
				>
					<small>レンダリング</small>
					{show(m.render)}
				</div>
				<div className="mdPair">
					<small>工程</small>
					{show(m.stage)}
				</div>
				<div className="mdPair">
					<small>キュー</small>
					{show(m.queue)}
				</div>
			</section>
			<section className="mdDevices" aria-label="インフラ">
				<div>
					<small>端末</small>
					{show(i.hosts)}
				</div>
				{!hidden?.has("load") && (
					<div>
						<small>CPU ／ GPU ／ RAM</small>
						{show(i.load)}
					</div>
				)}
				{!hidden?.has("storage") && (
					<div>
						<small>NAS</small>
						{show(i.storage)}
					</div>
				)}
				{!hidden?.has("models") && (
					<div>
						<small>Ollama</small>
						{show(i.models)}
					</div>
				)}
				<div className={statusOf(i.health) ? "mdAlert" : ""}>
					<small>Web</small>
					{show(i.health)}
				</div>
			</section>
		</div>
	);
}
