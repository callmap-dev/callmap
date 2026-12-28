# Callmap, the product record

Two grilling sessions and two prototype rounds settled these product decisions in 2026-08. The grilling of 2026-10-12 to 2026-10-18 changed them. On 2026-11-29 the owner removed Ruby, as ADR-0043 records. On 2026-12-27 the owner made Callmap a VS Code extension for Linux only and added the play engine, as ADR-0045 records.

`GLOSSARY.md` holds the vocabulary, and `docs/adr/` holds the architectural decisions. ADR-0012 tells how the product became a call graph reader. The `archmap-prototype` repo holds the records of 2026-08 and the prototype verdicts. The measurement behind the reader is in `docs/research/2026-10-18-call-resolution/`.

## Positioning

AI writes code faster than an engineer can review it. Callmap does not replace reading the code. It makes reading faster: it shows where each change sits in the call graph and how the changed files talk to each other.

- User: the owner first, an engineer who reviews AI-written code every day on TypeScript and Go repos.
- Daily trigger: the review of a branch, a pull request or a merge request.
- Second use: reading any part of a repo by its calls, from the same page.
- Second job: to understand what the code does. The play engine runs the tests of the repo and shows each call with its real values. The first part is built, for Jest. See ADR-0045, ADR-0048 and issue 94.
- Product: a VS Code extension. It shows the review and the scenarios now, and later it takes over the review from the CLI and its HTML page.
- Platform: Linux only.
- No AI in the call graph. Static rules, the type checker of the language, prove every function and every call with no guess. So the same code always gives the same page.

## The MVP

This still ships next to the extension. It goes when the extension does its work, as ADR-0045 records.

A CLI that writes one self-contained HTML page. See ADR-0012. Each language has its own distribution of this CLI, as ADR-0036 and ADR-0040 record:

- **`callmap-ts`:** the npm package for TypeScript and JavaScript.
- **`callmap-go`:** the Go module `github.com/callmap-dev/callmap/callmap-go`, for Go.

Each distribution reads only the files of its own language, so its user needs no tool of another language. The reader page computes the review and lays out every view, so every distribution gives the same page for the same review input (ADR-0037).

- **`review`:** the command of each distribution, such as `callmap-ts review`. It reads the git diff of the branch against the merge base with the default branch. It shows each changed function, marked added, removed or changed, and one hop of callers and callees around it, greyed. It marks the calls that the branch added or removed. A click on a greyed function opens its next hop.
- **The page:** each function is a box inside its file frame, and each call is an arrow. A click on a box shows its code in a read-only panel. An editor link opens the file and line in the editor.
- **What the page holds:** the whole call graph in scope as data, so the reader can search any function and walk its calls with no server.
- **Honesty:** the page shows the resolution rate. A call that the tools cannot resolve is an open end. A call through an interface shows as one-of calls.
- **A thin Claude skill:** after the CLI works, a skill of about 10 lines tells Claude to run the review command of the repo's distribution and open the page. It adds no logic.

## The VS Code extension

The review is built, as ADR-0047 records. The play engine for Jest and the comparison of the old and the new code are built, as ADR-0048 records. The other points below are planned. The extension becomes the only product.

- **The review:** the extension shows the call graph of the branch in a tab, and a function opens its real file next to it.
- **The play engine:** a process for each language that the extension starts. It runs the tests of the repo and records each one as a scenario. It has no page.
- **What if, planned:** the user changes a row, a seed statement or a request value, or makes a call fail, and plays the scenario again.
- **A change of the code:** the engine plays each scenario on the old and the new code, and the extension marks what differs. It leaves out what differs in each run, such as a time or a random id.
- **The guard:** the code that runs cannot write to the repo, and it reaches only the addresses that the user names.
- **Planned for the play engine:** Go, SQL statements, HTTP requests and change notes.

## Languages

- TypeScript first, read with the type checker. On a private app it resolved 96.7% of backend calls and 98.8% of mobile calls.
- Go next, read with `go/types` at each call site, with load errors allowed (ADR-0024). On `go-gitea/gitea` at `85211296` it resolved 93.9% of calls with tests and 97.6% without. See `docs/research/2026-10-26-go-resolution-on-gitea/`.
- A review reads one language, so its page shows one rate and one checker. A branch that changes 2 languages gives one page for each language, from 2 distributions.
- The core is language-blind. A new language costs one distribution: its extractor and its thin CLI. See ADR-0009 and ADR-0036.
- Callmap reads only a language that has a type checker. The extractor uses that checker and adds no rule of its own that guesses a type. ADR-0043 records why.
- A new language needs a measurement in `docs/research/` first. Its checker must tie 95% or more of the calls of one public repo, without its tests. Then the language reaches its 1.0 alone, through the gates of ADR-0042. ADR-0044 records the rule.

## Cut from the MVP

Every AI pass, flows of business logic, the branches inside a function, components, the system view, the desktop app, platform integrations with GitHub and GitLab, and hops across HTTP calls or events.

## Known risks

- VS Code and GoLand already show the call hierarchy of one function. Callmap earns its place only with the view of a whole branch across its files.
- Understanding tools die as nice-to-haves, as CodeSee, Sourcetrail and Structurizr cloud show. Callmap must live inside the daily review.
- Nothing from the owner's employer repos appears in demos, essays, screenshots or committed fixtures. Public material uses a private app of the owner and open-source repos.

## Next steps

1. Spec 2, the reader MVP for TypeScript, proven on a private app. This is issue 15, with tickets 16 to 22.
2. Issue 60, the checker and the open-end reason in the graph document.
3. The Go spec, with its record on `go-gitea/gitea`.
