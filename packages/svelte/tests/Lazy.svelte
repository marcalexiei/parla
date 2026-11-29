<script>
  import { useLocale, useParlaLoaded } from '../src/index.ts';

  let { namespace } = $props();
  const messages = useParlaLoaded([namespace]);
  const locales = useLocale();
</script>

{#if messages.t}<h1>{messages.t.shop.title()}</h1>{:else}<i>loading</i>{/if}<b>{locales.locales.join()}</b>
