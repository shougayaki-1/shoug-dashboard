import { useEffect, useState } from "react";
import { createRoot } from "react-dom/client";
import { LocalTelemetryPanel } from "./LocalTelemetryPanel.tsx";
import "./live.css";
import "./local.css";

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
function LocalDashboard() {
	const [now, setNow] = useState(Date.now);
	useEffect(() => {
		const tick = () => setNow(Date.now());
		const interval = setInterval(tick, 1_000);
		document.addEventListener("visibilitychange", tick);
		return () => {
			clearInterval(interval);
			document.removeEventListener("visibilitychange", tick);
		};
	}, []);
	return (
		<>
			<header className="header">
				<div>
					<h1>Shoug Dashboard</h1>
					<p>この Mac 内のみ · Microsoft レイアウト（暫定）</p>
				</div>
				<a href="#local-infra">端末の状態へ</a>
			</header>
			<main>
				<p className="notice">
					読み取り専用の試行画面です。公開用画面とは分離されています。
				</p>
				<div className="grid local-grid">
					<LocalTelemetryPanel />
					<section aria-labelledby="local-life" className="panel life">
						<h2 id="local-life">生活と予定</h2>
						<div className="clock">{clockFormat.format(now)}</div>
						<p>{dateFormat.format(now)} · JST（端末時計）</p>
						<p className="local-other">天気・予定・タスク：未接続</p>
					</section>
					<section aria-labelledby="local-dev" className="panel development">
						<h2 id="local-dev">AI と開発</h2>
						<p>GitHub は別の公開データ画面で確認</p>
						<p className="local-other">Dots・承認・進捗・AI使用量：未接続</p>
					</section>
					<section aria-labelledby="local-media" className="panel media">
						<h2 id="local-media">映像制作</h2>
						<p className="local-other">
							レンダリング・レビュー・プレビュー・工程：未接続
						</p>
					</section>
				</div>
			</main>
		</>
	);
}
const root = document.getElementById("root");
if (root) createRoot(root).render(<LocalDashboard />);
