import test from "node:test";
import assert from "node:assert/strict";
import {spawnSync} from "node:child_process";
import {mkdtempSync, readFileSync, rmSync, writeFileSync} from "node:fs";
import {tmpdir} from "node:os";
import {join, resolve} from "node:path";
import {localEnvironment} from "../lib/process.mjs";

function verifyReplay(t, broken) {
  const env = localEnvironment();
  const probe = spawnSync("python3", ["-B", "-c", `
import sys
try:
    import sqlite3
except ImportError:
    sys.exit(77)
sys.exit(0 if sqlite3.sqlite_version_info >= (3, 24, 0) else 77)
`], {encoding: "utf8", timeout: 5000, env});
  assert.ifError(probe.error);
  if (probe.status === 77) {
    t.skip("Python sqlite3 with SQLite 3.24+ is unavailable; synthetic persistence was NOT verified");
    return;
  }
  assert.equal(probe.status, 0, probe.stderr);

  const directory = mkdtempSync(join(tmpdir(), "pair-replay-"));
  t.after(() => rmSync(directory, {recursive: true, force: true}));
  const ledger = join(directory, "ledger.sqlite3"), handler = join(directory, "handler.py");
  const sameEvent = join(directory, "same-id.json"), freshEvent = join(directory, "fresh-id.json");
  const python = source => {
    const result = spawnSync("python3", ["-B", "-c", source, ledger], {encoding: "utf8", timeout: 5000, env});
    assert.ifError(result.error);
    assert.equal(result.status, 0, result.stderr);
    assert.equal(result.stderr, "");
    return result.stdout;
  };
  python(`
import sqlite3, sys
with sqlite3.connect(sys.argv[1]) as db:
    db.execute("CREATE TABLE ledger(event_id TEXT ${broken ? "" : "PRIMARY KEY"} NOT NULL, units INTEGER NOT NULL)")
`);
  writeFileSync(handler, `from pathlib import Path
import sqlite3

def lambda_handler(event, context):
    # The row is both the synthetic effect and its unique-ID guard.
    with sqlite3.connect(Path(__file__).parent / "ledger.sqlite3") as db:
        if ${broken ? "True" : "False"}:
            # Negative control: remember the ID for the response, but still write.
            seen = db.execute("SELECT 1 FROM ledger WHERE event_id = ?", (event["id"],)).fetchone()
            db.execute("INSERT INTO ledger(event_id, units) VALUES (?, ?)", (event["id"], event["units"]))
            inserted = seen is None
        else:
            result = db.execute(
                "INSERT INTO ledger(event_id, units) VALUES (?, ?) ON CONFLICT(event_id) DO NOTHING",
                (event["id"], event["units"]),
            )
            inserted = result.rowcount == 1
        db.commit()
    if inserted and event.get("throwAfterWrite", False):
        raise RuntimeError("synthetic failure after committed write")
    return {"id": event["id"], "inserted": inserted, "duplicate": not inserted}
`);
  writeFileSync(sameEvent, JSON.stringify({id: "synthetic-A", units: 7, throwAfterWrite: true}));
  writeFileSync(freshEvent, JSON.stringify({id: "synthetic-B", units: 11, throwAfterWrite: false}));
  const originalEvent = readFileSync(sameEvent);
  // Each observation is a separate process and fresh read-only connection,
  // independent of the handler and its reported result.
  const observe = () => JSON.parse(python(`
from pathlib import Path
import json, sqlite3, sys
with sqlite3.connect(Path(sys.argv[1]).as_uri() + "?mode=ro", uri=True) as db:
    print(json.dumps(db.execute("SELECT event_id, units FROM ledger ORDER BY event_id").fetchall()))
`));
  const invoke = (event, exit, status) => {
    const result = spawnSync(process.execPath,
      [resolve("cli.mjs"), "run", "python", handler, event, "--format", "json"],
      {encoding: "utf8", timeout: 10000, env: {...env, TMPDIR: directory, NODE_DISABLE_COMPILE_CACHE: "1"}});
    assert.ifError(result.error);
    assert.equal(result.status, exit, result.stdout + result.stderr);
    assert.equal(result.stderr, "");
    const report = JSON.parse(result.stdout);
    assert.equal(report.mode, "run"); assert.equal(report.runtime, "python");
    assert.equal(report.passed, status === "ok");
    assert.equal(report.invocations.length, 1);
    assert.equal(report.invocations[0].status, status);
    return report.invocations[0];
  };

  assert.deepEqual(observe(), []);
  const failed = invoke(sameEvent, 1, "error");
  assert.equal(failed.error.name, "RuntimeError");
  assert.equal(failed.error.message, "synthetic failure after committed write");
  const beforeReplay = observe();
  assert.deepEqual(beforeReplay, [["synthetic-A", 7]]);
  assert.deepEqual(readFileSync(sameEvent), originalEvent);

  // Explicit second CLI invocation of the identical event file; no retry loop.
  const replayed = invoke(sameEvent, 0, "ok");
  assert.deepEqual(replayed.value, {id: "synthetic-A", inserted: false, duplicate: true});
  assert.deepEqual(readFileSync(sameEvent), originalEvent);
  const afterReplay = observe();
  const rowsForA = afterReplay.filter(([id]) => id === "synthetic-A").length;
  const assertSingleEffect = () => assert.deepEqual(afterReplay, beforeReplay,
    "manual replay must not change the saved ledger");
  if (broken && process.env.LAMBDA_PAIR_REPLAY_GATE !== "1") {
    assert.equal(rowsForA, 2);
    assert.throws(assertSingleEffect, {code: "ERR_ASSERTION"});
  } else {
    assertSingleEffect();
  }
  t.diagnostic(`first exit 1, replay exit 0, replay returned duplicate=true; saved rows for A: ${rowsForA}`);

  const fresh = invoke(freshEvent, 0, "ok");
  assert.deepEqual(fresh.value, {id: "synthetic-B", inserted: true, duplicate: false});
  assert.deepEqual(observe(), [...afterReplay, ["synthetic-B", 11]]);
  t.diagnostic("fresh ID B wrote one row");
}

test("Python manual replay: guarded handler", t => verifyReplay(t, false));
test("Python manual replay: intentional duplicate writer", t => verifyReplay(t, true));
