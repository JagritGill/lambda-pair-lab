// Run with Node's loopback-only inspector; debugging intentionally has no timeout.
import {resolve} from "node:path";
import {readJson, validateJson} from "./lib/input.mjs";
import {invokeNode} from "./adapters/node-invoke.mjs";

if (process.argv.length < 4 || process.argv.length > 5) throw new Error("Usage: node --inspect-brk=127.0.0.1:9229 debug.mjs HANDLER EVENT.json [EXPORT]");
const value = await invokeNode({handler: resolve(process.argv[2]), event: readJson(process.argv[3]),
  exportName: process.argv[4] ?? "handler", deadline: Number.MAX_SAFE_INTEGER});
validateJson(value);
console.log(JSON.stringify(value, null, 2));
