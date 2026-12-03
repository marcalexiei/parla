# @parlajs/core

[![npm version][npmVersionBadge]][npmVersionURL]

[npmVersionBadge]: https://npmx.dev/api/registry/badge/version/@parlajs/core
[npmVersionURL]: https://npmx.dev/package/@parlajs/core

[Parla](https://github.com/parlajs/parla)'s framework-agnostic runtime. Apps usually use it
through an adapter such as [`@parlajs/react`](../react), which re-exports it.

```ts
import { createParla, matchLocale } from '@parlajs/core';

import { catalog } from './parla/catalog.js'; // written by `parla build`
import { checkout } from './parla/namespaces/checkout.js';

const parla = createParla({
  catalog,
  locale: matchLocale(navigator.languages, catalog.locales, catalog.sourceLocale),
});

const t = await parla.load([checkout]);
t.checkout.cart.items({ count: 3 }); // "3 items"

await parla.switchLocale('it'); // loads what's loaded so far, then switches
```

Docs: [`@parlajs/core`](https://parlajs.github.io/parla/core/api/),
[Server](https://parlajs.github.io/parla/core/server/). They also ship in `docs/`, for coding agents:
see [AI agents](https://parlajs.github.io/parla/agents/).

## License

[MIT](./LICENSE)
