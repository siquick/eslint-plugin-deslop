import { defineConfig } from "tsup";

export default defineConfig({
  entry: ["src/index.ts", "src/markdown-parser.ts"],
  format: ["esm", "cjs"],
  dts: true,
  sourcemap: true,
  clean: true,
  splitting: false,
  cjsInterop: true,
  target: "node18",
  outDir: "dist",
  treeshake: true,
});
