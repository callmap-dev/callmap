# Callmap reads only a language with a type checker

Callmap reads only a language that has a type checker. Ruby has none, so Callmap no longer reads Ruby. The owner made this decision on 2026-11-29.

This supersedes ADR-0027, ADR-0030, ADR-0032, ADR-0033 and ADR-0034. It changes ADR-0009, ADR-0012, ADR-0025, ADR-0026, ADR-0029, ADR-0036, ADR-0040 and ADR-0042 where they name Ruby. ADR-0044 gives the rule for the next language.

## Decisions

1. **A language needs a type checker.** The type checker of the language ties each call. Callmap writes no rules of its own that tie a call.
2. **Ruby goes.** The gem `callmap-rb`, its Ruby rules and the Ruby fixture repos go. The Ruby jobs of the CI and the release go too, and so does `docs/ruby-rules.md`.
3. **The other distributions name no Ruby.** `callmap-ts` and `callmap-go` print no line for the Ruby files. A Ruby file in scope is a file of no language.
4. **The test globs hold no Ruby glob.** The globs `**/*_spec.rb` and `**/*_test.rb` go. The folder glob `**/spec/**` stays, because it holds the tests of any language. The JSON Schemas and the format version do not change.
5. **The commit `0163871` of `master` is the last commit with Ruby.** A reader finds the Ruby code there.
6. **The research stays.** `docs/research/` keeps the Ruby measurement on `mastodon/mastodon`, the list file `ruby.json` and the use record of `callmap-rb`. They are the measurement behind this decision.

## Why

- **The Ruby rules tie less than half of the calls.** On `mastodon/mastodon` at `7be1842` without its tests, the rules tie 47.6% of the calls. The TypeScript type checker ties 96.7% on a private app. `go/types` ties 97.6% on `go-gitea/gitea` without its tests.
- **A low rate makes the page weak.** Many methods have no caller in scope, so they show as entry points. The Route view then helps less, as ADR-0027 records.
- **The Ruby extractor is the most complex part of Callmap.** It holds its own rules for the constants, the class chain, the macros and a type flow. 5 ADRs record these rules. The TypeScript and Go extractors ask the type checker of the language.
- **The owner rarely reviews Ruby.** The use record of ADR-0042 needs 20 reviews, so `callmap-rb` stays far from its 1.0.
- **The message to a user is one sentence.** The type checker of the language proves each call. With Ruby, this sentence needs an exception.

## Considered options

- **Keep Ruby with its low rate.** ADR-0042 lets a distribution with a low rate reach 1.0. It was rejected, because the Ruby rules cost the most work for the lowest rate.
- **Read Ruby with Sorbet or RBS.** ADR-0027 rejected `scip-ruby`, because the Rails apps of the owner hold no Sorbet and no RBS. This fact still holds. ADR-0044 tells how a language with optional types can enter.
- **Keep `callmap-rb` in the repo with no release.** It was rejected, because the code then needs CI and upkeep with no user.

## Consequences

- **The gem `callmap-rb` never shipped.** It had no tag and no gem on RubyGems.
- **`@callmap/cli` 0.2.0 on npm still reads Ruby.** It is the last release of `@callmap/cli`, and it stays as it is.
- **Callmap has 2 distributions, `callmap-ts` and `callmap-go`.** Each one passes the gates of ADR-0042 alone.
- **The first review after this change reads the base again.** The base cache key holds the effective scope, and the scope lost the 2 Ruby globs.
- **A Ruby user has no distribution.** A Ruby file in a mixed branch shows on no page.
