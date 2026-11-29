<script>
  import { useLocale, useParla } from '../src/index.ts';
  import Rich from './Rich.svelte';
  import { shop } from './shop.ts';

  const locales = useLocale();
  const messages = useParla([shop]);
  const t = $derived(await messages.t);
</script>

{#snippet link(children)}<a href="/terms"><Rich value={children} /></a>{/snippet}

<h1>{t.shop.title()}</h1>
<p><Rich value={t.shop.terms({ name: '<b>', link: (children) => ({ snippet: link, children }) })} /></p>
<button onclick={() => locales.setLocale(locales.locale === 'en' ? 'it' : 'en')}>{locales.locale}</button>
