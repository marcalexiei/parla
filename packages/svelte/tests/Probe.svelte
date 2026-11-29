<script>
  import { useLocale, useParlaLoaded } from '../src/index.ts';
  import { page } from './page.svelte.ts';
  import { shop } from './shop.ts';

  const locales = useLocale();
  const messages = useParlaLoaded([shop]);
</script>

<b>{page.count} {messages.t?.shop.title()} {locales.locale}</b>
