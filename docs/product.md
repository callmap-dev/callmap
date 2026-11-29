# Callmap, the product record

Settled through two grilling sessions and two prototype rounds in 2026-08, and changed by the grilling of 2026-10-12 to 2026-10-18. On 2026-11-29 the owner removed Ruby, as ADR-0043 records. This file holds the product decisions. `GLOSSARY.md` holds the vocabulary and `docs/adr/` holds the architectural decisions. ADR-0012 tells how the product became a call graph reader. The records of 2026-08 and the prototype verdicts live in the `archmap-prototype` repo. The measurement behind the reader is in `docs/research/2026-10-18-call-resolution/`.

## Positioning

AI writes code faster than an engineer can review it. Callmap does not replace reading the code. It makes reading faster: it shows where each change sits in the call graph and how the changed files talk to each other.

- User: the owner first, an engineer who reviews AI-written code every day on TypeScript and Go repos.
- Daily trigger: the review of a branch, a pull request or a merge request.
- Second use: reading any part of a repo by its calls, from the same page.
- No AI. Static rules prove every function and every call, with no guess, so the same code always gives the same page. The rules are the type checker of the language.

## The MVP

A CLI that writes one self-contained HTML page. See ADR-0012. Each language has its own distribution with this CLI, as ADR-0036 and ADR-0040 record:

- **`callmap-ts`:** the npm package for TypeScript and JavaScript.
- **`callmap-go`:** the Go module `github.com/callmap-dev/callmap/callmap-go`, for Go.

Each distribution reads only the files of its own language, so its user needs no tool of another language. The reader page computes the review and lays out every view, so every distribution gives the same page for the same review input (ADR-0037).

- **`review`:** the command of each distribution, such as `callmap-ts review`. It reads the git diff of the branch against the merge base with the default branch. It shows each changed function, marked added, removed or changed, and one hop of callers and callees around it, greyed. It marks the calls that the branch added or removed. A click on a greyed function opens its next hop.
- **The page:** each function is a box inside the frame of its file, and each call is an arrow. A click on a box shows its code in a read-only panel. An editor link opens the file and line in the editor.
- **What the page holds:** the whole call graph in scope as data, so the reader can search any function and walk its calls with no server.
- **Honesty:** the page shows the resolution rate. A call that the tools cannot resolve is an open end. A call through an interface shows as one-of calls.
- **A thin Claude skill:** after the CLI works, a skill of about 10 lines tells Claude to run the review command of the distribution of the repo and open the page. It adds no logic.

## Languages

- TypeScript first, read with the type checker. On a private app it resolved 96.7% of backend calls and 98.8% of mobile calls.
- Go next, read with `go/types` at each call site, with load errors allowed (ADR-0024). On `go-gitea/gitea` at `85211296` it resolved 93.9% of calls with tests and 97.6% without. See `docs/research/2026-10-26-go-resolution-on-gitea/`.
- A review reads the files of one language, the language of its distribution. Its page shows one rate and one checker. A branch that changes 2 languages gives one page for each language, from 2 distributions.
- The core is language-blind. A new language costs one distribution: its extractor and its thin CLI. See ADR-0009 and ADR-0036.
- Callmap reads only a language that has a type checker. The extractor uses that checker and adds no rules of its own that guess a type. ADR-0043 records why.
- A new language needs a measurement in `docs/research/` first. Its checker must tie 95% or more of the calls of one public repo, without its tests. Then the language reaches its 1.0 alone, through the gates of ADR-0042. ADR-0044 records the rule.

## Cut from the MVP

Every AI pass, flows of business logic, the branches inside a function, components, the system view, the desktop app, platform integrations with GitHub and GitLab, and hops across HTTP calls or events.

## Known risks

- VS Code and GoLand already show the call hierarchy of one function. Callmap earns its place only with the view of a whole branch across its files.
- Understanding tools die as nice-to-haves. CodeSee, Sourcetrail, and Structurizr cloud are the record. Callmap must live inside the daily review.
- Nothing from the owner's employer repos appears in demos, essays, screenshots, or committed fixtures. Public material uses a private app of the owner and open-source repos.

## Next steps

1. Spec 2, the reader MVP for TypeScript, proven on a private app. This is issue 15, with tickets 16 to 22.
2. Issue 60, the checker and the open-end reason in the graph document.
3. The Go spec, with its record on `go-gitea/gitea`.
