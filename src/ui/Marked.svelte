<script lang="ts">
  import { markParts } from './setting-index';
  import type { Finder } from './settings-search';

  /** Texte dont les mots cherchés sont surlignés ; query : les mots, ou la règle qui les situe. */
  let { text, query }: { text: string; query: string | Finder } = $props();
</script>

<!-- Un seul élément : dans une grille ou une rangée, chaque morceau deviendrait sinon une case à part. -->
<span>{#each markParts(text, query) as p}{#if p.hit}<mark>{p.text}</mark>{:else}{p.text}{/if}{/each}</span>
