# Architecture and tradeoffs

The Node CLI reads bounded JSON, validates mode/options, and delegates to
`lib/lab.mjs`. Pairing and response normalization are pure TypeScript functions
in `src/contract.ts`; they know nothing about child processes or languages.
`lib/runtime.mjs` prepares a runtime adapter, then invokes it once or twice.

Each invocation writes a request file inside a new private temporary directory.
The request contains absolute handler path, named export, event and deadline.
The adapter starts a direct worker without a shell and with a reduced environment.
The worker loads trusted local code and writes a separate JSON envelope:
`{"ok":true,"value":...}` or `{"ok":false,"error":{"name":...,"message":...,"stack":...}}`.
Stdout/stderr remain logs, so logging JSON cannot corrupt the response channel.
`lib/process.mjs` enforces the direct process timeout and combined log cap.
`finally` cleanup removes owned temporary inputs, results and Java class files.

Node uses dynamic import and awaits the function. Python uses importlib and a
synchronous call. Java compiles one handler and our bridge to a temporary class
directory with `javac --release 17`, then reflects a public one-argument Map
method. The bounded original `MiniJson` codec avoids a runtime package manager,
at the cost of a narrow JSON model and extra parser tests. It rejects duplicate
keys, non-finite numbers, excessive structure and malformed surrogate sequences;
the Node controller has already normalized the input event before this bridge.

Fresh processes make module-level state predictable between the two cases,
including after exceptions. They cost startup/compile time and do not model
Lambda warm reuse. Context deadlines include worker startup; synthetic IDs are
stable between the pair so they do not create gratuitous differences. Time,
randomness and external effects are not virtualized. No benchmarks are claimed.

Invocation statuses distinguish `ok`, handler `error`, `timeout`, `output_limit`,
`process_exit`, `spawn_error` and `protocol_error`. A pair is comparable only if
both calls succeed and both responses fit the explicit HTTP profile. Header
case/order and body representation are normalized; values, body bytes and cookie
order are retained. See [the README](../README.md) for limits and intended use.

## Adding a runtime

Add the file suffix/export convention and preparation command to `ADAPTERS` and
`prepare` in `lib/runtime.mjs`; add a separate worker under `adapters/`. Maintain
the JSON request/result envelope, log separation, exclusive response creation,
bounded results, fresh-process behavior and cleanup. Compile only the explicitly
provided source and owned bridge; never search unrelated repositories. Document
the supported handler signature and missing runtime features. Add a synthetic
example, success/failure/timeout/Unicode tests and a required CI toolchain check.
The TypeScript pair comparator should not need language-specific branches.

## Deliberate boundaries

This is a local debugging harness for trusted code, not isolation. Killing a
direct worker does not kill descendants or revoke filesystem/network access.
Direct Node/pdb wrappers trade timeout and log containment for interactive pauses.
No remote debugging, deployments, AWS account access, instrumentation injection,
package installation at runtime, Java breakpoint wrapper, arbitrary POJO mapping
or support for other Lambda languages is claimed. Native debuggers supply the
debug engine. Actual AWS behavior needs separate integration testing.
