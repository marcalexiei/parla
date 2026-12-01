# Contributing

```bash
pnpm install && pnpm build:packages
pnpm validate   # every check CI runs; run it before a pull request
```

A change to a published package carries a changeset (`pnpm exec changeset`); its first line is a
conventional commit without a scope.

## Trying a change in another project

`pnpm pack:all` writes tarballs to `.packs/`. Point the project at them, then
`pnpm install --force` after each pack:

```yaml
# pnpm-workspace.yaml
overrides:
  '@parlajs/core': file:../parla/.packs/parlajs-core-0.0.0.tgz
  '@parlajs/react': file:../parla/.packs/parlajs-react-0.0.0.tgz # or solid, svelte, vue
  '@parlajs/compiler': file:../parla/.packs/parlajs-compiler-0.0.0.tgz
  '@parlajs/format-icu': file:../parla/.packs/parlajs-format-icu-0.0.0.tgz
  '@parlajs/format-mf2': file:../parla/.packs/parlajs-format-mf2-0.0.0.tgz
```

[parla-showcase](https://github.com/parlajs/parla-showcase) is set up this way.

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
