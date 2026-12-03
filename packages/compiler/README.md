# @parlajs/compiler

[![npm version][npmVersionBadge]][npmVersionURL]

[npmVersionBadge]: https://npmx.dev/api/registry/badge/version/@parlajs/compiler
[npmVersionURL]: https://npmx.dev/package/@parlajs/compiler

[Parla](https://github.com/parlajs/parla)'s CLI and Vite plugin: builds catalogs into typed
namespaces, one chunk per locale × namespace.

```sh
parla init    # parla.config.ts, catalogs, .gitignore; prints what is left
parla build   # or the Vite plugin, which rebuilds on every catalog change
```

```ts
import { parla } from '@parlajs/compiler/vite';

export default defineConfig({ plugins: [parla(), react()] });
```

Docs: [CLI and Vite plugin](https://parlajs.github.io/parla/core/cli/),
[`parla.config.ts`](https://parlajs.github.io/parla/core/config/).

## License

[MIT](./LICENSE)
