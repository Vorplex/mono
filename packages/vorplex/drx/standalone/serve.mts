import { context } from "esbuild";
import { resolve } from "node:path";
import { builds } from "./build.mts";

const root = resolve(import.meta.dirname, "../../../..");
const absWorkingDir = resolve(import.meta.dirname, "..");
const drx = await context({ ...builds.drx, absWorkingDir });
const drxModule = await context({ ...builds.module, absWorkingDir });
await Promise.all([drx.watch(), drxModule.watch()]);
const { port } = await drx.serve({ servedir: root, ...(process.env.PORT && { port: Number(process.env.PORT) }) });
console.log(`DRX docs (local runtime): http://localhost:${port}/docs/drx/?drx=/packages/vorplex/drx/dist/standalone/drx.module.js`);
