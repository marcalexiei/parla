<script>
  import Posts from './Posts.svelte';
  import Probe from './Probe.svelte';
  import { page } from './page.svelte.ts';
</script>

<svelte:boundary><Posts />{#snippet pending()}...{/snippet}</svelte:boundary>
<Probe />
{#if page.late}<svelte:boundary><Probe />{#snippet pending()}...{/snippet}</svelte:boundary>{/if}
