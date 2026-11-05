import {readJson} from "./lib/input.mjs";
import {runLab, textReport} from "./lib/lab.mjs";

const HELP = "Usage: node cli.mjs run|pair node|python|java HANDLER EVENT.json [--export NAME] [--timeout-ms 3000] [--format text|json]\n";
try {
  const args = process.argv.slice(2);
  if (args.length === 1 && args[0] === "--help") process.stdout.write(HELP);
  else {
    if (args.length < 4) throw new Error(HELP.trim());
    const [mode, runtime, handler, path] = args;
    let exportName, timeoutMs = 3000, format = "text";
    const seen = new Set();
    for (let index = 4; index < args.length; index += 2) {
      const flag = args[index], value = args[index + 1];
      if (seen.has(flag) || value === undefined) throw new Error("options need one value and cannot repeat");
      seen.add(flag);
      if (flag === "--export") exportName = value;
      else if (flag === "--timeout-ms" && /^[0-9]+$/.test(value)) timeoutMs = Number(value);
      else if (flag === "--format") format = value;
      else throw new Error("unknown or invalid option");
    }
    if (format !== "text" && format !== "json") throw new Error("format must be text or json");
    const report = await runLab({mode, runtime, handler, event: readJson(path), exportName, timeoutMs});
    process.stdout.write(format === "json" ? JSON.stringify(report, null, 2) + "\n" : textReport(report));
    process.exitCode = report.passed ? 0 : 1;
  }
} catch (error) {process.stderr.write(`error: ${error.message}\n`); process.exitCode = 2;}
