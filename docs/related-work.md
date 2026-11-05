# Related work and project scope

Research date: November 5, 2026. Searches included "AWS SAM local invoke debugging
TypeScript", "serverless offline local invoke", "Lambda runtime interface emulator",
"lambda local debugger test events", and "Lambda base64 equivalence local testing".
Public documentation/READMEs were read for behavior and inspiration; implementations
were not cloned or copied. This is a bounded comparison, not an exhaustive novelty
search or a claim that nobody has built a similar tool.

| Tool/source | Documented scope and overlap | Our intended focus |
| --- | --- | --- |
| [AWS SAM local invoke](https://docs.aws.amazon.com/serverless-application-model/latest/developerguide/sam-cli-command-reference-sam-local-invoke.html) and [debugging](https://docs.aws.amazon.com/serverless-application-model/latest/developerguide/serverless-sam-cli-using-debugging.html) | Local function invocation, events and debugger attachment within the SAM workflow | A small direct-file harness for handlers, with a built-in request-body equivalence experiment |
| [lambda-local](https://www.npmjs.com/package/lambda-local) | Lightweight Node handler execution, context support, timeout options and inspector support | A shared paired-event report across Node/TypeScript, Python and a limited Java adapter |
| [Serverless Offline](https://github.com/dherault/serverless-offline) | Local emulation of Lambda/API Gateway features and development/debugging integrations | A bounded command-line experiment, without API routing or framework configuration |
| [Lambda Runtime Interface Emulator](https://github.com/aws/aws-lambda-runtime-interface-emulator) | Runtime/Extensions API proxy for local container-image testing | Direct local handlers and response comparisons, without claiming runtime/container emulation |

The concrete contribution is a paired plain-UTF-8/base64 HTTP API v2 body test.
Both cases carry identical decoded bytes and unchanged request metadata. Each
starts in a fresh process; the report separates logs, invocation failures,
timeouts and response differences. A deliberately broken handler and a corrected
handler demonstrate the test. Similar functionality may exist elsewhere;
the distinction is the focus and independently implemented workflow, not a claim
that these established tools cannot be configured to perform similar checks.

Implementation was written from scratch in this isolated folder: event pairing,
explicit-response comparison, runtime process adapters, examples and tests. Native
debuggers provide breakpoint machinery; this project does not claim to invent a
debugger engine. Standard runtime APIs and the pinned TypeScript development
compiler are dependencies, with licenses/notices in THIRD_PARTY_NOTICES.md.

Contract references (documentation only; fixtures are independently written):

- [HTTP API v2 event/response format](https://docs.aws.amazon.com/apigateway/latest/developerguide/http-api-develop-integrations-lambda.html).
- [Node context](https://docs.aws.amazon.com/lambda/latest/dg/nodejs-context.html) and
  [Python context](https://docs.aws.amazon.com/lambda/latest/dg/python-context.html).
- [Java handler signatures](https://docs.aws.amazon.com/lambda/latest/dg/java-handler.html),
  including generic Map handlers with optional context. The initial adapter targets
  the one-argument Map signature, not arbitrary POJOs or AWS core interfaces.
- [Node native TypeScript](https://nodejs.org/api/typescript.html) and
  [debugger](https://nodejs.org/api/debugger.html) support.

Verification must distinguish what ran on the Mac from CI. Node/TypeScript and
Python are available locally; no JDK is installed. Java support must be reported
as locally unverified, with its CI result stated only after observation. No AWS
deployment, SDK calls, private fixture data, or account changes are part of this
project. Runtime fidelity, IAM/VPC integration, warm reuse and other language
adapters are outside the initial scope.
