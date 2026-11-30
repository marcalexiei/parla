# @parlajs/vue

Vue bindings for [Parla](https://github.com/marcalexiei/parla). Re-exports
[`@parlajs/core`](../core), with rich text as Vue's `VNodeChild`. Requires Vue 3.5.

```vue
<script setup lang="ts">
import { useLocale, useParla } from '@parlajs/vue';
import { h } from 'vue';

import { checkout } from './parla/namespaces/checkout.js'; // written by `parla build`

const { t } = await useParla([checkout]); // waits in <Suspense>; useParlaLoaded needs none
const { locale, setLocale } = useLocale();
const terms = () => t.value.checkout.terms({ link: (c) => h('a', { href: '/terms' }, [c]) });
</script>

<template>
  <p>{{ t.checkout.cart.items({ count: 3 }) }}</p>
  <p><component :is="terms" /></p>
</template>
```

Set `runtime: '@parlajs/vue'` in `parla.config.ts`, and wrap the app in
`<ParlaProvider :parla>`, with `createParla({ catalog })`.

## License

[MIT](./LICENSE)
