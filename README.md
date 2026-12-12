# lambda-pair-lab

Run trusted Lambda-style handlers locally, inspect responses/logs/errors, and
catch body-decoding bugs with a **paired HTTP API v2 request**: identical bytes,
once plain UTF-8 and once base64. Node.js, TypeScript, Python and a small Java
Map-handler adapter share one report and exit-code contract.

The [saved-state replay demo](#interview-demo-a-successful-replay-can-still-duplicate-a-write)
shows why a successful response alone cannot prove a retry was safe.

This is an independently built handler harness, not an AWS emulator. It needs
no AWS account, Docker, paid service or runtime packages. Native Node/Python
debuggers provide breakpoints. [Related work and distinctions](docs/related-work.md)
compare SAM, lambda-local, Serverless Offline and the Runtime Interface Emulator.

## Try the decoding experiment

Use Node 24.4+ (required for the controller and native erasable TypeScript).
Run from this folder; no npm install is needed to run these examples:

```sh
node cli.mjs pair node examples/node/echo.ts examples/events/http-v2.json
node cli.mjs pair node examples/node/echo.mjs examples/events/http-v2.json
node cli.mjs pair node examples/node/broken.mjs examples/events/http-v2.json
```

The first two exit 0 with `pair (node): PASS`, two `ok` invocations and
`differences: none`. Each response body is `{"message":"hello 🌎"}`.
The third intentionally exits 1: the handler forgot to decode base64.
Its report says `pair (node): FAIL` and `differences: /body`.

```sh
# Python 3.11+ on PATH
node cli.mjs pair python examples/python/echo.py examples/events/http-v2.json
node cli.mjs run python examples/python/sqs.py examples/events/sqs.json --format json

# JDK 17+ (both javac and java) on PATH; compilation uses a temporary folder
node cli.mjs pair java examples/java/EchoHandler.java examples/events/http-v2.json
```

The Python SQS example returns `{"count":1,"messages":["hello queue"]}`.
All events are synthetic. `run` passes through one JSON event. `pair` requires
version `2.0`, a string `body` and boolean `isBase64Encoded`, then creates two
fresh-process invocations without mutating the input file.

## Interview demo: a successful replay can still duplicate a write

From the repository root, run the synthetic integration tests from
`npm test`. No package install, credentials, or service is needed.

```sh
node --test tests/replay.test.mjs
```

Both variants save event A, throw an error, and return the **same success**
on manual replay of A. Fresh read-only SQLite queries tell them apart:

| Handler | First CLI exit | Replay CLI exit | Saved rows for A after replay |
| --- | ---: | ---: | ---: |
| Guarded | 1 | 0 | 1 |
| Intentionally broken | 1 | 0 | 2 |

A fresh event B still writes one row. Both tests should pass: the negative
control expects the saved-state assertion to catch the duplicate. To see
that assertion fail instead of treating the duplicate as expected, run:

```sh
LAMBDA_PAIR_REPLAY_GATE=1 node --test --test-name-pattern='intentional duplicate writer' tests/replay.test.mjs
# Expected exit 1: the handler reported success but changed the ledger.
```

The demo uses Python's standard-library `sqlite3` with SQLite 3.24+. If
unavailable, the replay tests explicitly skip rather than verify anything;
missing Python or other execution failures still fail.

This is sequential, local manual replay. In the guarded variant, the row
is both the synthetic effect and its ID guard. This does not emulate AWS
retries, concurrency, power-loss durability, or atomicity with a separate
external effect.

## Handler contracts

| Runtime | Supported entry point | Scope |
| --- | --- | --- |
| Node/TypeScript | Named `handler(event, context)`, return JSON or a Promise; ESM or CommonJS | `.mjs`, `.js`, `.cjs`, `.ts`; erasable TS only, no bundler, JSX or tsconfig path aliases; callbacks unsupported |
| Python | `lambda_handler(event, context)` | Synchronous return of JSON data; local imports supported; no dependency installer or SDK |
| Java | Public `handleRequest(Map<String,Object>)` method | Static or public no-argument constructor; one `.java` source plus our bridge, Java 17 language target; JSON-compatible Map/List/scalars, no context, POJO mapping, Maven, AWS interfaces or dependency classpath |

Use `--export name` to select another Node/Python function, or
`--export package.ClassName::method` for Java. Node/Python receive a **partial
synthetic context**, including remaining-time methods; memory size is metadata,
not an enforced limit. Java receives one object event, with numbers represented
as `BigDecimal` inside the handler. The Node controller still parses all JSON
numbers as IEEE-754 doubles: encode large IDs/exact decimals as strings.

`--timeout-ms N` allows 50–30000 ms per invocation (default 3000). Startup counts
toward the budget; Java compilation has a separate 20-second limit.
`--format json` preserves structured results, captured stdout/stderr and errors.
Exit 0 means success/equivalence, 1 means invocation failure or failed pair,
and 2 means invalid input/preparation failure (including a missing JDK).

## Breakpoints

For a Node/TypeScript handler:

```sh
node --inspect-brk=127.0.0.1:9229 debug.mjs examples/node/echo.ts examples/events/http-v2.json
```

Attach a local Node debugger to port 9229, set a breakpoint on the line marked
`BREAKPOINT` in the handler, then continue and inspect `event.body`. Stop the
debugger when finished; never expose its port to a network. The automated test
uses an in-process inspector session to verify this source breakpoint and value,
without opening a port.

For Python:

```sh
python3 -m pdb debug-python.py examples/python/echo.py examples/events/http-v2.json
```

At the pdb prompt enter `b examples/python/echo.py:5`, `c`, `p event['body']`,
then `c` and `q`. The suite verifies that pdb reaches this handler.
These direct debug wrappers intentionally have **no deadline or log cap**,
inherit the shell environment and retain their process state. Use synthetic
events and trusted handlers. Unlike the normal runner, they do not forcibly
terminate background work. Java currently provides invocation/log/error-stack
diagnostics, **not a breakpoint wrapper**. Other Lambda languages are not yet
implemented; the [adapter design](docs/architecture.md) explains extension points.

## What a pair means

Only request `body` and `isBase64Encoded` change. The profile compares explicit
HTTP responses by status code, decoded body **bytes**, header names ignoring
case/order, exact header values, and ordered cookies. Logs are visible but do
not affect equivalence. Unsupported response fields or failed invocations make
the pair non-comparable and fail the check; an empty differences list then does
not mean success. Use `passed` and `comparable` in JSON reports.

The example assumes encoding-independent application behavior. A handler that
intentionally returns the encoding flag, emits timestamps/random values, or
depends on warm state may differ legitimately. This is a diagnostic experiment,
not a proof of semantic equivalence. Binary request bodies that cannot decode
as UTF-8 are rejected; binary responses can be compared as bytes. Base64 must
be canonical padded standard base64. Bodies containing JSON are compared as
bytes, without semantic JSON normalization.

## Verification and development

```sh
npm test
npm run check:release
npm run demo
# Development compiler only; installs the pinned TypeScript package
npm ci --ignore-scripts --no-audit --no-fund
npm run check:types
# Require Java instead of accepting explicit local skips
REQUIRE_JAVA=1 npm test
```

Node 24.4.1, Python 3.15.0, strict TypeScript 6.0.3, Node inspector and pdb were
verified on the development Mac. **There is no local JDK**: Java tests explicitly
skip there. The [CI workflow](.github/workflows/ci.yml) requires Java and checks
Node 24/Python 3.11/Java 17 and Node 26/Python 3.15/Java 21 on Ubuntu.
Consult the [actual CI results](https://github.com/JagritGill/lambda-pair-lab/actions)
for the revision you use; configured jobs are not evidence of success.

Tests include 65,536 two-byte codec comparisons against Node Buffer, real child
processes, a known broken handler, native debugger inspection, timeouts, errors,
output limits, fresh state and JSON boundaries. Java tests compile/run the Map
example, round-trip structured values, exercise exceptions/timeouts and test the
JSON bridge independently. Static TypeScript checking covers `src/contract.ts`
and the TypeScript example; JavaScript/Python rely on runtime tests. No separate
linter or Python static checker is configured. Java compilation is a CI check.
The release inventory and pattern scan aid review; they cannot prove absence of
every secret or third-party material. See [AGENTS.md](AGENTS.md) for safe handoff.

## Limits and trust

Run only code you trust. Fresh child processes and a reduced environment are
**not a security sandbox**: handlers retain filesystem/network/process access
and can read locally accessible files. The harness itself makes no AWS calls,
loads no credentials/.env, and forwards only PATH and fixed locale/time settings
to normal workers. Handler code may do otherwise. No IAM, VPC, SDK credentials,
event source retries, API routing, AWS Linux image fidelity or deployed debugging
is emulated. Do not use private or production events in public reports: output
contains raw bodies, logs and stack paths, with no redaction.

Input JSON is limited to 256 KiB, depth 32 and 20,000 values; duplicate object
keys follow Node JSON parsing (last wins). Combined logs are capped at 64 KiB
and the result envelope at 256 KiB. Limits are on the direct worker only; memory
and descendant processes are not contained. Workers exit after returning, so
background callbacks/threads and warm-container reuse are not modeled. The HTTP
profile requires explicit integer status codes 100–599 and does not implement
Gateway's inferred responses or full header/cookie/event validation.

[Architecture and tradeoffs](docs/architecture.md) ·
[Dependency attribution and AI assistance](THIRD_PARTY_NOTICES.md) · [MIT](LICENSE)
