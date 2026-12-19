<script lang="ts">
  import { markParts } from './setting-index';

  /** Texte dont les mots cherchés sont surlignés. */
  let { text, query }: { text: string; query: string } = $props();
</script>

{#each markParts(text, query) as p}{#if p.hit}<mark>{p.text}</mark>{:else}{p.text}{/if}{/each}
