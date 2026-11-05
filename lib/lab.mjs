import {prepare} from "./runtime.mjs";
import {pairEvents, normalizeResponse, responseDifferences} from "../src/contract.ts";

export async function runLab({mode, runtime, handler, event, exportName, timeoutMs = 3000}) {
  if (mode !== "run" && mode !== "pair") throw new Error("mode must be run or pair");
  if (!Number.isInteger(timeoutMs) || timeoutMs < 50 || timeoutMs > 30_000) throw new Error("timeout-ms must be an integer from 50 to 30000");
  const events = mode === "pair" ? pairEvents(event) : [event];
  const adapter = await prepare(runtime, handler, exportName);
  try {
    const invocations = [];
    for (const [index, input] of events.entries()) {
      invocations.push({variant: mode === "pair" ? ["plain", "base64"][index] : "original", ...await adapter.invoke(input, timeoutMs)});
    }
    if (mode === "run") return {mode, runtime, passed: invocations[0].status === "ok", invocations};
    const normalized = [], profileErrors = [];
    for (const invocation of invocations) {
      if (invocation.status !== "ok") {profileErrors.push({variant: invocation.variant, message: "invocation did not return successfully"}); continue;}
      try {normalized.push(normalizeResponse(invocation.value));}
      catch (error) {profileErrors.push({variant: invocation.variant, message: error.message});}
    }
    const differences = profileErrors.length ? [] : responseDifferences(normalized[0], normalized[1]);
    return {mode, runtime, passed: profileErrors.length === 0 && differences.length === 0,
      comparable: profileErrors.length === 0, differences, profileErrors, invocations};
  } finally {adapter.dispose();}
}
export function textReport(report) {
  const lines = [`${report.mode} (${report.runtime}): ${report.passed ? "PASS" : "FAIL"}`];
  for (const invocation of report.invocations) {
    lines.push(`${invocation.variant}: ${invocation.status}`);
    if (invocation.status === "ok") lines.push("response: " + JSON.stringify(invocation.value));
    if (invocation.error) lines.push("error: " + JSON.stringify(invocation.error));
    if (invocation.stdout) lines.push("stdout:\n" + invocation.stdout.trimEnd());
    if (invocation.stderr) lines.push("stderr:\n" + invocation.stderr.trimEnd());
  }
  if (report.mode === "pair") {
    lines.push("differences: " + (report.comparable ? (report.differences.join(", ") || "none") : "not comparable"));
    for (const error of report.profileErrors) lines.push(`${error.variant} profile: ${error.message}`);
  }
  lines.push("Local trusted code only; no AWS runtime or isolation guarantees.");
  return lines.join("\n") + "\n";
}
