# @parlajs/solid

Solid bindings for [Parla](https://github.com/marcalexiei/parla). Re-exports
[`@parlajs/core`](../core), with rich text as Solid's `Element`. Requires Solid 2.

```tsx
import { createParla, ParlaProvider, useLocale, useParla } from '@parlajs/solid';

import { catalog } from './parla/catalog.js'; // written by `parla build`
import { checkout } from './parla/namespaces/checkout.js';

const parla = createParla({ catalog });

function Cart(props: { count: number }) {
  const { t } = useParla([checkout]); // an accessor: reading it waits in <Loading> until loaded
  const { locale, locales, setLocale } = useLocale();
  return (
    <>
      <p>{t().checkout.cart.items({ count: props.count })}</p>
      <p>{t().checkout.terms({ link: (c) => <a href="/terms">{c}</a> })}</p>
      <For each={locales()}>
        {(l) => (
          <button disabled={l === locale()} onClick={() => setLocale(l).catch(reportError)}>
            {l}
          </button>
        )}
      </For>
    </>
  );
}

render(
  () => (
    <ParlaProvider parla={parla}>
      <Loading fallback={null}>
        <Cart count={3} />
      </Loading>
    </ParlaProvider>
  ),
  document.querySelector('#root')!,
);
```

- Set `runtime: '@parlajs/solid'` in `parla.config.ts`.
- A server loads what it renders. Before hydrating, `await parla.load([...])`: Solid warns of a
  mismatch where a boundary hydrates without its namespaces.

## License

[MIT](./LICENSE)
