import type { ReactNode } from "react";
import { type Fact, type Snapshot, statusOf, summarize } from "../../domain.ts";
import "./apple.css";

function read<T>(f: Fact<T>, render: (v: T) => ReactNode = String) {
	const status = statusOf(f);
	const current =
		(f.status === "mock" || f.status === "fresh") && f.severity !== "unknown";
	return (
		<>
			{status && <span className="ap-note">{status} </span>}
			{current && f.value !== null && render(f.value)}
			{f.status === "stale" &&
				f.lastSuccessfulAt &&
				` ${new Date(f.lastSuccessfulAt).toLocaleTimeString("ja-JP", { timeZone: "Asia/Tokyo", hour: "2-digit", minute: "2-digit" })} JST 時点`}
		</>
	);
}

function Coast() {
	return (
		<svg
			className="ap-coast"
			viewBox="0 0 400 240"
			role="img"
			aria-label="最新プレビュー・薄暮の海岸"
			preserveAspectRatio="xMidYMid slice"
		>
			<defs>
				<linearGradient id="ap-sky" x2="0" y2="1">
					<stop stopColor="#4862a3" />
					<stop offset=".42" stopColor="#fcafa2" />
					<stop offset=".61" stopColor="#ffd8a1" />
					<stop offset=".62" stopColor="#a59dbf" />
					<stop offset="1" stopColor="#30567e" />
				</linearGradient>
			</defs>
			<rect width="400" height="240" fill="url(#ap-sky)" />
			<circle cx="247" cy="111" r="24" fill="#ffe7bc" />
			<path
				d="M0 92L65 75 105 99 134 96 247 149H0ZM400 82L326 111 290 137 252 149H400Z"
				fill="#835f85"
			/>
			<path
				d="M217 154H274M234 159H265M207 166H259M225 176H279M237 187H257M222 198H247"
				stroke="#ffdeb6"
				strokeWidth="3"
				strokeLinecap="round"
			/>
			<path
				d="M0 74L103 107 139 137 211 158 0 170ZM400 110L330 155 295 168 400 170Z"
				fill="#3c406c"
			/>
			<path
				d="M0 131Q69 162 82 183L197 222 309 240H0ZM400 153L299 204 270 240H400Z"
				fill="#182b4c"
			/>
		</svg>
	);
}

export default function Apple({
	snapshot: s,
	approval,
	hidden,
}: {
	snapshot: Snapshot;
	approval: ReactNode;
	hidden?: ReadonlySet<string>;
}) {
	const { life: l, dev: d, media: m, infra: i } = s;
	const hour = (new Date(s.generatedAt).getUTCHours() + 9) % 24;
	return (
		<div className="ap-board" data-night={hour >= 21 || hour < 7}>
			<section aria-label="生活と予定" className="ap-day">
				<div className="ap-top">
					<div>
						{read(l.clock, (v) => (
							<>
								{v.slice(0, -5)}
								<div className="ap-time">{v.slice(-5)}</div>
							</>
						))}
					</div>
					<div className="ap-weather">
						<div>{read(l.weather)}</div>
						{!hidden?.has("forecast") && read(l.forecast)}
					</div>
				</div>
				<div className="ap-plan">
					<span>予定</span>
					{read(l.schedule)}
				</div>
				{!hidden?.has("events") && (
					<div className="ap-plan">
						<span>重要</span>
						{read(l.events)}
					</div>
				)}
				{!hidden?.has("tasks") && (
					<div className="ap-plan">
						<span>未完了</span>
						{read(l.tasks, summarize)}
					</div>
				)}
			</section>
			<section aria-label="AI と開発" className="ap-dev">
				<div className="ap-line">
					<div className="ap-title">AI と開発</div>
					{approval}
				</div>
				<div className="ap-agent">{read(d.agent)}</div>
				<div className="ap-line">
					<span>プロジェクト</span>
					<div>
						{read(d.project, (p) => (
							<>
								{p.milestone}
								{" · "}
								{p.custom &&
									`${p.custom.scope} ${p.custom.numerator}/${p.custom.denominator}${p.custom.unit}`}{" "}
								{d.project.provenance === "self-report" && "（自己申告）"}
							</>
						))}
					</div>
				</div>
				{!hidden?.has("github") && (
					<div className="ap-line">
						<span>GitHub</span>
						<div>{read(d.github)}</div>
					</div>
				)}
				{!hidden?.has("ci") && (
					<div className="ap-line">
						<span>CI / CD</span>
						<div>{read(d.ci)}</div>
					</div>
				)}
				{!hidden?.has("usage") && (
					<div className="ap-line">
						<span>AI 利用枠</span>
						<div>{read(d.usage)}</div>
					</div>
				)}
			</section>
			<section
				aria-label="映像制作"
				className="ap-media"
				data-active={!statusOf(m.stage) && m.stage.value === "レンダリング"}
			>
				{!hidden?.has("preview") && read(m.preview, () => <Coast />)}
				<div className="ap-film">
					<div className="ap-title">映像制作　·　{read(m.stage)}</div>
					<div>
						<span>レンダリング</span>
						<div className="ap-render">{read(m.render)}</div>
					</div>
					<div>{read(m.queue)}</div>
				</div>
			</section>
			<section
				aria-label="インフラ"
				className="ap-host"
				data-alert={Boolean(statusOf(i.health))}
			>
				<div className="ap-line">
					<div className="ap-title">Web</div>
					<div>{read(i.health)}</div>
				</div>
				<div className="ap-line">
					<span>端末</span>
					<div>{read(i.hosts)}</div>
				</div>
				{!hidden?.has("load") && (
					<div className="ap-line">
						<span>CPU / GPU / RAM</span>
						<div>{read(i.load)}</div>
					</div>
				)}
				{!hidden?.has("storage") && (
					<div className="ap-line">
						<span>NAS</span>
						<div>{read(i.storage)}</div>
					</div>
				)}
				{!hidden?.has("models") && (
					<div className="ap-line">
						<span>Ollama</span>
						<div>{read(i.models)}</div>
					</div>
				)}
			</section>
		</div>
	);
}
