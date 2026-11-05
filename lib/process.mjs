import {spawn} from "node:child_process";

export function localEnvironment() {
  // No AWS, NODE_OPTIONS, .env, or arbitrary parent variables forwarded.
  return {PATH: process.env.PATH ?? "", LANG: "C.UTF-8", PYTHONUTF8: "1", PYTHONDONTWRITEBYTECODE: "1", TZ: "UTC"};
}
export function execute(command, args, {cwd, timeoutMs, limit = 65_536} = {}) {
  return new Promise(resolve => {
    const child = spawn(command, args, {cwd, env: localEnvironment(), stdio: ["ignore", "pipe", "pipe"], shell: false});
    let stdout = Buffer.alloc(0), stderr = Buffer.alloc(0), reason = null;
    const stop = why => {if (!reason) {reason = why; child.kill("SIGKILL"); child.stdout.destroy(); child.stderr.destroy();}};
    const timer = setTimeout(() => stop("timeout"), timeoutMs);
    const collect = (kind, chunk) => {
      const remaining = limit - stdout.length - stderr.length;
      if (kind === "stdout") stdout = Buffer.concat([stdout, chunk.subarray(0, Math.max(0, remaining))]);
      else stderr = Buffer.concat([stderr, chunk.subarray(0, Math.max(0, remaining))]);
      if (chunk.length > remaining) stop("output_limit");
    };
    child.stdout.on("data", chunk => collect("stdout", chunk));
    child.stderr.on("data", chunk => collect("stderr", chunk));
    child.on("error", error => {reason = "spawn_error"; stderr = Buffer.from(error.message);});
    child.on("close", (code, signal) => {
      clearTimeout(timer);
      resolve({code, signal, reason, stdout: stdout.toString("utf8"), stderr: stderr.toString("utf8")});
    });
  });
}
