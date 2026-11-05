# Agent handoff

Purpose: local trusted Lambda-style handler invocation and a plain/base64 HTTP
body equivalence experiment. Start with [README](README.md),
[architecture](docs/architecture.md), [related work](docs/related-work.md) and
[licenses/provenance](THIRD_PARTY_NOTICES.md). Preserve honest support boundaries.

## File map

- `src/contract.ts`: pure pairing, canonical base64, explicit HTTP response comparison.
- `cli.mjs`, `lib/`: bounded input, orchestration, child lifetime/log/result protocol.
- `adapters/`: Node/Python entry points; original limited Java JSON/reflection bridge.
- `debug.mjs`, `debug-python.py`: direct native-debugger wrappers; no deadline.
- `examples/`: synthetic HTTP/SQS inputs, good handlers and an intentional bug.
- `tests/`: behavior, native debugger, CLI, process failures and Java boundary checks.
- `scripts/check-release.mjs`: explicit publication inventory and pattern scan.
- `.github/workflows/ci.yml`: required cross-runtime checks; never bypass failures.

## Commands from the repo root

Node 24.4+ is required. Python tests need Python 3.11+ on PATH. Runtime examples
need no package installation. These Node/Python examples, tests and release
checks were exercised on the Mac:

```sh
node cli.mjs pair node examples/node/echo.ts examples/events/http-v2.json
node cli.mjs pair node examples/node/echo.mjs examples/events/http-v2.json
node cli.mjs pair python examples/python/echo.py examples/events/http-v2.json
node cli.mjs run python examples/python/sqs.py examples/events/sqs.json --format json
node cli.mjs pair node examples/node/broken.mjs examples/events/http-v2.json
npm test
npm run check:release
npm run demo
```

The intentionally broken example exits **1**, all other examples above exit 0.
`npm test` explicitly skips Java if no JDK; do not call those Java checks passed.
Java requires JDK 17+ (`javac` and `java`) and is mandatory in CI:

```sh
node cli.mjs pair java examples/java/EchoHandler.java examples/events/http-v2.json
REQUIRE_JAVA=1 npm test
```

No JDK was installed on the development Mac. Read actual final-commit CI before
reporting Java verification. `javac --release 17` checks bridge/example compilation;
the JSON self-test additionally uses `-Xlint:all -Werror`.

For static TypeScript checking use an existing TypeScript **6.0.3** compiler with
`tsc --project tsconfig.json` (verified locally). Reproducible clean CI setup is
`npm ci --ignore-scripts --no-audit --no-fund`, followed by `npm run check:types`.
This installs only the pinned development compiler; no local install was needed
for the initial build. Native TS stripping is not a static check. Scope is the
TS contract and TS example only; no separate linter/Python checker is configured.
Native Node inspector and pdb commands are in the README; automated breakpoint
tests run under `npm test`. Do not claim Java breakpoint support.

## Invariants and pitfalls

Pair inputs preserve metadata and decoded bytes, never mutate originals, and
start fresh workers. Never compare unsuccessful or unsupported responses as equal.
Keep explicit profile errors distinct from response differences. Body comparison
is byte based; cookies are ordered; request binary/non-UTF-8 bodies are rejected.
Preserve Unicode/BOM behavior, canonical padding and header collision rejection.
Tests must reproduce behavior: broken decoding, real errors/timeouts, process
state, log caps, Unicode or an independent oracle. Do not merely mirror code.
Update the release inventory for new source/docs/tests. Keep runtime dependencies
unnecessary unless justified and licensed; do not silently widen handler support.

## Ownership and safety

Check git status, current owner and catalog before edits; preserve unrelated work.
Use original synthetic fixtures only, no private/business/customer source or real
credentials/events. Do not clone implementations; research and credit inspiration
and comply with third-party licenses. Use local review/tests/CI; **no CodeRabbit**.
The runner is not a sandbox. Do not run untrusted handlers, use AWS accounts,
operate hardware, add paid services, change credentials/security or expose debug
ports. Never push other repositories or include unrelated uncommitted changes.
Publication/merge needs the applicable user's scope; no force pushes or CI bypass.
Keep Mac-only execution when requested; a missing local toolchain is a reported
limit, not permission to change machines/install software. CI is separate evidence.
Handoff with exact changed files, tests run/skipped, commit/CI evidence if published,
remaining limits and next owner. No new schedule or competing daily build.
