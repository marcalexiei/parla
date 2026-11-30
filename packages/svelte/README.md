# @parlajs/svelte

Svelte bindings for [Parla](https://github.com/marcalexiei/parla). Re-exports
[`@parlajs/core`](../core), with rich text as data a component renders. Requires Svelte 5.36.

```svelte
<script lang="ts">
  import { useParla } from '@parlajs/svelte';
  import { checkout } from './parla/namespaces/checkout.js'; // written by `parla build`
  import Rich from './Rich.svelte';

  const messages = useParla([checkout]); // experimental.async; useParlaLoaded needs none
  const t = $derived(await messages.t);
</script>

{#snippet link(children)}<a href="/terms"><Rich value={children} /></a>{/snippet}

<p>{t.checkout.cart.items({ count: 3 })}</p>
<Rich value={t.checkout.terms({ link: (children) => ({ snippet: link, children }) })} />
```

Set `runtime: '@parlajs/svelte'` in `parla.config.ts`, and call `setParla(createParla({ catalog }))`
in the root component. `Rich` is [a component of your own](https://marcalexiei.github.io/parla/adapters/svelte#rich-text).

## License

[MIT](./LICENSE)
