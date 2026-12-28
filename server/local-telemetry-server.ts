import { lstat, readdir, readFile, realpath } from "node:fs/promises";
import { createServer, type ServerResponse } from "node:http";
import { join, resolve } from "node:path";
import {
	type LocalStatusSnapshot,
	parseLocalStatusSnapshot,
} from "../src/local-telemetry-contract.ts";

export const localTelemetrySnapshotPath = "/api/v1/local-telemetry/snapshot";
type Collector = { getSnapshot: () => Promise<LocalStatusSnapshot> };
type StaticAsset = { bytes: Buffer; contentType: string };
const bodyCap = 8 * 1024 * 1024;
const snapshotCap = 32 * 1024;
const assetName = /^[A-Za-z0-9_-]+\.(?:js|css)$/;

async function loadStatic(root: string) {
	const absolute = resolve(root);
	if ((await realpath(absolute)) !== absolute)
		throw new Error("Unexpected static root");
	const out = new Map<string, StaticAsset>();
	async function add(path: string, relative: string, contentType: string) {
		const f = join(absolute, relative);
		const stat = await lstat(f);
		if (
			!stat.isFile() ||
			stat.isSymbolicLink() ||
			stat.size > bodyCap ||
			(await realpath(f)) !== f
		)
			throw new Error("Unexpected static asset");
		const bytes = await readFile(f);
		if (bytes.byteLength !== stat.size || bytes.byteLength > bodyCap)
			throw new Error("Static asset changed");
		out.set(path, { bytes, contentType });
	}
	await add("/local.html", "local.html", "text/html; charset=utf-8");
	const assets = join(absolute, "assets");
	if ((await realpath(assets)) !== assets)
		throw new Error("Unexpected asset directory");
	const entries = await readdir(assets);
	if (entries.length > 32 || entries.length === 0)
		throw new Error("Unexpected assets");
	for (const name of entries) {
		if (!assetName.test(name)) throw new Error("Unexpected asset name");
		await add(
			"/assets/" + name,
			"assets/" + name,
			name.endsWith(".js")
				? "text/javascript; charset=utf-8"
				: "text/css; charset=utf-8",
		);
	}
	return out;
}

function secureHeaders(res: ServerResponse) {
	res.setHeader("Cache-Control", "no-store");
	res.setHeader("X-Content-Type-Options", "nosniff");
	res.setHeader("Referrer-Policy", "no-referrer");
	res.setHeader("Cross-Origin-Resource-Policy", "same-origin");
	res.setHeader("Cross-Origin-Opener-Policy", "same-origin");
	res.setHeader("X-Frame-Options", "DENY");
	res.setHeader(
		"Content-Security-Policy",
		"default-src 'none'; script-src 'self'; style-src 'self'; connect-src 'self'; img-src 'self'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'",
	);
}

// The injection seam is for isolated tests, not a configurable HTTP proxy.
export async function startLocalTelemetryServer({
	collector,
	port,
	staticRoot,
}: {
	collector: Collector;
	port: number;
	staticRoot: string;
}) {
	const assets = await loadStatic(staticRoot);
	let origin = "";
	const server = createServer(
		{ requestTimeout: 15000, headersTimeout: 5000, maxHeaderSize: 8192 },
		async (req, res) => {
			secureHeaders(res);
			if (
				req.socket.remoteAddress !== "127.0.0.1" ||
				req.headers.host !== origin.slice("http://".length) ||
				(req.headers.origin !== undefined && req.headers.origin !== origin) ||
				(req.headers["sec-fetch-site"] !== undefined &&
					!["same-origin", "none"].includes(req.headers["sec-fetch-site"])) ||
				req.headers.authorization !== undefined ||
				req.headers.cookie !== undefined
			) {
				res.writeHead(403).end();
				return;
			}
			if (req.method !== "GET") {
				res.setHeader("Allow", "GET");
				res.writeHead(405).end();
				return;
			}
			const path = req.url ?? "";
			if (path === localTelemetrySnapshotPath) {
				try {
					const snapshot = parseLocalStatusSnapshot(
						await collector.getSnapshot(),
					);
					const bytes = Buffer.from(JSON.stringify(snapshot));
					if (bytes.byteLength > snapshotCap)
						throw new Error("Snapshot response cap");
					res.setHeader("Content-Type", "application/json; charset=utf-8");
					res.writeHead(200).end(bytes);
				} catch {
					res.writeHead(503).end();
				}
				return;
			}
			const asset = assets.get(path === "/" ? "/local.html" : path);
			if (!asset) {
				res.writeHead(404).end();
				return;
			}
			res.setHeader("Content-Type", asset.contentType);
			res.writeHead(200).end(asset.bytes);
		},
	);
	server.maxConnections = 32;
	await new Promise<void>((ok, fail) => {
		server.once("error", fail);
		server.listen(port, "127.0.0.1", () => {
			server.off("error", fail);
			ok();
		});
	});
	const address = server.address();
	if (
		!address ||
		typeof address === "string" ||
		address.address !== "127.0.0.1"
	)
		throw new Error("Unexpected listen address");
	origin = "http://127.0.0.1:" + address.port;
	return {
		origin,
		close: () =>
			new Promise<void>((ok, fail) => {
				server.close((err) => (err ? fail(err) : ok()));
			}),
	};
}
