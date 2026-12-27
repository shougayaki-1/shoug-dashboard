import { type ReactNode, useEffect, useState } from "react";
import { createRoot } from "react-dom/client";
import {
	type FactStatus,
	type LiveState,
	livePollMs,
	liveTimeoutMs,
	presentFact,
	readLiveSnapshot,
	receiptTime,
} from "./live-state.ts";
import {
	type PublicGitHubSnapshot,
	publicGitHubRepository,
} from "./public-github-contract.ts";
import "./live.css";

const JST = new Intl.DateTimeFormat("ja-JP", {
	timeZone: "Asia/Tokyo",
	year: "numeric",
	month: "numeric",
	day: "numeric",
	hour: "2-digit",
	minute: "2-digit",
	second: "2-digit",
	hour12: false,
});
const clockFormat = new Intl.DateTimeFormat("ja-JP", {
	timeZone: "Asia/Tokyo",
	hour: "2-digit",
	minute: "2-digit",
	hour12: false,
});
const dateFormat = new Intl.DateTimeFormat("ja-JP", {
	timeZone: "Asia/Tokyo",
	month: "long",
	day: "numeric",
	weekday: "long",
});

const statusLabel: Record<FactStatus, string> = {
	current: "取得済み",
	partial: "一部のみ確認",
	stale: "情報が古い",
	unavailable: "取得できない",
	error: "取得エラー",
	unknown: "未確認",
};
const ciLabel = {
	success: "成功",
	failure: "失敗",
	pending: "処理中",
	cancelled: "中止",
	unknown: "結果未確認",
};

const isOffline = () => navigator.onLine === false;

function usePublicGitHub(): LiveState {
	const [state, setState] = useState<LiveState>({ state: "loading" });
	useEffect(() => {
		let disposed = false;
		let lastRequest: AbortController | undefined;
		let next: ReturnType<typeof setTimeout> | undefined;
		const poll = async () => {
			if (disposed) return;
			if (isOffline()) {
				setState({ state: "offline" });
			} else {
				const controller = new AbortController();
				lastRequest = controller;
				const timeout = setTimeout(() => controller.abort(), liveTimeoutMs);
				try {
					const receipt = await readLiveSnapshot(controller.signal);
					if (!disposed && !controller.signal.aborted)
						setState({ state: "ready", receipt });
				} catch {
					if (!disposed)
						setState({
							state: isOffline() ? "offline" : "unavailable",
						});
				} finally {
					clearTimeout(timeout);
					if (lastRequest === controller) lastRequest = undefined;
				}
			}
			if (!disposed) next = setTimeout(poll, livePollMs);
		};
		const offline = () => {
			lastRequest?.abort();
			setState({ state: "offline" });
		};
		addEventListener("offline", offline);
		void poll();
		return () => {
			disposed = true;
			lastRequest?.abort();
			clearTimeout(next);
			removeEventListener("offline", offline);
		};
	}, []);
	return state;
}
function useClock() {
	const [now, setNow] = useState(() => ({
		wall: Date.now(),
		monotonic: performance.now(),
	}));
	useEffect(() => {
		const tick = () =>
			setNow({ wall: Date.now(), monotonic: performance.now() });
		const interval = setInterval(tick, 1_000);
		document.addEventListener("visibilitychange", tick);
		return () => {
			clearInterval(interval);
			document.removeEventListener("visibilitychange", tick);
		};
	}, []);
	return now;
}

function DisabledFacts({ labels }: { labels: string[] }) {
	return (
		<dl className="muted-facts">
			{labels.map((label) => (
				<div key={label}>
					<dt>{label}</dt>
					<dd>未接続</dd>
				</div>
			))}
		</dl>
	);
}
function Metric({
	id,
	title,
	status,
	fact,
	children,
}: {
	id: string;
	title: string;
	status: FactStatus;
	fact: PublicGitHubSnapshot["issues" | "prs" | "ci"] | undefined;
	children: ReactNode;
}) {
	return (
		<section className="metric" aria-labelledby={id}>
			<h3 id={id}>{title}</h3>
			<div className="metric-value">{children}</div>
			<p className={`fact-status fact-${status}`}>{statusLabel[status]}</p>
			<p className="fact-time">
				最終取得成功：
				{fact?.lastSuccessfulAt
					? `${JST.format(Date.parse(fact.lastSuccessfulAt))} JST`
					: "未確認"}
			</p>
		</section>
	);
}

