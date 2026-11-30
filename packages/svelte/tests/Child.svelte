<script lang="ts">
  import type { Translations } from '../src/index.ts';
  import type { extra, shop } from './shop.ts';

  const { t }: { t: Translations<typeof shop | typeof extra> } = $props();
</script>

<b>{t.extra.hello()} {t.shop.title()}</b>
