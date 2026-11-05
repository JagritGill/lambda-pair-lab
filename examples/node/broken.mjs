// Deliberate bug: ignores isBase64Encoded. The pair test should fail.
export function handler(event) {
  return {statusCode: 200, body: event.body};
}
