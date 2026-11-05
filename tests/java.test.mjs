import test from "node:test";
import assert from "node:assert/strict";
import {spawnSync} from "node:child_process";
import {mkdtempSync, rmSync, writeFileSync} from "node:fs";
import {tmpdir} from "node:os";
import {join, resolve} from "node:path";
import {readJson} from "../lib/input.mjs";
import {runLab} from "../lib/lab.mjs";
import {prepare} from "../lib/runtime.mjs";
import {execute, localEnvironment} from "../lib/process.mjs";

const probe = spawnSync("javac", ["-version"], {encoding: "utf8", timeout: 5000, env: localEnvironment()});
const major = Number((probe.stdout + probe.stderr).match(/javac (\d+)/)?.[1]);
const available = probe.status === 0 && major >= 17;
test("Java JDK prerequisite (mandatory in CI)", t => {
  if (!available && process.env.REQUIRE_JAVA !== "1") {t.skip("JDK 17+ is not installed; Java was NOT locally verified"); return;}
  assert.ok(available, "REQUIRE_JAVA=1 requires an available JDK 17+");
});
test("Java Map handler compiles, logs and passes the HTTP body pair", {skip: !available}, async () => {
  const report = await runLab({mode: "pair", runtime: "java", handler: "examples/java/EchoHandler.java", event: readJson("examples/events/http-v2.json")});
  assert.equal(report.passed, true, JSON.stringify(report)); assert.ok(report.invocations.every(item => item.stdout.includes("echo invocation")));
});
test("Java JSON bridge rejects malformed inputs independently of the controller", {skip: !available}, async () => {
  const dir = mkdtempSync(join(tmpdir(), "pair-java-json-"));
  try {
    const compiled = await execute("javac", ["--release", "17", "-encoding", "UTF-8", "-Xlint:all", "-Werror", "-d", dir, resolve("adapters/java/MiniJson.java"), resolve("tests/java/JsonBridgeCheck.java")], {timeoutMs: 20000});
    assert.equal(compiled.code, 0, compiled.stderr);
    const result = await execute("java", ["-cp", dir, "JsonBridgeCheck"], {timeoutMs: 5000});
    assert.equal(result.code, 0, result.stderr); assert.match(result.stdout, /boundary checks passed/);
  } finally {rmSync(dir, {recursive: true, force: true});}
});
test("Java static Map handlers round-trip values and return error stacks and timeouts", {skip: !available}, async () => {
  const dir = mkdtempSync(join(tmpdir(), "pair-java-invoke-")), path = join(dir, "Probe.java");
  writeFileSync(path, 'import java.util.Map; public class Probe { public static Object handleRequest(Map<String,Object> event) { if(event.containsKey("fail")) throw new IllegalArgumentException("synthetic boom"); if(event.containsKey("loop")) {while(true){}} return event; } }');
  let adapter;
  try {
    adapter = await prepare("java", path);
    const value = {unicode: "🌎\u0000\n", number: -125.25, nested: [true, false, null, {x: "quoted\"\\"}], empty: {}};
    const result = await adapter.invoke(value); assert.equal(result.status, "ok", JSON.stringify(result)); assert.deepEqual(result.value, value);
    const error = await adapter.invoke({fail: true}); assert.equal(error.status, "error"); assert.match(error.error.message, /synthetic boom/); assert.match(error.error.stack, /Probe.handleRequest/);
    assert.equal((await adapter.invoke({loop: true}, 500)).status, "timeout");
    const nonObject = await adapter.invoke([]); assert.equal(nonObject.status, "error"); assert.match(nonObject.error.message, /object event/);
  } finally {adapter?.dispose(); rmSync(dir, {recursive: true, force: true});}
});
