import { type Connect, defineConfig } from "vite";
import { demoSnapshot, feedPath, isScenario } from "./src/feed.ts";

const serveDemo: Connect.NextHandleFunction = (req, res, next) => {
	const [path, search, extra] = (req.url ?? "").split("?", 3);
	if (path !== feedPath) return next();
	res.setHeader("Cache-Control", "no-store");
	if (
		!["127.0.0.1", "::1", "::ffff:127.0.0.1"].includes(
			req.socket.remoteAddress ?? "",
		)
	) {
		res.writeHead(403).end();
		return;
	}
	if (req.method !== "GET") {
		res.setHeader("Allow", "GET");
		res.writeHead(405).end();
		return;
	}
	const params = new URLSearchParams(search);
	const mode = params.get("scenario");
	const rawStep = params.get("step");
	if (
		extra !== undefined ||
		!isScenario(mode) ||
		params.size !== (rawStep === null ? 1 : 2) ||
		(rawStep !== null &&
			(mode !== "rendering" || !/^(?:[0-9]|1[0-2])$/.test(rawStep)))
	) {
		res.writeHead(400).end();
		return;
	}
	const now = new Date();
	res.setHeader("Content-Type", "application/json; charset=utf-8");
	res.end(
		JSON.stringify(
			demoSnapshot(
				mode,
				now,
				new Date(now.getTime() - Number(rawStep) * 60000),
			),
		),
	);
};

export default defineConfig({
	plugins: [
		{
			name: "dashboard-synthetic-feed",
			configureServer(server) {
				server.middlewares.use(serveDemo);
			},
			configurePreviewServer(server) {
				server.middlewares.use(serveDemo);
			},
		},
	],
});
