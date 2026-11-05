import {bodyText} from "../../src/contract.ts";
import type {HttpBodyEvent} from "../../src/contract.ts";

export async function handler(event: HttpBodyEvent) {
  const body = bodyText(event); // BREAKPOINT
  console.log("echo invocation");
  return {statusCode: 200, headers: {"content-type": "application/json"}, body};
}
