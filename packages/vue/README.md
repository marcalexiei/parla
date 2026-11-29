# @parlajs/vue

Vue 3 adapter for [Parla](https://github.com/marcalexiei/parla). Unpublished: it proves the core API.

```vue
<script setup lang="ts">
const { t } = await useParla([checkout]); // waits in <Suspense>; useParlaLoaded needs none
const { locale, setLocale } = useLocale();
const terms = () => t.value.checkout.terms({ link: (c) => h('a', { href: '/terms' }, [c]) });
</script>

<template>
  <p>{{ t.checkout.cart.items({ count: 3 }) }}</p>
  <p><component :is="terms" /></p>
</template>
```

Set `runtime: '@parlajs/vue'` in `parla.config.ts`, and wrap the app in `<ParlaProvider :parla>`.

## License

[MIT](./LICENSE)
