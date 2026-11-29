<script>
  import { setParla } from '../src/index.ts';

  let { parla, child: Child, namespace } = $props();
  if (parla) {
    setParla(parla);
  }
</script>

<svelte:boundary>
  <Child {namespace} />
  {#snippet pending()}<u>pending</u>{/snippet}
  {#snippet failed(error)}<em>{error.message}</em>{/snippet}
</svelte:boundary>
