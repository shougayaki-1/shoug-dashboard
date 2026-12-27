import { useEffect, useRef, useState } from "react";
import {
	admitMockDecision,
	type Decision,
	hasCurrentApprovalFact,
	mockChoices,
	pending,
	type Snapshot,
	statusOf,
} from "./domain.ts";
export function Approval({
	snapshot: s,
	decision,
	record,
	clock,
}: {
	snapshot: Snapshot;
	decision?: Decision;
	record: (d: Decision) => void;
	clock: () => number;
}) {
	const modal = useRef<HTMLDialogElement>(null);
	const [verified, verify] = useState(false);
	const f = s.dev.approvals;
	const r = f.value?.[0];
	// The Lab owns the scenario clock, so changing visual style does not
	// reissue the request or extend its original expiry.
	const [now, setNow] = useState(clock);
	const deadlines = (f.value ?? [])
		.filter((request) => request.state === "pending")
		.map((request) => request.expiresAt)
		.join(",");
	useEffect(() => {
		let timer: number | undefined;
		function refresh() {
			window.clearTimeout(timer);
			const actual = clock();
			setNow(actual);
			const next = deadlines
				.split(",")
				.map((expiry) => Date.parse(expiry))
				.filter((expiry) => expiry > actual)
				.reduce((a, b) => Math.min(a, b), Number.POSITIVE_INFINITY);
			if (Number.isFinite(next))
				timer = window.setTimeout(
					refresh,
					Math.min(2147483647, Math.ceil(next - actual)),
				);
		}
		refresh();
		window.addEventListener("pageshow", refresh);
		document.addEventListener("visibilitychange", refresh);
		return () => {
			window.clearTimeout(timer);
			window.removeEventListener("pageshow", refresh);
			document.removeEventListener("visibilitychange", refresh);
		};
	}, [clock, deadlines]);

	if (!hasCurrentApprovalFact(s) || !f.value)
		return <>承認 {statusOf(f) || "不明"}</>;
	const waiting = pending(s, now);
	if (!waiting) return <>承認状況 不明</>;
	if (f.value.length > 1) return <>承認待ち {waiting.length}件（閲覧のみ）</>;
	if (!r) return <>承認待ち 0件</>;
	const saved =
		decision?.revision === r.revision && decision.id === r.id
			? decision
			: undefined;
	const execution = {
		pending: "実行待ち",
		failure: "実行失敗",
		success: "実行成功",
		unknown: "結果不明",
	}[r.execution];
	const blocked = saved
		? saved.choice + "・未実行"
		: r.state === "recorded"
			? "決定済み・" + execution
			: r.state === "superseded"
				? "変更済み"
				: r.state === "expired" || Date.parse(r.expiresAt) <= now
					? "期限切れ"
					: null;
	const high = r.risk === "high";
	const risk = high ? "高リスク" : "低リスク";
	const locked = high && !verified;
	return (
		<>
			<button
				className="request"
				type="button"
				onClick={() => {
					verify(false);
					setNow(clock());
					modal.current?.showModal();
				}}
			>
				{blocked ? "0件 " + blocked : "承認待ち 1件 " + risk}
			</button>
			<dialog className="review" ref={modal} aria-labelledby="review-title">
				<div>デモデータ　／　外部実行なし</div>
				<h2 id="review-title">{r.summary}</h2>
				<p>
					{risk} ・ {r.source} ・ {r.environment}環境
				</p>
				<dl>
					{Object.entries({
						対象: r.scope,
						申請: r.id + " / " + r.revision,
						根拠: r.evidence,
						期限:
							new Date(r.expiresAt).toLocaleString("ja-JP", {
								timeZone: "Asia/Tokyo",
							}) + " JST",
						実行: saved ? "未実行" : execution,
						取消可否: "未確認",
					}).map(([k, v]) => (
						<div key={k}>
							<dt>{k}</dt>
							<dd>{v}</dd>
						</div>
					))}
				</dl>
				{blocked ? (
					<p role="status">
						{blocked} {saved && saved.actor + " " + saved.time}
					</p>
				) : (
					<>
						{high && (
							<button
								type="button"
								disabled={verified}
								onClick={() => {
									const at = clock();
									setNow(at);
									if (!admitMockDecision(s, r, "承認", true, at)) return;
									verify(true);
									requestAnimationFrame(() =>
										modal.current
											?.querySelector<HTMLButtonElement>(".choices button")
											?.focus(),
									);
								}}
							>
								{verified ? "再認証済み（模擬）" : "再認証する（模擬）"}
							</button>
						)}
						<div className="choices">
							{mockChoices.map((choice) => (
								<button
									type="button"
									key={choice}
									disabled={locked}
									onClick={() => {
										const at = clock();
										setNow(at);
										if (saved) return;
										const admitted = admitMockDecision(
											s,
											r,
											choice,
											verified,
											at,
										);
										if (admitted) record(admitted);
									}}
								>
									{choice}
								</button>
							))}
						</div>
					</>
				)}
				<button type="button" onClick={() => modal.current?.close()}>
					閉じる
				</button>
			</dialog>
		</>
	);
}
