# A new language needs a type checker and a measured rate first

A new language enters Callmap only when its type checker ties each call site. A measurement must also show a rate of 95% or more. The owner made this decision on 2026-11-29, with the floor of 95%.

ADR-0043 removes Ruby and gives the reasons. This record gives the rule for each language that comes next. It does not change decision 7 of ADR-0042. The floor applies once, to the measurement before a language enters. The page of a branch still has no floor for its rate.

## Decisions

1. **The language has a type checker.** A type checker of the language can tie each call site to one declaration. The extractor uses that checker. It adds no rules of its own that guess a type.
2. **A measurement comes first.** Before any work on a distribution, a measurement in `docs/research/` runs a prototype extractor. It reads one public repo of the language, at one pinned commit, without its tests.
3. **The floor is 95%.** The language enters only if the checker ties 95% or more of the calls of that measurement. The owner set this number. It sits just under the measured rates of TypeScript, 96.7%, and Go, 97.6%.
4. **A language with optional types measures a typical repo.** Python, and Ruby with Sorbet or RBS, pass only on a repo that is typical for the language. A fully typed repo does not count.
5. **A new language costs one distribution.** It gets its extractor and its thin CLI, as ADR-0009 and ADR-0036 say. It reaches its 1.0 alone, through the gates of ADR-0042.

## Why

- **The Ruby record.** Callmap's own Ruby rules tied 47.6% of the calls on `mastodon/mastodon`. The Ruby extractor was the most complex part of Callmap, and 5 ADRs held its rules. ADR-0043 removes it.
- **The promise of no wrong call.** ADR-0042 promises no wrong call. A rule that guesses a type can give a wrong call. A type checker proves each call.
- **A measurement is cheaper than a distribution.** A measurement needs a prototype extractor. A distribution needs an extractor, a thin CLI, a CI job and the 5 gates of ADR-0042.

## Considered options

- **Own rules for a language with no type checker.** It was rejected because of the Ruby record.
- **No floor for the measured rate.** It was rejected. A low rate makes the Route view weak, and the message to a user is then not clear.

## Consequences

- **Java, Kotlin, C#, Rust and Swift have a type checker.** Each one can try the measurement. This record commits to none of them.
- **Python and Ruby wait for a typical repo that passes.** A repo with full types does not prove the language.
- **Each measurement adds a research folder.** The folder names the repo, the commit and the rate, as the Go record and the Ruby record do.
