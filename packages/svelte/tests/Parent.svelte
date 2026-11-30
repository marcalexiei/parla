<script>
  import { useParla } from '../src/index.ts';
  import Child from './Child.svelte';
  import { extra, shop } from './shop.ts';

  const messages = useParla([shop, extra]);
  const t = $derived(await messages.t);
</script>

<Child {t} />
