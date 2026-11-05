# Dependencies and provenance

The harness, bounded Java JSON bridge, synthetic fixtures, examples, tests and
documentation were created independently for this project with AI assistance.
No application was cloned, no third-party implementation was copied or translated,
and no employer/customer/private code or real events were used. Similar tools
inspired the problem selection; see [related work](docs/related-work.md). This
does not assert worldwide novelty or exclusive ownership of the underlying ideas.

Original repository files use the [MIT license](LICENSE). External tools retain
their own licenses; our license does not relicense them. No runtime library or
SDK is bundled, and no AWS SDK/account is needed for the examples.

| External component | Use and terms |
| --- | --- |
| [Node.js](https://github.com/nodejs/node/blob/main/LICENSE) | Runtime, built-in modules/test runner, native TypeScript stripping and inspector; MIT plus bundled notices |
| [Python](https://docs.python.org/3/license.html) | Runtime, standard library and pdb; PSF license and included notices |
| [Eclipse Temurin](https://adoptium.net/docs/faq/) | JDK for Java CI; GPL v2 with Classpath Exception and bundled notices; not redistributed here |
| [TypeScript 6.0.3](https://github.com/microsoft/TypeScript/blob/v6.0.3/LICENSE.txt) | Development-only static compiler, pinned with registry integrity; Apache-2.0 |
| [actions/checkout](https://github.com/actions/checkout/blob/v7.0.1/LICENSE), [setup-node](https://github.com/actions/setup-node/blob/v7.1.0/LICENSE), [setup-python](https://github.com/actions/setup-python/blob/v7.1.0/LICENSE), [setup-java](https://github.com/actions/setup-java/blob/v6.2.0/LICENSE) | CI setup only; MIT, pinned to full commit IDs in the workflow |

AWS documentation is linked for contracts, not copied as source or fixtures.
Native debuggers implement breakpoints; this project supplies the local harness
and comparison workflow. No AWS endorsement or affiliation is implied. Development
checks use local review, tests and CI; no CodeRabbit or paid reviewer is required.
