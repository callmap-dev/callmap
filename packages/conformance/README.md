# The conformance suite

The conformance suite proves that a distribution gives the right review input and follows the command contract, `docs/command-contract.md`. ADR-0036 and ADR-0038 record it. One run of the suite runs the fixture repos of a language, and then the contract cases. The run fails when a fixture repo or a contract case fails.

## The fixture repos

Each fixture repo has its own folder: `fixture-repos/<language>/<case>/`. The folder holds 3 things:

- `base/` holds the files of the base commit.
- `branch/` holds the files of the branch commit.
- `expected-review-input.json` holds the review input that the review command must give.

The suite makes a git repo from each folder. It commits `base/` on the branch `main`, and then `branch/` on the branch `feature`. A symbolic link in `base/` or `branch/` stays the same link in the git repo, so a fixture repo can track the link to a workspace package in `node_modules`.

## The contract cases

A contract case checks one rule of the command contract. Each case is TypeScript code in `src/contract-cases/`, one file for each section of the command contract. `src/contract-cases.ts` lists them in the order of the run.

A case serves every distribution, so it knows no language. The suite makes a repo from the smallest fixture repo of the language under test, with the same builder as for the fixture repos. Then the case runs its git steps on that repo. The suite gives the git steps the smallest files of the language of another distribution, for the cases of the files of another language.

A rule that only one distribution has, such as a folder that only the Go walk skips, gives a case with a language. The suite runs that case only for its language. The suite runs the review command with the arguments of the case, with `XDG_CACHE_HOME` in a temporary folder. It compares 3 things exactly: the exit code, the text on standard output and the text on standard error. If the case gives a review input, the suite also compares the masked review input. The case gives it as a change of the expected review input of the fixture repo.

The arguments and the expected texts use 8 placeholders:

- `<repo>` is the repo of the case.
- `<page>` is the absolute path of the reader page. A case gives it to `--out`.
- `<page from the current folder>` is the path of the same reader page, relative to the current folder. A case gives it to `--out`.
- `<command>` is the command name of the distribution, such as `callmap-go`. The suite takes it from the language.
- `<own flags>` is the text of the flags in the usage line that only the distribution has, such as ` [--tsconfig <file>]` for `callmap-ts`. The suite takes it from the language.
- `<language>` is the name of the language of the distribution in the note for the files of another language, such as `Go`. The suite takes it from the language.
- `<another command>` and `<another language>` are the command name and the name of the language of another distribution, such as `callmap-ts` and `TypeScript` for `callmap-go`.

A case with an exit code other than 0 also checks that the review command wrote no page.

A case of the base cache can run an earlier review of the same repo with the same cache home before its own review. The base cache is the folder of the distribution in the cache home, such as `callmap-go` for `callmap-go`. The suite checks the count of entries in the base cache after the earlier review. Then the case runs its steps on the base cache, for example to break each entry. The case can also give the count of entries in the base cache after its own review. The cases do not read or write the cache home of the user.

The line of a case in the output of the suite is its rule, such as `ok the base: main comes before master`.

## Run the suite

Give the review command of the distribution after the flags. For a fixture repo, the suite adds `review <repo> --no-open --no-cache --out <file>` to it. A distribution reads one language, so name its language with `--language`. The flag is required. For example, this runs the suite against `callmap-ts` from the source of the clone:

```sh
npm run conformance -- --language typescript node callmap-ts/src/cli.ts
```

And this runs it against an installed `callmap-go`:

```sh
npm run conformance -- --language go callmap-go
```

- `--language <language>` runs the fixture repos in `fixture-repos/<language>/` and the contract cases.
- `--fixtures <folder>` reads the fixture repos from another folder.
- `--update` writes each expected file again.

## The compare

The suite reads the data block of the page and unpacks the sources. It puts the sources in the field `sources` in place of `packedSources`. Then it masks 3 values, because they change from one machine to the next:

- The base commit and the head commit become `<commit>`.
- The repo root of the editor choice becomes `<repo root>`.
- The checker version of each graph document becomes `<checker version>`.

The suite compares the result with the expected file as JSON values. The key order is not part of the contract. If the values differ, the suite prints a line diff of the 2 values with sorted keys.

## Update an expected file

Update an expected file only when the review input changes on purpose.

1. Change the files in `base/` or `branch/`, or change the review command.
2. Run the suite with `--update`, with the language of the fixture repo and with the distribution of that language. For example: `npm run conformance -- --update --language go callmap-go`.
3. Read the diff of the expected file in git. Make sure that each change is the change that you want.
4. Commit the expected file in the same commit as the change.

The suite writes each expected file with its keys in sorted order. Do not edit an expected file by hand.
