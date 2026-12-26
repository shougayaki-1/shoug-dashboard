import { useRef, useState } from "react";
import { pending, type Snapshot, statusOf } from "./domain.ts";
export type Decision = {
	revision: string;
	id: string;
	choice: string;
	actor: string;
	time: string;
};
export function Approval({
	snapshot: s,
	decision,
	record,
}: {
	snapshot: Snapshot;
	decision?: Decision;
	record: (d: Decision) => void;
}) {
	const modal = useRef<HTMLDialogElement>(null);
	const [verified, verify] = useState(false);
	const f = s.dev.approvals;
	const r = f.value?.[0];
	if (
		!["mock", "fresh"].includes(f.status) ||
		f.severity === "unknown" ||
		!f.value
	)
		return <>承認 {statusOf(f)}</>;
	if (f.value.length > 1)
		return <>承認待ち {pending(s)?.length}件（閲覧のみ）</>;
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
				: r.state === "expired" ||
						Date.parse(r.expiresAt) <= Date.parse(s.generatedAt)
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
							{["承認", "却下", "保留", "修正依頼"].map((choice) => (
								<button
									type="button"
									key={choice}
									disabled={locked}
									onClick={() => {
										if (!locked && !blocked)
											record({
												id: r.id,
												revision: r.revision,
												choice,
												time: s.generatedAt,
												actor: "デモ担当",
											});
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
