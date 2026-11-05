export async function handler(event) {
  console.log("echo invocation");
  const body = event.isBase64Encoded ? Buffer.from(event.body, "base64").toString("utf8") : event.body;
  return {statusCode: 200, headers: {"content-type": "application/json"}, body};
}
