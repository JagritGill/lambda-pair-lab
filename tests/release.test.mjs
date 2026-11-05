import test from "node:test";
import assert from "node:assert/strict";
import {findings, check, INVENTORY} from "../scripts/check-release.mjs";

test("release scope and documentation links match the reviewed inventory", () => {
  assert.equal(check().files, INVENTORY.length);
});
test("release patterns detect synthetic credential shapes without embedding credentials", () => {
  for (const text of ["AK" + "IA" + "X".repeat(16), "gh" + "p_" + "x".repeat(30), "-----BEGIN " + "PRIVATE KEY-----", "/Us" + "ers/example/project/", "https://" + "user:password@example.invalid"]) assert.ok(findings(text).length);
  assert.deepEqual(findings("synthetic event, public documentation and ordinary text"), []);
});
