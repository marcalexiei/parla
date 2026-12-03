# @parlajs/vue

[![npm version][npmVersionBadge]][npmVersionURL]

[npmVersionBadge]: https://npmx.dev/api/registry/badge/version/@parlajs/vue
[npmVersionURL]: https://npmx.dev/package/@parlajs/vue

See it run in the [showcase](https://parlajs.github.io/parla-showcase/vue/).

Vue bindings for [Parla](https://github.com/parlajs/parla). Re-exports
[`@parlajs/core`](../core), with rich text as Vue's `VNodeChild`. Requires Vue 3.5.

```vue
<script setup lang="ts">
import { useLocale, useParla } from '@parlajs/vue';
import { h } from 'vue';

import { checkout } from './parla/namespaces/checkout.js'; // written by `parla build`

const { t } = await useParla([checkout]); // waits in <Suspense>; useParlaLoaded needs none
const { locale, switchLocale } = useLocale();
const terms = () => t.value.checkout.terms({ link: (c) => h('a', { href: '/terms' }, [c]) });
</script>

<template>
  <p>{{ t.checkout.cart.items({ count: 3 }) }}</p>
  <p><component :is="terms" /></p>
</template>
```

Wrap the app in `<ParlaProvider :parla>`, with `createParla({ catalog })`.

Docs: [`@parlajs/vue`](https://parlajs.github.io/parla/adapters/vue/).

## License

[MIT](./LICENSE)
