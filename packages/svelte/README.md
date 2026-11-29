# @parlajs/svelte

Svelte 5 adapter for [Parla](https://github.com/marcalexiei/parla). Unpublished: it proves the core API.

```svelte
<script>
  const messages = useParla([checkout]); // experimental.async; useParlaLoaded needs none
  const t = $derived(await messages.t);
</script>

{#snippet link(children)}<a href="/terms"><Rich value={children} /></a>{/snippet}

<p>{t.checkout.cart.items({ count: 3 })}</p>
<Rich value={t.checkout.terms({ link: (children) => ({ snippet: link, children }) })} />
```

Set `runtime: '@parlajs/svelte'` in `parla.config.ts`, and call `setParla(parla)` in the root
component. `Rich` is `tests/Rich.svelte`; shipping it needs a `svelte-package` build.

## License

[MIT](./LICENSE)
