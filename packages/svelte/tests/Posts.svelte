<script>
  import { useLocale } from '../src/index.ts';
  import { page } from './page.svelte.ts';

  const locales = useLocale();
  const posts = $derived(await page.posts(locales.locale));
</script>

<i>{posts}</i>
