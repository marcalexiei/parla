# @parlajs/x18n-plugin

[![npm version][npmVersionBadge]][npmVersionURL]

[npmVersionBadge]: https://npmx.dev/api/registry/badge/version/@parlajs/x18n-plugin
[npmVersionURL]: https://npmx.dev/package/@parlajs/x18n-plugin

[Parla](https://github.com/parlajs/parla)'s plugin for [x18n](https://x18n.dev): it reads each
catalog under its namespace, and every `t.ns.key()` on a `t` from `useParla`, `parla.load` and the like.

```ts
import parla from '@parlajs/x18n-plugin';
import { defineConfig } from '@x18n/cli';

export default defineConfig({
  sourceLocale: 'en',
  locales: ['en', 'it'],
  resources: [],
  namespace: { separator: ':' },
  plugins: [parla()],
  usage: { include: ['src/**/*.{ts,tsx}'], exclude: ['src/parla/**'] },
});
```

Docs: [`@parlajs/x18n-plugin`](https://parlajs.github.io/parla/tooling/x18n/).

## License

[MIT](./LICENSE)
