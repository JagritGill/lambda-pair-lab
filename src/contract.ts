/** Narrow explicit-response profile, not an API Gateway emulator. */
export interface HttpBodyEvent {version: "2.0"; body: string; isBase64Encoded: boolean; [key: string]: unknown}

function object(value: unknown): Record<string, unknown> {
  if (value === null || typeof value !== "object" || Array.isArray(value)) throw new Error("expected an object");
  return value as Record<string, unknown>;
}
function string(value: unknown): string {
  if (typeof value !== "string" || !value.isWellFormed()) throw new Error("expected a well-formed Unicode string");
  return value;
}
export function encodeBase64(bytes: Uint8Array): string {
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary);
}
export function decodeBase64(value: string): Uint8Array {
  if (!/^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/.test(value)) throw new Error("expected padded standard base64");
  const bytes = Uint8Array.from(atob(value), character => character.charCodeAt(0));
  if (encodeBase64(bytes) !== value) throw new Error("non-canonical base64 padding bits");
  return bytes;
}
export function bodyText(event: HttpBodyEvent): string {
  return event.isBase64Encoded ? new TextDecoder("utf-8", {fatal: true, ignoreBOM: true}).decode(decodeBase64(event.body)) : string(event.body);
}
export function pairEvents(value: unknown): [HttpBodyEvent, HttpBodyEvent] {
  const event = object(value);
  if (event.version !== "2.0" || typeof event.isBase64Encoded !== "boolean") throw new Error("pair requires HTTP API v2 with isBase64Encoded boolean");
  const input = {...event, version: "2.0", body: string(event.body), isBase64Encoded: event.isBase64Encoded} as HttpBodyEvent;
  const text = bodyText(input);
  return [{...structuredClone(input), body: text, isBase64Encoded: false},
          {...structuredClone(input), body: encodeBase64(new TextEncoder().encode(text)), isBase64Encoded: true}];
}

export interface NormalResponse {statusCode: number; headers: Record<string, string>; cookies: string[]; bodyBase64: string}
export function normalizeResponse(value: unknown): NormalResponse {
  const response = object(value);
  const allowed = ["statusCode", "headers", "cookies", "body", "isBase64Encoded"];
  if (Object.keys(response).some(key => !allowed.includes(key))) throw new Error("unsupported response field in explicit HTTP profile");
  if (typeof response.statusCode !== "number" || !Number.isInteger(response.statusCode) || response.statusCode < 100 || response.statusCode > 599) {
    throw new Error("explicit statusCode must be an integer from 100 to 599");
  }
  if (response.isBase64Encoded !== undefined && typeof response.isBase64Encoded !== "boolean") throw new Error("response isBase64Encoded must be boolean");
  const body = string(Object.hasOwn(response, "body") ? response.body : "");
  const bytes = response.isBase64Encoded === true ? decodeBase64(body) : new TextEncoder().encode(body);
  const headers: Record<string, string> = Object.create(null) as Record<string, string>;
  for (const [key, value] of Object.entries(object(Object.hasOwn(response, "headers") ? response.headers : {}))) {
    const lower = key.toLowerCase();
    if (!/^[!#$%&'*+.^_`|~0-9A-Za-z-]+$/.test(key) || Object.hasOwn(headers, lower)) throw new Error("invalid or case-colliding response header");
    const text = string(value);
    if (/[\u0000-\u001f\u007f]/u.test(text)) throw new Error("control character in response header");
    headers[lower] = text;
  }
  const cookies = Object.hasOwn(response, "cookies") ? response.cookies : [];
  if (!Array.isArray(cookies)) throw new Error("cookies must be a string array");
  const checked = Array.from(cookies, cookie => {
    const text = string(cookie);
    if (/[\u0000-\u001f\u007f]/u.test(text)) throw new Error("control character in response cookie");
    return text;
  });
  return {statusCode: response.statusCode, headers: Object.fromEntries(Object.entries(headers).sort()), cookies: checked, bodyBase64: encodeBase64(bytes)};
}
export function responseDifferences(left: NormalResponse, right: NormalResponse): string[] {
  const differences = [];
  if (left.statusCode !== right.statusCode) differences.push("/statusCode");
  for (const key of [...new Set([...Object.keys(left.headers), ...Object.keys(right.headers)])].sort()) {
    if (left.headers[key] !== right.headers[key]) differences.push("/headers/" + key.replaceAll("~", "~0").replaceAll("/", "~1"));
  }
  if (JSON.stringify(left.cookies) !== JSON.stringify(right.cookies)) differences.push("/cookies");
  if (left.bodyBase64 !== right.bodyBase64) differences.push("/body");
  return differences;
}
