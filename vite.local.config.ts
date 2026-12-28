import { defineConfig } from "vite";

// No changes to the Phase 01/03 demo or public GitHub builds.
export default defineConfig({
	publicDir: false,
	envDir: false,
	build: {
		outDir: "dist-local",
		sourcemap: false,
		rollupOptions: {
			input: "local.html",
		},
	},
});
