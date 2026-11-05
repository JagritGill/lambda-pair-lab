import test from "node:test";
import assert from "node:assert/strict";
import {pairEvents, bodyText, encodeBase64, decodeBase64, normalizeResponse as normal, responseDifferences as diff} from "../src/contract.ts";

const event = body => ({version: "2.0", body, isBase64Encoded: false, requestContext: {http: {method: "POST"}}, cookies: ["a=b"]});
test("paired Unicode bodies preserve bytes, metadata and independent copies", () => {
  for (const text of ["", "hello", "🌎\u0000é", "\ufeffkeep BOM", "\n\r\t"]) {
    const source = event(text), saved = structuredClone(source), [plain, encoded] = pairEvents(source);
    assert.deepEqual(plain, source);
    assert.equal(encoded.body, Buffer.from(text).toString("base64"));
    assert.equal(bodyText(encoded), text);
    assert.deepEqual(pairEvents(encoded), [plain, encoded]);
    encoded.requestContext.http.method = "GET";
    assert.deepEqual(source, saved); assert.equal(plain.requestContext.http.method, "POST");
  }
});
test("base64 codec agrees with independent Node Buffer for all one- and two-byte values", () => {
  for (let value = 0; value < 65536; value++) {
    const bytes = Uint8Array.of(value >> 8, value & 255), expected = Buffer.from(bytes).toString("base64");
    assert.equal(encodeBase64(bytes), expected); assert.deepEqual(decodeBase64(expected), bytes);
    if (value < 256) assert.equal(encodeBase64(Uint8Array.of(value)), Buffer.from([value]).toString("base64"));
  }
});
test("reject malformed profiles, noncanonical base64, lone surrogates and binary request bodies", () => {
  for (const body of ["YQ", "YR==", "YQ==\n", "____", "=", "YQ==="]) assert.throws(() => decodeBase64(body));
  for (const value of [null, [], {}, {...event("a"), version: "1.0"}, {...event("a"), isBase64Encoded: 1}, event(null), event("\ud800"), {...event("/w=="), isBase64Encoded: true}]) assert.throws(() => pairEvents(value));
});
test("HTTP response comparison normalizes encoding and header names, preserves meaningful differences", () => {
  const a = normal({statusCode: 200, body: "🌎", headers: {"X-A": "a", "X-B": "b"}, cookies: ["a=1", "b=2"]});
  const b = normal({statusCode: 200, body: Buffer.from("🌎").toString("base64"), isBase64Encoded: true, headers: {"x-b": "b", "x-a": "a"}, cookies: ["a=1", "b=2"]});
  assert.deepEqual(diff(a, b), []);
  assert.deepEqual(diff(a, normal({statusCode: 201, body: "x", headers: {"x-a": "different"}, cookies: ["b=2", "a=1"]})), ["/statusCode", "/headers/x-a", "/headers/x-b", "/cookies", "/body"]);
  assert.deepEqual(diff(normal({statusCode: 204}), normal({statusCode: 204, body: "", headers: {}, cookies: []})), []);
  assert.deepEqual(diff(normal({statusCode: 200, body: "/w==", isBase64Encoded: true}), normal({statusCode: 200, body: "/w==", isBase64Encoded: true})), []);
});
test("explicit response profile rejects ambiguous fields and malformed headers/cookies", () => {
  for (const patch of [{statusCode: "200"}, {statusCode: 600}, {statusCode: 200.5}, {body: null}, {headers: null}, {cookies: null}, {isBase64Encoded: 1}, {body: "\ud800"}, {headers: {A: "1", a: "2"}}, {headers: {"bad key": "x"}}, {headers: {A: "x\r\ny"}}, {cookies: ["a\n"]}, {extra: true}, {body: "YQ", isBase64Encoded: true}]) assert.throws(() => normal({statusCode: 200, ...patch}));
  assert.throws(() => normal("inferred Gateway response is outside our profile"));
  assert.deepEqual(Object.keys(normal({statusCode: 200, headers: JSON.parse('{"__proto__":"safe"}')}).headers), ["__proto__"]);
});
