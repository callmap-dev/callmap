# The gates of version 1.0

This package holds the repo's tools for the gates of ADR-0042. No distribution ships them, and they are not part of the stable surface.

## The audit command

The audit command reads one reader page and writes an audit sheet. Run it from the root of a clone:

```sh
npm run audit -- review.html --seed 7 --repo apache/echarts --distribution callmap-ts --version 0.1.0 --out audit-sheet.md
```

- `--seed <seed>` sets the seed of the generator, a whole number from 0 to 4294967295. The same page and the same seed give a byte-identical audit sheet.
- `--count <count>` sets how many lines the command samples. The default is 200.
- `--repo <repo>`, `--distribution <distribution>` and `--version <version>` name the repo, the distribution and its version in the head of the sheet. The commit and the checker come from the page.
- `--out <file>` names the audit sheet to write.

The command reads the review input from the page's data block, so it refuses a format version that it does not know. It takes the branch sources from the packed sources. A line is a candidate when it holds an opening parenthesis and is not a comment line. A comment line starts with `//` or `/*`, or is inside a block comment that a line opens with `/*`. The command sorts the candidates by file and line, and picks `--count` of them with Mulberry32, a seeded generator of the package. It writes the picked lines in file and line order.

When the graph document holds nothing on a line, the section of that line says so. Then decide if the call on that line is a library call or a missed call site.

## The count of the verdicts

Write `right` or `wrong` after `Verdict:` in each section of the audit sheet. Then count the verdicts:

```sh
npm run audit -- --verdicts audit-sheet.md
```

The command prints the count of `right`, `wrong` and empty verdicts on one line, for example `198 right, 1 wrong, 1 empty`. It exits with code 0 only when each verdict is `right`, and with code 1 when a verdict is `wrong` or empty.

The command fails with a message that names the problem in these cases:

- A verdict holds another word.
- A section has no verdict line, or has text after its verdict line.
- The sheet has another count of sections than its head names.

## The field run command

The field run command runs the review command of one distribution on a list of repos and writes a field record. Run it from the root of a clone. Give the review command at the end, as for the conformance suite:

```sh
npm run field-run -- --list repos.json --distribution callmap-ts --version 0.1.0 --runtime 'Node 22.18.0' --out field-record.md callmap-ts
```

- `--list <list file>` names a JSON file that holds an array of repos. Each entry holds `url`, `branchCommit` and `baseCommit`: the URL of the repo, the commit of the branch side and the commit of the base. `docs/research/field-repos/` holds the list file of each language.
- `--distribution <distribution>` and `--version <version>` name the distribution and its version in the head of the record.
- `--runtime <runtime>` names, in the head of the record, the runtime that runs the review command, such as `Node 22.18.0` or `Go 1.26.0`. The checker of `callmap-ts` is its TypeScript version, so only this flag names its Node.
- `--out <file>` names the field record to write.

For each repo, the command clones the repo into a temporary folder and checks out the branch commit. It runs the review command with `--base`, `--out`, `--no-open` and `--no-cache`, and records its time as the time of a first review. Then it runs the review command 2 times with the cache on. The time of the second run is the time of a cached review. The command removes the clone after the runs. A repo that fails does not stop the run.

The command prints `ok` or `FAIL` and the URL of each repo. It exits with code 1 when a repo failed, and with code 0 otherwise.

The field record is a Markdown file. Its head names the distribution, its version, the checker, the runtime, the system and the processor. Each repo gets one section with the commits and the exit code. The section of a repo that passed also holds the 2 run times, the resolution rate from the page and each note of the first review. The section of a repo that failed holds the message of the failed run. A review command that does not start gives the exit code `none`. A reader page that the command cannot read also fails the repo. Check by hand that each note is true.
