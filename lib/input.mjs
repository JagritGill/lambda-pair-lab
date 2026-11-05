import {openSync, readSync, closeSync} from "node:fs";

export function readJson(path, limit = 262_144) {
  const buffer = Buffer.alloc(limit + 1), fd = openSync(path, "r");
  let count = 0;
  try {
    while (count < buffer.length) {
      const read = readSync(fd, buffer, count, buffer.length - count, null);
      if (!read) break;
      count += read;
    }
  } finally {closeSync(fd);}
  if (count > limit) throw new Error("JSON input exceeds byte limit");
  const text = new TextDecoder("utf-8", {fatal: true, ignoreBOM: true}).decode(buffer.subarray(0, count));
  const value = JSON.parse(text);
  validateJson(value);
  return value;
}
export function validateJson(value) {
  let nodes = 0;
  function visit(item, depth) {
    if (++nodes > 20_000 || depth > 32) throw new Error("JSON structural limits exceeded");
    if (typeof item === "string") {if (!item.isWellFormed()) throw new Error("JSON contains unpaired surrogates");}
    else if (typeof item === "number") {if (!Number.isFinite(item)) throw new Error("JSON number must be finite");}
    else if (item && typeof item === "object") {
      for (const [key, child] of Object.entries(item)) {if (!key.isWellFormed()) throw new Error("JSON key contains unpaired surrogates"); visit(child, depth + 1);}
    } else if (item !== null && typeof item !== "boolean") throw new Error("handler must return JSON data");
  }
  visit(value, 0);
}
