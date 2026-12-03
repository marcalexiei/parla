# @parlajs/format-icu

ICU MessageFormat → MF2 data model, for [Parla](https://github.com/parlajs/parla)'s
compiler:

```ts
import { icu } from '@parlajs/format-icu';

export default defineConfig({ formats: { icu }, namespaces: { app: { format: 'icu', path } } });
```

Supports placeholders, `plural` (`=N`, `offset`), `selectordinal`, `select`, `number`
(`::currency/EUR`, `percent`), `date`, `time`, `<tag>…</tag>` and the config's custom
`functions` (`{name, capitalize}`).

Docs: [`@parlajs/format-icu`](https://parlajs.github.io/parla/formats/icu/).

## License

[MIT](./LICENSE)
