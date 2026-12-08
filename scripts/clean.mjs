import { rm } from "node:fs/promises";
for (const path of [
  "dist",
  "apps/web/build",
  "apps/web/.svelte-kit",
  "test-results",
  "data/downloaded.jsonl",
])
  await rm(path, { recursive: true, force: true });
