# @parlajs/format-mf2

[![npm version][npmVersionBadge]][npmVersionURL]

[npmVersionBadge]: https://npmx.dev/api/registry/badge/version/@parlajs/format-mf2
[npmVersionURL]: https://npmx.dev/package/@parlajs/format-mf2

[MessageFormat 2](https://messageformat.unicode.org/) parsing and validation for
[Parla](https://github.com/parlajs/parla)'s compiler:

```ts
import { mf2 } from '@parlajs/format-mf2';

export default defineConfig({ formats: { mf2 }, namespaces: { app: { format: 'mf2', path } } });
```

Supports `:number`, `:integer`, `:currency`, `:percent`, `:unit`, `:date`, `:time`, `:datetime`,
`:string`, `.input`/`.local`, multi-selector `.match` and `{#tag}…{/tag}`.

Docs: [`@parlajs/format-mf2`](https://parlajs.github.io/parla/formats/mf2/).

## License

[MIT](./LICENSE)
