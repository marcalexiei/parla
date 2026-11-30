<script>
  import Self from './Rich.svelte';

  let { value } = $props();
</script>

{#if typeof value === 'string'}{value}{:else if Array.isArray(value)}{#each value as part}<Self value={part} />{/each}{:else}{@render value.snippet(value.children)}{/if}
