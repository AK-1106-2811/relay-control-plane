# Upstream coordination work

RELAY uses JavaScript adaptations of selected algorithms from two Apache 2.0 projects. Both original repositories and their build systems remain separate. The [license](licenses/Apache-2.0.txt) and [Gitta notice](licenses/Gitta-NOTICE.txt) accompany these changes.

- [Foremerge, 0267e6b](https://github.com/naw103/foremerge/blob/0267e6b2f3df8bc8279d32d96222d7572a1851d8/src/engine/conflict.rs) informed the resource comparisons in server/intents.js. RELAY indexes typed, explicit declarations on existing reservations and compares whole segments. It omits fuzzy name matching, free-text inference, upstream scoring and persistence.
- [Gitta, 680b29f](https://github.com/gitta-io/gitta/blob/680b29f658a63b1f2517db72e7b1a6762cdf30b3/gitta-core/src/lib.rs) and its [test notes](https://github.com/gitta-io/gitta/blob/680b29f658a63b1f2517db72e7b1a6762cdf30b3/gitta-core/src/test_notes.rs) informed bin/inspect.js. RELAY builds changed-export and caller summaries with Babel, compares them in both directions, counts selected test constructs and attaches warnings to the existing local pair report. It does not bundle the Rust binaries, hooks, sandbox or hosted products.

These adaptations were made for RELAY on 26 December 2026. Upstream contributors do not endorse RELAY. The attribution applies to these adaptations, without changing the licensing of the rest of the project.
