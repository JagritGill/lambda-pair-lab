import test from "node:test";
import assert from "node:assert/strict";
import {mkdtempSync, rmSync, writeFileSync, readFileSync} from "node:fs";
import {tmpdir} from "node:os";
import {join, resolve} from "node:path";
import {prepare} from "../lib/runtime.mjs";
import {runLab, textReport} from "../lib/lab.mjs";
import {execute, localEnvironment} from "../lib/process.mjs";
import {readJson, validateJson} from "../lib/input.mjs";

const http = JSON.parse(readFileSync("examples/events/http-v2.json"));
async function fixture(runtime, source, event = {}, timeout = 3000) {
  const directory = mkdtempSync(join(tmpdir(), "pair-test-"));
  const path = join(directory, runtime === "python" ? "handler.py" : "handler.mjs");
  writeFileSync(path, source);
  let adapter;
  try {adapter = await prepare(runtime, path); return await adapter.invoke(event, timeout);}
  finally {adapter?.dispose(); rmSync(directory, {recursive: true, force: true});}
}
test("Node ESM, native TypeScript and Python detect a real body-blind bug", async () => {
  for (const [runtime, handler] of [["node", "examples/node/echo.mjs"], ["node", "examples/node/echo.ts"], ["python", "examples/python/echo.py"]]) {
    const report = await runLab({mode: "pair", runtime, handler, event: http});
    assert.equal(report.passed, true, JSON.stringify(report));
    assert.ok(report.invocations.every(item => item.stdout.includes("echo invocation")));
  }
  const broken = await runLab({mode: "pair", runtime: "node", handler: "examples/node/broken.mjs", event: http});
  assert.equal(broken.passed, false); assert.equal(broken.comparable, true); assert.deepEqual(broken.differences, ["/body"]);
});
test("Python SQS event returns the original synthetic message", async () => {
  const report = await runLab({mode: "run", runtime: "python", handler: "examples/python/sqs.py", event: readJson("examples/events/sqs.json")});
  assert.equal(report.passed, true); assert.deepEqual(report.invocations[0].value, {count: 1, messages: ["hello queue"]});
});
test("fresh processes reset module state and events while allowing CommonJS exports", async () => {
  const directory = mkdtempSync(join(tmpdir(), "pair-state-"));
  const path = join(directory, "handler.cjs"); writeFileSync(path, "let count=0; exports.handler=e=>({count:++count, value:e.x++});");
  const adapter = await prepare("node", path), input = {x: 7};
  try {for (let i = 0; i < 2; i++) assert.deepEqual((await adapter.invoke(input)).value, {count: 1, value: 7}); assert.deepEqual(input, {x: 7});}
  finally {adapter.dispose(); rmSync(directory, {recursive: true, force: true});}
});
test("synthetic contexts have a decreasing budget and arbitrary parent environment is excluded", async () => {
  process.env.PAIR_SYNTHETIC_SENTINEL = "synthetic-only";
  try {
    assert.equal(localEnvironment().PAIR_SYNTHETIC_SENTINEL, undefined);
    const node = await fixture("node", "export const handler=async(e,c)=>{const before=c.getRemainingTimeInMillis();await new Promise(r=>setTimeout(r,20));return {before,after:c.getRemainingTimeInMillis(),id:c.awsRequestId,env:process.env.PAIR_SYNTHETIC_SENTINEL??null}};");
    assert.equal(node.status, "ok"); assert.ok(node.value.before > node.value.after); assert.ok(node.value.after > 0); assert.equal(node.value.env, null); assert.equal(node.value.id, "local-pair-invocation");
    const python = await fixture("python", "import os,time\ndef lambda_handler(e,c):\n before=c.get_remaining_time_in_millis()\n time.sleep(.02)\n return {'before':before,'after':c.get_remaining_time_in_millis(),'env':os.getenv('PAIR_SYNTHETIC_SENTINEL')}\n");
    assert.equal(python.status, "ok"); assert.ok(python.value.before > python.value.after); assert.equal(python.value.env, null);
  } finally {delete process.env.PAIR_SYNTHETIC_SENTINEL;}
});
test("handler exceptions include local stack evidence; unsupported return values fail", async () => {
  for (const [runtime, source, message] of [["node", "export const handler=()=>{throw new Error('synthetic boom')}", "synthetic boom"], ["python", "def lambda_handler(e,c):\n raise ValueError('synthetic boom')\n", "synthetic boom"], ["node", "export const handler=(a,b,c)=>c(null,{})", "callback"], ["node", "export const handler=()=>NaN", "finite"], ["node", "export const handler=()=>undefined", "JSON"], ["python", "async def lambda_handler(e,c):\n return {}\n", "synchronous"], ["python", "def lambda_handler(e,c):\n return float('nan')\n", "JSON"]]) {
    const result = await fixture(runtime, source); assert.equal(result.status, "error", JSON.stringify(result)); assert.match(result.error.message, new RegExp(message)); assert.ok(result.error.stack.length);
  }
});
test("timeouts stop synchronous Node loops and waiting Python invocations", async () => {
  assert.equal((await fixture("node", "export const handler=()=>{while(true){}}", {}, 200)).status, "timeout");
  assert.equal((await fixture("python", "import time\ndef lambda_handler(e,c):\n time.sleep(30)\n", {}, 200)).status, "timeout");
});
test("bounded logs, oversized results, process exits and missing envelopes remain distinguishable", async () => {
  const flooded = await fixture("node", "export const handler=()=>{while(true)console.log('x'.repeat(8192))}");
  assert.equal(flooded.status, "output_limit"); assert.ok(Buffer.byteLength(flooded.stdout) <= 65536);
  const huge = await fixture("node", "export const handler=()=> 'x'.repeat(262144)"); assert.equal(huge.status, "error"); assert.match(huge.error.message, /exceeds/);
  assert.equal((await fixture("node", "export const handler=()=>process.exit(7)")).status, "process_exit");
  assert.equal((await fixture("node", "export const handler=()=>process.exit(0)")).status, "protocol_error");
  assert.equal((await execute(resolve("does-not-exist"), [], {timeoutMs: 1000})).reason, "spawn_error");
});
test("bounded JSON rejects invalid bytes, excessive nesting, non-finite and ill-formed values", () => {
  for (const value of [Infinity, undefined, "\ud800", {"\udfff": 1}, JSON.parse('1e999')]) assert.throws(() => validateJson(value));
  let nested = {}; for (let i = 0; i < 34; i++) nested = {nested}; assert.throws(() => validateJson(nested));
  const dir = mkdtempSync(join(tmpdir(), "pair-json-")), path = join(dir, "event.json");
  try {
    for (const bytes of [Buffer.from([0xff]), Buffer.from(" ".repeat(262145)), Buffer.from('{"x":')]) {writeFileSync(path, bytes); assert.throws(() => readJson(path));}
    writeFileSync(path, '{"x":"🌎"}'); assert.deepEqual(readJson(path), {x: "🌎"});
  } finally {rmSync(dir, {recursive: true, force: true});}
});
test("unsupported responses are non-comparable, never a successful empty diff", async () => {
  const dir = mkdtempSync(join(tmpdir(), "pair-profile-")), handler = join(dir, "handler.mjs");
  writeFileSync(handler, 'export const handler=()=>({body:"missing explicit status"})');
  try {
    const report = await runLab({mode: "pair", runtime: "node", handler, event: http});
    assert.equal(report.passed, false); assert.equal(report.comparable, false); assert.equal(report.profileErrors.length, 2);
    assert.match(textReport(report), /differences: not comparable/);
  } finally {rmSync(dir, {recursive: true, force: true});}
});
test("clipping an error at a Unicode boundary preserves a readable handler error", async () => {
  const result = await fixture("node", "export const handler=()=>{throw new Error('x'.repeat(4095)+'🌎')}");
  assert.equal(result.status, "error"); assert.equal(result.error.message.length, 4095); assert.equal(result.error.message.isWellFormed(), true);
});
