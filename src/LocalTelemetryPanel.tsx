import { type ReactNode, useEffect, useState } from "react";
import {
	displayGiB,
	isLocalTelemetryPage,
	type LocalFactStatus,
	type LocalState,
	localPollMs,
	localReceiptTime,
	localTimeoutMs,
	presentLocalFact,
	readLocalSnapshot,
} from "./local-state.ts";
import type { LocalStatusSnapshot } from "./local-telemetry-contract.ts";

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
const statusLabel: Record<LocalFactStatus, string> = {
	current: "取得済み",
	partial: "一部のみ確認",
	stale: "情報が古い",
	unavailable: "取得できない",
	error: "取得エラー",
	unknown: "未確認",
	unsupported: "未対応",
};
const isOffline = () => navigator.onLine === false;

function useLocalTelemetry(): LocalState {
	const [state, setState] = useState<LocalState>({ state: "loading" });
	useEffect(() => {
		if (!isLocalTelemetryPage(location.protocol, location.hostname)) {
			setState({ state: "blocked" });
			return;
		}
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
				const timeout = setTimeout(() => controller.abort(), localTimeoutMs);
				try {
					const receipt = await readLocalSnapshot(controller.signal);
					if (!disposed)
						setState(
							controller.signal.aborted
								? { state: isOffline() ? "offline" : "unavailable" }
								: { state: "ready", receipt },
						);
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
			if (!disposed) next = setTimeout(poll, localPollMs);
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
function useFreshnessTick() {
	const [, setTick] = useState(0);
	useEffect(() => {
		const tick = () => setTick((previous) => previous + 1);
		const interval = setInterval(tick, 1_000);
		document.addEventListener("visibilitychange", tick);
		return () => {
			clearInterval(interval);
			document.removeEventListener("visibilitychange", tick);
		};
	}, []);
}

type LocalFact = LocalStatusSnapshot[
	| "mac"
	| "cpu"
	| "memory"
	| "storage"
	| "ollama"
	| "runningModels"
	| "installedModels"];
function Metric({
	id,
	title,
	status,
	fact,
	children,
	detail,
}: {
	id: string;
	title: string;
	status: LocalFactStatus;
	fact: LocalFact | undefined;
	children: ReactNode;
	detail: string;
}) {
	return (
		<section className="local-metric" aria-labelledby={id}>
			<h3 id={id}>{title}</h3>
			<div className="local-metric-value">{children}</div>
			<p className={`local-fact-status fact-${status}`}>
				{statusLabel[status]}
			</p>
			<p className="local-fact-detail">{detail}</p>
			<p className="local-fact-time">
				最終取得成功：
				{fact?.lastSuccessfulAt
					? `${JST.format(Date.parse(fact.lastSuccessfulAt))} JST`
					: "未確認"}
			</p>
		</section>
	);
}

/** Compose only into a local-only dashboard entry, never the public build. */
export function LocalTelemetryPanel() {
	const live = useLocalTelemetry();
	useFreshnessTick();
	const receipt = live.state === "ready" ? live.receipt : undefined;
	const snapshot = receipt?.snapshot;
	const now = receipt
		? localReceiptTime(receipt, Date.now(), performance.now())
		: null;
	const missing = {
		status: (live.state === "loading"
			? "unknown"
			: "unavailable") as LocalFactStatus,
		value: null,
	};
	const mac = snapshot ? presentLocalFact(snapshot.mac, now) : missing;
	const cpu = snapshot ? presentLocalFact(snapshot.cpu, now) : missing;
	const memory = snapshot ? presentLocalFact(snapshot.memory, now) : missing;
	const storage = snapshot ? presentLocalFact(snapshot.storage, now) : missing;
	const ollama = snapshot ? presentLocalFact(snapshot.ollama, now) : missing;
	const running = snapshot
		? presentLocalFact(snapshot.runningModels, now)
		: missing;
	const installed = snapshot
		? presentLocalFact(snapshot.installedModels, now)
		: missing;
	const transportLabel =
		live.state === "loading"
			? "取得中"
			: live.state === "blocked"
				? "ローカル専用・値を非表示"
				: live.state === "offline"
					? "通信断・値を非表示"
					: live.state === "unavailable"
						? "取得できない・値を非表示"
						: now === null
							? "期限切れまたは端末時刻不一致"
							: "ローカル観測応答あり";
	return (
		<section className="panel infra local-panel" aria-labelledby="local-infra">
			<div className="local-panel-header">
				<h2 id="local-infra" tabIndex={-1}>
					インフラ · Mac と Ollama
				</h2>
				<p role="status" className="local-transport-status">
					{transportLabel}
				</p>
			</div>
			<p className="subtle">
				この Mac 内の読み取り専用観測 · ブラウザーは15秒ごとに確認
			</p>
			<div className="local-metrics">
				<Metric
					id="local-mac"
					title="Mac"
					status={mac.status}
					fact={snapshot?.mac}
					detail="この端末の観測のみ"
				>
					{mac.value ? "Mac観測あり" : "—"}
				</Metric>
				<Metric
					id="local-cpu"
					title="1分ロード平均"
					status={cpu.status}
					fact={snapshot?.cpu}
					detail="CPU 使用率（%）ではない"
				>
					{cpu.value
						? cpu.value.load1 > 0 && cpu.value.load1 < 0.005
							? "<0.01"
							: cpu.value.load1.toLocaleString("ja-JP", {
									maximumFractionDigits: 2,
								})
						: "—"}
				</Metric>
				<Metric
					id="local-memory"
					title="空きメモリ"
					status={memory.status}
					fact={snapshot?.memory}
					detail="free 値 · 使用可能量ではない"
				>
					{memory.value ? (
						<>
							<span>{displayGiB(memory.value.freeBytes)} GiB</span>
							<span className="local-total">
								総量 {displayGiB(memory.value.totalBytes)} GiB
							</span>
						</>
					) : (
						"—"
					)}
				</Metric>
				<Metric
					id="local-storage"
					title="ルート空き容量"
					status={storage.status}
					fact={snapshot?.storage}
					detail="このファイルシステムの集計"
				>
					{storage.value ? (
						<>
							<span>{displayGiB(storage.value.freeBytes)} GiB</span>
							<span className="local-total">
								総量 {displayGiB(storage.value.capacityBytes)} GiB
							</span>
						</>
					) : (
						"—"
					)}
				</Metric>
				<Metric
					id="local-ollama"
					title="Ollama"
					status={ollama.status}
					fact={snapshot?.ollama}
					detail="今回のAPI観測のみ"
				>
					{ollama.value ? "Ollama応答あり" : "—"}
				</Metric>
				<Metric
					id="local-running"
					title="ロード済みモデル数"
					status={running.status}
					fact={snapshot?.runningModels}
					detail="推論実行中とは限らない"
				>
					{running.value ? running.value.count : "—"}
				</Metric>
				<Metric
					id="local-installed"
					title="モデル一覧件数"
					status={installed.status}
					fact={snapshot?.installedModels}
					detail="API一覧上の件数 · 物理ファイル数ではない"
				>
					{installed.value ? installed.value.count : "—"}
				</Metric>
			</div>
			<p className="local-other">Windows・GPU・NAS・Web障害：未接続</p>
		</section>
	);
}
