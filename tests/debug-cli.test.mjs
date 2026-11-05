import test from "node:test";
import assert from "node:assert/strict";
import {Session} from "node:inspector";
import {spawnSync} from "node:child_process";
import {readFileSync} from "node:fs";
import {resolve} from "node:path";
import {pathToFileURL} from "node:url";
import {invokeNode} from "../adapters/node-invoke.mjs";

test("Node inspector stops in the TypeScript handler and reads the event without opening a port", async () => {
  const session = new Session(); session.connect();
  const handler = resolve("examples/node/echo.ts");
  const lineNumber = readFileSync(handler, "utf8").split("\n").findIndex(line => line.includes("BREAKPOINT"));
  let paused = false, observed, evaluationError;
  const post = (method, params = {}) => new Promise((ok, fail) => session.post(method, params, (error, result) => error ? fail(error) : ok(result)));
  session.on("Debugger.paused", ({params}) => {
    paused = true;
    session.post("Debugger.evaluateOnCallFrame", {callFrameId: params.callFrames[0].callFrameId, expression: "event.body", returnByValue: true}, (error, result) => {
      evaluationError = error; observed = result?.result.value; session.post("Debugger.resume");
    });
  });
  try {
    await post("Debugger.enable"); await post("Debugger.setBreakpointByUrl", {url: pathToFileURL(handler).href, lineNumber});
    const event = JSON.parse(readFileSync("examples/events/http-v2.json"));
    const result = await invokeNode({handler, exportName: "handler", event, deadline: Number.MAX_SAFE_INTEGER});
    assert.equal(evaluationError, null); assert.equal(paused, true); assert.equal(observed, event.body); assert.equal(result.body, event.body);
  } finally {session.disconnect();}
});
test("Python pdb reaches the handler and inspects the same original event", () => {
  const handler = resolve("examples/python/echo.py");
  const line = readFileSync(handler, "utf8").split("\n").findIndex(item => item.includes("BREAKPOINT")) + 1;
  const result = spawnSync("python3", ["-m", "pdb", "debug-python.py", handler, "examples/events/http-v2.json"],
    {encoding: "utf8", timeout: 10000, input: `b ${handler}:${line}\nc\np event['body']\nc\nq\n`, env: {...process.env, PYTHONDONTWRITEBYTECODE: "1", PYTHONUTF8: "1"}});
  assert.equal(result.status, 0, result.stderr); assert.match(result.stdout, /Breakpoint 1/); assert.ok(result.stdout.includes(`echo.py(${line})lambda_handler()`), result.stdout); assert.match(result.stdout, /hello 🌎/); assert.match(result.stdout, /echo invocation/);
});
test("documented CLI examples and exit codes are machine-readable", () => {
  const run = (...args) => spawnSync(process.execPath, ["cli.mjs", ...args], {encoding: "utf8", timeout: 10000});
  const args = ["pair", "node", "examples/node/echo.ts", "examples/events/http-v2.json", "--format", "json"];
  const good = run(...args); assert.equal(good.status, 0, good.stderr); assert.equal(JSON.parse(good.stdout).passed, true);
  args[2] = "examples/node/broken.mjs";
  const bad = run(...args); assert.equal(bad.status, 1); assert.deepEqual(JSON.parse(bad.stdout).differences, ["/body"]);
  for (const options of [["--timeout-ms", "49"], ["--format", "yaml"], ["--timeout-ms", "3.5"], ["--export"], ["--format", "json", "--format", "text"]]) {
    const invalid = run(...args.slice(0, 4), ...options); assert.equal(invalid.status, 2); assert.equal(invalid.stdout, ""); assert.match(invalid.stderr, /error:/);
  }
  assert.equal(run("--help").status, 0);
});
