import {pathToFileURL} from "node:url";

export async function invokeNode(request) {
  const module = await import(pathToFileURL(request.handler).href);
  const handler = module[request.exportName] ?? module.default?.[request.exportName];
  if (typeof handler !== "function") throw new Error("named handler export is not a function");
  if (handler.length > 2) throw new Error("callback handlers are unsupported; use a return value or Promise");
  const context = {
    awsRequestId: "local-pair-invocation", functionName: "local-handler", functionVersion: "$LATEST",
    invokedFunctionArn: "arn:aws:lambda:local:000000000000:function:local-handler",
    memoryLimitInMB: "128", logGroupName: "local", logStreamName: "local",
    getRemainingTimeInMillis: () => Math.max(0, request.deadline - Date.now()),
  };
  return await handler(request.event, context);
}
