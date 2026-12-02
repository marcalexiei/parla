# Contributing

```bash
pnpm install && pnpm build:packages
pnpm validate   # every check CI runs; run it before a pull request
```

A change to a published package carries a changeset (`pnpm exec changeset`); its first line is a
conventional commit without a scope.

## Workflows that commit

The lefthook `pre-commit` hook formats, lints and tests; a committing workflow sets `LEFTHOOK: 0`.

## Releasing

1. Merge the `chore: release` pull request: CI stages each new version on npm.
2. Approve them on npm (`npm stage approve <id>`, or the package page).
3. Run the Release workflow by hand, before merging anything else: it tags the versions, creates the
   GitHub releases and deploys the site, or fails if one is not on npm yet or was published from an
   earlier commit.

A docs change between releases: run the Site workflow by hand.

## License

Contributions are under the [MIT License](../LICENSE). Report bugs in
[issues](https://github.com/parlajs/parla/issues/new).
