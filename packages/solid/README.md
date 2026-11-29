# @parlajs/solid

Prototype of a Solid 2 adapter for [Parla](https://github.com/marcalexiei/parla). Unpublished.

```tsx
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
```

- Set `runtime: '@parlajs/solid'` in `parla.config.ts`.
- A child takes `t: Translations<typeof checkout>`: pass `t={t()}`, read `props.t`.
- A server loads what it renders. Before hydrating, `await parla.load([...])`: Solid warns of a
  mismatch where a boundary hydrates without its namespaces.

## License

[MIT](./LICENSE)
