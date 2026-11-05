import {readFileSync, writeFileSync} from "node:fs";
import {invokeNode} from "./node-invoke.mjs";
import {validateJson} from "../lib/input.mjs";

function clipped(value, limit) {
  const text = String(value).toWellFormed();
  let end = Math.min(text.length, limit);
  if (end < text.length && /[\ud800-\udbff]/u.test(text[end - 1] ?? "")) end--;
  return text.slice(0, end);
}
let result;
try {
  const value = await invokeNode(JSON.parse(readFileSync(process.argv[2], "utf8")));
  validateJson(value);
  const serialized = JSON.stringify({ok: true, value});
  if (Buffer.byteLength(serialized) > 262_144) throw new Error("handler response exceeds 262144 bytes");
  result = serialized;
} catch (error) {
  result = JSON.stringify({ok: false, error: {name: clipped(error?.name ?? "Error", 256), message: clipped(error?.message ?? error, 4096), stack: clipped(error?.stack ?? "", 16_384)}});
}
writeFileSync(process.argv[3], result, {flag: "wx"});
process.exit(0); // Do not retain handler timers or warm state.
