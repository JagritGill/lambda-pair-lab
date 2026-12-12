import {readFileSync, readdirSync, lstatSync} from "node:fs";
import {join, relative, resolve} from "node:path";
import {fileURLToPath, pathToFileURL} from "node:url";

export const INVENTORY = [
  ".github/workflows/ci.yml", ".gitignore", "AGENTS.md", "LICENSE", "README.md", "THIRD_PARTY_NOTICES.md",
  "adapters/java/LambdaPairWorker.java", "adapters/java/MiniJson.java", "adapters/node-invoke.mjs",
  "adapters/node-worker.mjs", "adapters/python_worker.py", "cli.mjs", "debug-python.py", "debug.mjs",
  "docs/architecture.md", "docs/related-work.md", "examples/events/http-v2.json", "examples/events/sqs.json",
  "examples/java/EchoHandler.java", "examples/node/broken.mjs", "examples/node/echo.mjs", "examples/node/echo.ts",
  "examples/python/echo.py", "examples/python/sqs.py", "lib/input.mjs", "lib/lab.mjs", "lib/process.mjs",
  "lib/runtime.mjs", "package-lock.json", "package.json", "scripts/check-release.mjs", "src/contract.ts",
  "tests/contract.test.mjs", "tests/debug-cli.test.mjs", "tests/java.test.mjs", "tests/java/JsonBridgeCheck.java",
  "tests/release.test.mjs", "tests/replay.test.mjs", "tests/runtime.test.mjs", "tsconfig.json",
].sort();

export function findings(text) {
  const patterns = [
    ["private-key", /-----BEGIN (?:[A-Z]+ )?PRIVATE KEY-----/],
    ["aws-access-id", /\b(?:AKIA|ASIA)[A-Z0-9]{16}\b/],
    ["github-token", /\b(?:gh[pousr]_[A-Za-z0-9]{20,}|github_pat_[A-Za-z0-9_]{20,})\b/],
    ["private-path", /(?:\/Users\/[^/\s]+\/|\/home\/[^/\s]+\/|[A-Z]:\\Users\\)/],
    ["credential-url", /https?:\/\/[^\s/:]+:[^\s/@]+@/],
  ];
  return patterns.filter(([, pattern]) => pattern.test(text)).map(([name]) => name);
}
export function check(root = fileURLToPath(new URL("../", import.meta.url))) {
  const actual = [];
  function walk(directory) {
    for (const entry of readdirSync(directory)) {
      if ([".git", "node_modules", "out", "__pycache__", ".DS_Store"].includes(entry)) continue;
      const path = join(directory, entry), info = lstatSync(path);
      if (info.isSymbolicLink()) throw new Error("symlink outside release scope: " + relative(root, path));
      if (info.isDirectory()) walk(path);
      else if (/\.(?:pyc|class)$/.test(entry)) continue;
      else if (info.isFile()) actual.push(relative(root, path).split("\\").join("/"));
      else throw new Error("non-regular release input");
    }
  }
  walk(root); actual.sort();
  if (JSON.stringify(actual) !== JSON.stringify(INVENTORY)) throw new Error("release inventory mismatch: " + JSON.stringify({missing: INVENTORY.filter(x => !actual.includes(x)), unexpected: actual.filter(x => !INVENTORY.includes(x))}));
  let links = 0;
  for (const name of INVENTORY) {
    const bytes = readFileSync(join(root, name));
    if (bytes.length > 1_048_576 || bytes.includes(0)) throw new Error("unexpected large/binary file: " + name);
    const text = new TextDecoder("utf-8", {fatal: true}).decode(bytes);
    const found = findings(text); if (found.length) throw new Error(name + ": " + found.join(", "));
    if (name.endsWith(".md")) {
      for (const match of text.matchAll(/\[[^\]]+\]\(([^)]+)\)/g)) {
        const target = match[1]; if (/^(?:https?:|#)/.test(target)) continue;
        const path = resolve(root, name, "..", target.split("#")[0]);
        if (!path.startsWith(resolve(root) + "/") || !lstatSync(path).isFile()) throw new Error("invalid local doc link: " + target);
        links++;
      }
    }
  }
  const pkg = JSON.parse(readFileSync(join(root, "package.json"))), lock = JSON.parse(readFileSync(join(root, "package-lock.json")));
  if (pkg.dependencies || JSON.stringify(pkg.devDependencies) !== '{"typescript":"6.0.3"}' || lock.packages["node_modules/typescript"].version !== "6.0.3" || Object.keys(lock.packages).length !== 2) throw new Error("dependency scope changed; review licenses and inventory");
  return {files: actual.length, localLinks: links};
}
if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  try {const result = check(); console.log(`Release checks passed: ${result.files} files, ${result.localLinks} local links; manual provenance review still required.`);}
  catch (error) {console.error(error.message); process.exitCode = 1;}
}
