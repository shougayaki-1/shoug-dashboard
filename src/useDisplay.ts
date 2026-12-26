import { useEffect, useState } from "react";
import type { Snapshot } from "./domain.ts";
import { readFeed, type Source } from "./feed.ts";
import type { Scenario } from "./fixtures.ts";
import { type DisplayConfig, displayAt } from "./schedule.ts";

type Link = "online" | "offline" | "recovering" | "loading" | "error";
type Reading = {
	link: Link;
	data?: Snapshot;
	last?: Date;
	incident?: boolean;
	delay?: number;
};

export function useDisplay(
	mode: Scenario,
	source: Source,
	schedule: DisplayConfig,
) {
	const [started] = useState(() => new Date());
	const [now, tick] = useState(started);
	const [reading, update] = useState<Reading>({
		link: navigator.onLine ? "loading" : "offline",
	});
	const [reduced, reduce] = useState(
		() => matchMedia("(prefers-reduced-motion: reduce)").matches,
	);
	useEffect(() => {
		const motion = matchMedia("(prefers-reduced-motion: reduce)");
		const updateMotion = () => reduce(motion.matches);
		let timer: number;
		let retry: number | undefined;
		let failures = 0;
		let connected = navigator.onLine;
		let active: AbortController | undefined;
		function stop() {
			active?.abort();
			active = undefined;
			window.clearTimeout(retry);
			retry = undefined;
		}
		function disconnect() {
			stop();
			connected = false;
			update((old) => ({ ...old, link: "offline", data: undefined }));
		}
		function scheduleRetry(failed: boolean) {
			if (retry !== undefined || !navigator.onLine) return;
			const delay = Math.min(2 ** failures++, 30);
			update((old) => ({
				...old,
				link: failed ? "error" : "recovering",
				data: undefined,
				delay,
			}));
			retry = window.setTimeout(() => {
				retry = undefined;
				connected = true;
				refresh();
			}, delay * 1000);
		}
		function reconnect() {
			if (!connected) scheduleRetry(false);
		}
		async function read() {
			if (active) return;
			const request = new AbortController();
			active = request;
			const limit = window.setTimeout(() => request.abort(), 5000);
			try {
				const data = await readFeed(source, mode, started, request.signal);
				if (active !== request) return;
				request.signal.throwIfAborted();
				if (!navigator.onLine) {
					disconnect();
					return;
				}
				failures = 0;
				update({
					link: "online",
					data,
					last: new Date(data.generatedAt),
					incident: data.infra.health.severity === "critical",
				});
			} catch {
				if (active === request) {
					connected = false;
					if (!navigator.onLine) disconnect();
					else scheduleRetry(true);
				}
			} finally {
				window.clearTimeout(limit);
				if (active === request) active = undefined;
			}
		}
		function refresh() {
			window.clearTimeout(timer);
			const date = new Date();
			tick(date);
			timer = window.setTimeout(refresh, 60000 - (date.getTime() % 60000));
			if (!navigator.onLine) {
				disconnect();
				return;
			}
			if (displayAt(date, schedule).phase === "blank" || document.hidden) {
				stop();
				update((old) => ({ ...old, link: "loading", data: undefined }));
				return;
			}
			if (connected) {
				update((old) =>
					old.data &&
					Math.abs(date.getTime() - Date.parse(old.data.generatedAt)) > 90000
						? { ...old, data: undefined, link: "loading" }
						: old,
				);
				void read();
			} else reconnect();
		}
		motion.addEventListener("change", updateMotion);
		window.addEventListener("pageshow", refresh);
		window.addEventListener("offline", disconnect);
		window.addEventListener("online", reconnect);
		document.addEventListener("visibilitychange", refresh);
		refresh();
		return () => {
			window.clearTimeout(timer);
			stop();
			motion.removeEventListener("change", updateMotion);
			window.removeEventListener("pageshow", refresh);
			window.removeEventListener("offline", disconnect);
			window.removeEventListener("online", reconnect);
			document.removeEventListener("visibilitychange", refresh);
		};
	}, [mode, source, schedule, started]);
	return { now, reduced, ...reading };
}
