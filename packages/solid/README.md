# @parlajs/solid

[![npm version][npmVersionBadge]][npmVersionURL]

[npmVersionBadge]: https://npmx.dev/api/registry/badge/version/@parlajs/solid
[npmVersionURL]: https://npmx.dev/package/@parlajs/solid

See it run in the [showcase](https://parlajs.github.io/parla-showcase/solid/).

Solid bindings for [Parla](https://github.com/parlajs/parla). Re-exports
[`@parlajs/core`](../core), with rich text as Solid's `Element`. Requires Solid 2.

```tsx
import { useParla } from '@parlajs/solid';

import { checkout } from './parla/namespaces/checkout.js'; // written by `parla build`

function Cart() {
  const { t } = useParla([checkout]); // an accessor: reading it waits in <Loading> until loaded
  return (
    <>
      <p>{t().checkout.cart.items({ count: 3 })}</p>
      <p>{t().checkout.terms({ link: (c) => <a href="/terms">{c}</a> })}</p>
    </>
  );
}
```

Wrap the app in `<ParlaProvider parla={createParla({ catalog })}>` and a `<Loading>`.

Docs: [`@parlajs/solid`](https://parlajs.github.io/parla/adapters/solid/).

## License

[MIT](./LICENSE)
