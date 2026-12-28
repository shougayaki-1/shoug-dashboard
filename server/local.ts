import { platform } from "node:os";
import { resolve } from "node:path";
import { startLocalTelemetryServer } from "./local-telemetry-server.ts";
import { createMacOllamaCollector } from "./mac-ollama.ts";

// Fixed local-only pilot: no hostname, port, provider, credential or proxy input.
if (
	platform() !== "darwin" ||
	process.argv.length !== 2 ||
	Object.keys(process.env).some((key) =>
		/^(?:https?_proxy|all_proxy|node_use_env_proxy)$/i.test(key),
	)
)
	throw new Error("Unexpected local process options");

const server = await startLocalTelemetryServer({
	collector: createMacOllamaCollector(),
	port: 4175,
	staticRoot: resolve("dist-local"),
});
console.log(
	`Local Mac/Ollama read-only dashboard: ${server.origin}/local.html`,
);