function LiveDashboard() {
	const live = usePublicGitHub();
	const now = useClock();
	const receipt = live.state === "ready" ? live.receipt : undefined;
	const snapshot = receipt?.snapshot;
	const time = receipt
		? receiptTime(receipt, Date.now(), performance.now())
		: null;
	const missing = {
		status: (live.state === "loading"
			? "unknown"
			: "unavailable") as FactStatus,
		value: null,
	};
	const issues = snapshot ? presentFact(snapshot.issues, time) : missing;
	const prs = snapshot ? presentFact(snapshot.prs, time) : missing;
	const ci = snapshot ? presentFact(snapshot.ci, time) : missing;
	const transportLabel =
		live.state === "loading"
			? "取得中"
			: live.state === "offline"
				? "通信断・値を非表示"
				: live.state === "unavailable"
					? "取得できない・値を非表示"
					: time === null
						? "期限切れまたは端末時刻不一致"
						: "公開データ取得応答あり";
	return (
		<>
			<header className="header">
				<div>
					<h1>Shoug Dashboard</h1>
					<p>公開 GitHub データのみ · Microsoft レイアウト（暫定）</p>
				</div>
				<a href="#dev">公開 GitHub 情報へ</a>
			</header>
			<main>
				<p className="notice">
					読み取り専用の試行画面です。公開 GitHub
					データ以外は接続されていません。
				</p>
				<div className="grid">
					<section aria-labelledby="dev" className="panel development">
						<h2 id="dev" tabIndex={-1}>
							AI と開発
						</h2>
						<div className="git-context">
							<p className="repo">{publicGitHubRepository}</p>
							<p role="status" className="transport-status">
								{transportLabel}
							</p>
							<p className="subtle">
								公開 GitHub API · ブラウザーは60秒ごとに確認
							</p>
						</div>
						<div className="metrics">
							<Metric
								id="issues"
								title="Open Issues"
								status={issues.status}
								fact={snapshot?.issues}
							>
								{issues.value ? issues.value.open : "—"}
							</Metric>
							<Metric
								id="prs"
								title="Open PR"
								status={prs.status}
								fact={snapshot?.prs}
							>
								<span>{prs.value ? prs.value.open : "—"}</span>
								<span className="secondary-value">
									Draft {prs.value ? prs.value.draft : "—"}
								</span>
							</Metric>
							<Metric
								id="ci"
								title="CI · main push"
								status={ci.status}
								fact={snapshot?.ci}
							>
								<span>{ci.value ? ciLabel[ci.value.state] : "—"}</span>
								{ci.value && (
									<span className="secondary-value">
										観測ラン更新：
										{JST.format(Date.parse(ci.value.runUpdatedAt))} JST
									</span>
								)}
								<span className="secondary-value">
									最新観測ラン・現在のHEADは未照合
								</span>
							</Metric>
						</div>
						<DisabledFacts
							labels={[
								"Dots の作業",
								"承認待ち",
								"プロジェクト進捗",
								"AI 使用量",
							]}
						/>
					</section>
					<section aria-labelledby="life" className="panel life">
						<h2 id="life">生活と予定</h2>
						<div className="clock">{clockFormat.format(now.wall)}</div>
						<p>{dateFormat.format(now.wall)} · JST（端末時計）</p>
						<DisabledFacts
							labels={[
								"天気・気温",
								"天気予報",
								"今日・明日の予定",
								"重要な予定",
								"未完了タスク",
							]}
						/>
					</section>
					<section aria-labelledby="media" className="panel media">
						<h2 id="media">映像制作</h2>
						<DisabledFacts
							labels={[
								"レンダリング・残り時間",
								"完了・レビュー待ち",
								"最新プレビュー",
								"制作工程",
							]}
						/>
					</section>
					<section aria-labelledby="infra" className="panel infra">
						<h2 id="infra">インフラ</h2>
						<DisabledFacts
							labels={[
								"Mac・Windows",
								"CPU・GPU・RAM",
								"NAS・ストレージ",
								"Ollama",
								"Web・障害",
							]}
						/>
					</section>
				</div>
			</main>
		</>
	);
}

const root = document.getElementById("root");
if (root) createRoot(root).render(<LiveDashboard />);
