# @parlajs/svelte

[![npm version][npmVersionBadge]][npmVersionURL]

[npmVersionBadge]: https://npmx.dev/api/registry/badge/version/@parlajs/svelte
[npmVersionURL]: https://npmx.dev/package/@parlajs/svelte

See it run in the [showcase](https://parlajs.github.io/parla-showcase/svelte/).

Svelte bindings for [Parla](https://github.com/parlajs/parla). Re-exports
[`@parlajs/core`](../core), with rich text as data that `<Rich>` renders. Requires Svelte 5.55.1.

```svelte
<script lang="ts">
  import { Rich, useParla } from '@parlajs/svelte';
  import { checkout } from './parla/namespaces/checkout.js'; // written by `parla build`

  const messages = useParla([checkout]); // experimental.async; useParlaLoaded needs none
  const t = $derived(await messages.t);
</script>

{#snippet link(children)}<a href="/terms"><Rich value={children} /></a>{/snippet}

<p>{t.checkout.cart.items({ count: 3 })}</p>
<Rich value={t.checkout.terms({ link: (children) => ({ snippet: link, children }) })} />
```

Call `setParla(createParla({ catalog }))` in the root component.

Docs: [`@parlajs/svelte`](https://parlajs.github.io/parla/adapters/svelte/).

## License

[MIT](./LICENSE)
