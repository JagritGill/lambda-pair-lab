import {mkdtempSync, mkdirSync, rmSync, writeFileSync, statSync} from "node:fs";
import {tmpdir} from "node:os";
import {basename, dirname, extname, join, resolve} from "node:path";
import {fileURLToPath} from "node:url";
import {execute} from "./process.mjs";
import {readJson, validateJson} from "./input.mjs";

const ROOT = fileURLToPath(new URL("../", import.meta.url));
export const ADAPTERS = {
  node: {suffixes: [".mjs", ".cjs", ".js", ".ts"], defaultExport: () => "handler"},
  python: {suffixes: [".py"], defaultExport: () => "lambda_handler"},
  java: {suffixes: [".java"], defaultExport: path => basename(path, ".java") + "::handleRequest"},
};

export async function prepare(runtime, handlerPath, exportName) {
  const adapter = ADAPTERS[runtime];
  if (!adapter) throw new Error("runtime must be node, python, or java");
  const handler = resolve(handlerPath);
  if (!adapter.suffixes.includes(extname(handler)) || !statSync(handler).isFile()) throw new Error("handler file has an unsupported extension/type");
  exportName ??= adapter.defaultExport(handler);
  const pattern = runtime === "java" ? /^[A-Za-z_$][\w$]*(?:\.[A-Za-z_$][\w$]*)*::[A-Za-z_$][\w$]*$/ : /^[A-Za-z_$][\w$]*$/;
  if (!pattern.test(exportName)) throw new Error("invalid named handler export");
  const directory = mkdtempSync(join(tmpdir(), "lambda-pair-"));
  const dispose = () => rmSync(directory, {recursive: true, force: true});
  try {
    let command, args;
    if (runtime === "node") {command = process.execPath; args = [join(ROOT, "adapters/node-worker.mjs")];}
    else if (runtime === "python") {command = "python3"; args = [join(ROOT, "adapters/python_worker.py")];}
    else {
      const build = join(directory, "classes"); mkdirSync(build);
      const compiled = await execute("javac", ["--release", "17", "-encoding", "UTF-8", "-d", build,
        join(ROOT, "adapters/java/MiniJson.java"), join(ROOT, "adapters/java/LambdaPairWorker.java"), handler],
        {cwd: dirname(handler), timeoutMs: 20_000});
      if (compiled.code !== 0 || compiled.reason) throw new Error("Java preparation failed: JDK 17+ is required; " + compiled.stderr.slice(0, 4096));
      command = "java"; args = ["-cp", build, "LambdaPairWorker"];
    }
    let sequence = 0;
    return {dispose, async invoke(event, timeoutMs = 3000) {
      if (!Number.isInteger(timeoutMs) || timeoutMs < 50 || timeoutMs > 30_000) throw new Error("timeout-ms must be an integer from 50 to 30000");
      validateJson(event);
      const id = ++sequence, request = join(directory, `request-${id}.json`), response = join(directory, `response-${id}.json`);
      const data = JSON.stringify({handler, exportName, event, deadline: Date.now() + timeoutMs});
      if (Buffer.byteLength(data) > 524_288) throw new Error("invocation request exceeds byte limit");
      writeFileSync(request, data, {flag: "wx", mode: 0o600});
      const processResult = await execute(command, [...args, request, response], {cwd: dirname(handler), timeoutMs});
      const logs = {stdout: processResult.stdout, stderr: processResult.stderr};
      if (processResult.reason) return {status: processResult.reason, ...logs};
      if (processResult.code !== 0) return {status: "process_exit", code: processResult.code, signal: processResult.signal, ...logs};
      try {
        const envelope = readJson(response, 262_144);
        if (envelope?.ok === true && Object.hasOwn(envelope, "value")) return {status: "ok", value: envelope.value, ...logs};
        if (envelope?.ok === false && typeof envelope.error?.message === "string") return {status: "error", error: envelope.error, ...logs};
        throw new Error("invalid worker result envelope");
      } catch (error) {return {status: "protocol_error", error: {message: error.message}, ...logs};}
    }};
  } catch (error) {dispose(); throw error;}
}
