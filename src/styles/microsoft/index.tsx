import type { ReactNode } from "react";
import { type Fact, type Snapshot, statusOf, summarize } from "../../domain.ts";
import "./fluent.css";

function value<T>(item: Fact<T>, format: (v: T) => ReactNode = String) {
	const state = statusOf(item);
	if (
		item.value === null ||
		item.severity === "unknown" ||
		!["fresh", "mock"].includes(item.status)
	) {
		return (
			<strong className="ms-alert">
				{state}
				{item.status === "stale" && item.lastSuccessfulAt
					? " " +
						new Date(item.lastSuccessfulAt).toLocaleTimeString("ja-JP", {
							timeZone: "Asia/Tokyo",
							hour: "2-digit",
							minute: "2-digit",
						}) +
						" 時点"
					: ""}
			</strong>
		);
	}
	return state ? (
		<strong className="ms-alert">
			{state}　{format(item.value)}
		</strong>
	) : (
		format(item.value)
	);
}

function Field({ label, children }: { label: string; children: ReactNode }) {
	return (
		<div className="ms-field">
			<div>{label}</div>
			<div>{children}</div>
		</div>
	);
}

function Heading({ path, children }: { path: string; children: ReactNode }) {
	return (
		<h2>
			<svg viewBox="0 0 24 24" aria-hidden="true">
				<path d={path} />
			</svg>
			{children}
		</h2>
	);
}

function Preview() {
	return (
		<svg
			className="ms-preview"
			viewBox="0 0 400 195"
			preserveAspectRatio="xMidYMid slice"
			role="img"
			aria-label="最新プレビュー：夕暮れの湖の合成風景"
		>
			<defs>
				<linearGradient id="ms-sky" x2="0" y2="1">
					<stop stopColor="#495499" />
					<stop offset=".62" stopColor="#df9194" />
					<stop offset="1" stopColor="#ffd695" />
				</linearGradient>
				<linearGradient id="ms-lake" x2="0" y2="1">
					<stop stopColor="#aaa6d8" />
					<stop offset="1" stopColor="#253e72" />
				</linearGradient>
			</defs>
			<path fill="url(#ms-sky)" d="M0 0H400V131H0Z" />
			<circle cx="258" cy="86" r="33" fill="#ffe6b8" />
			<path
				fill="#776493"
				d="M0 74L47 34 142 94 197 69 263 113 357 51 400 80V137H0Z"
			/>
			<path
				fill="#3f477b"
				d="M0 59L96 117 153 96 220 130 326 88 350 94 400 70V140H0Z"
			/>
			<path fill="url(#ms-lake)" d="M0 128H400V195H0Z" />
			<path
				stroke="#ffdfbc"
				strokeWidth="2"
				d="M222 132h67m-44 6h30m-50 7h51m-35 8h22m-16 9h35m-39 8h13"
			/>
			<path
				fill="#182949"
				d="M0 92L38 106 74 134 167 146 0 173ZM400 110L346 142 294 153 400 169ZM0 160L124 170 212 195H0ZM400 150L272 195H400Z"
			/>
		</svg>
	);
}

export default function Microsoft({
	snapshot,
	approval,
	hidden,
}: {
	snapshot: Snapshot;
	approval: ReactNode;
	hidden?: ReadonlySet<string>;
}) {
	const { life, dev, media, infra } = snapshot;
	const show = (key: string) => !hidden?.has(key);
	const hour = Number(
		new Intl.DateTimeFormat("en-GB", {
			timeZone: snapshot.timezone,
			hour: "2-digit",
			hourCycle: "h23",
		}).format(new Date(snapshot.generatedAt)),
	);
	return (
		<div className="ms-board" data-night={hour >= 22 || hour < 7}>
			<article>
				<Heading path="M4 5h16v16H4zM4 10h16M8 3v4m8-4v4">生活と予定</Heading>
				<div className="ms-lead">
					<div className="ms-time">
						{value(life.clock, (t) => (
							<>
								{t.slice(-5)}
								<small>{t.slice(0, -5)}</small>
							</>
						))}
					</div>
					<div className="ms-weather">
						{value(life.weather)}
						{show("forecast") && <div>{value(life.forecast)}</div>}
					</div>
				</div>
				<Field label="今日と明日">{value(life.schedule)}</Field>
				{show("events") && (
					<Field label="重要な予定">{value(life.events)}</Field>
				)}
				{show("tasks") && (
					<Field label="未完了タスク">{value(life.tasks, summarize)}</Field>
				)}
			</article>
			<article>
				<Heading path="M8 6l-6 6 6 6m8-12 6 6-6 6M14 3l-4 18">
					AI と開発
				</Heading>
				<div className="ms-lead">
					<div className="ms-agent">{value(dev.agent)}</div>
					<div className="ms-action">{approval}</div>
					<Field
						label={
							dev.project.provenance === "self-report"
								? "プロジェクト進捗 ・ 自己申告"
								: "プロジェクト進捗 ・ 計測"
						}
					>
						{value(dev.project, (p) => (
							<>
								{p.milestone}
								{p.custom && (
									<>
										{" ・ "}
										{p.custom.scope} {p.custom.numerator}/{p.custom.denominator}
										{p.custom.unit}
										<progress
											aria-label={p.custom.scope}
											value={p.custom.numerator}
											max={p.custom.denominator}
										/>
									</>
								)}
							</>
						))}
					</Field>
				</div>
				{show("github") && <Field label="GitHub">{value(dev.github)}</Field>}
				{show("ci") && <Field label="CI / CD">{value(dev.ci)}</Field>}
				{show("usage") && <Field label="AI 利用枠">{value(dev.usage)}</Field>}
			</article>
			<article>
				<Heading path="M3 4h18v16H3zM10 8l6 4-6 4z">映像制作</Heading>
				{show("preview") && (
					<div className="ms-lead">
						{value(media.preview, () => (
							<Preview />
						))}
					</div>
				)}
				<Field label="制作工程">{value(media.stage)}</Field>
				<Field label="レンダリング">
					{value(media.render, (t) => (
						<>
							{t}
							{t.includes("%") && (
								<progress
									aria-label="レンダリング"
									value={Number.parseFloat(t)}
									max={100}
								/>
							)}
						</>
					))}
				</Field>
				<Field label="レビュー">{value(media.queue)}</Field>
			</article>
			<article
				className="ms-infra"
				aria-label="インフラ"
				style={{
					gridTemplateColumns: [
						"1.25fr",
						show("load") && "1.2fr",
						show("storage") && "0.86fr",
						show("models") && "0.74fr",
						"var(--ms-health-width, 1.36fr)",
					]
						.filter(Boolean)
						.join(" "),
				}}
			>
				<Field label="端末">{value(infra.hosts)}</Field>
				{show("load") && (
					<Field label="CPU ／ GPU ／ RAM">{value(infra.load)}</Field>
				)}
				{show("storage") && <Field label="NAS">{value(infra.storage)}</Field>}
				{show("models") && <Field label="Ollama">{value(infra.models)}</Field>}
				<Field label="Web 稼働状況">{value(infra.health)}</Field>
			</article>
		</div>
	);
}
