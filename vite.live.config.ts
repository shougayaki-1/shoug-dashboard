import { defineConfig } from "vite";

// No changes to the Phase 01 demo build or its offline distribution.
export default defineConfig({
	publicDir: false,
	envDir: false,
	build: {
		outDir: "dist-live",
		sourcemap: false,
		rollupOptions: {
			input: "live.html",
		},
	},
});
