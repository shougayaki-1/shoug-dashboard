import { resolve } from "node:path";
import { createGitHubCollector } from "./github.ts";
import { startPublicGitHubServer } from "./public-github-server.ts";

// No configurable URL, credentials, host, port, or proxy in the live CLI.
if (
	process.argv.length !== 2 ||
	Object.keys(process.env).some((key) =>
		/^(?:https?_proxy|all_proxy|node_use_env_proxy|node_extra_ca_certs|node_tls_reject_unauthorized)$/i.test(
			key,
		),
	)
)
	throw new Error("Unexpected live process options");

const server = await startPublicGitHubServer({
	collector: createGitHubCollector(),
	port: 4174,
	staticRoot: resolve("dist-live"),
});
console.log(`Public GitHub read-only dashboard: ${server.origin}/live.html`);
