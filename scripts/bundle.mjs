import { build } from "esbuild";
await build({
  entryPoints: [
    "packages/mapreduce/src/mapper.ts",
    "packages/mapreduce/src/reducer.ts",
  ],
  outdir: "dist/streaming",
  platform: "node",
  target: "node22",
  format: "cjs",
  outExtension: { ".js": ".cjs" },
  bundle: true,
});
