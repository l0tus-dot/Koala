<script lang="ts">
  import type { Snippet } from 'svelte';
  import type { HelpKey } from '../help';
  import HelpTip from '../HelpTip.svelte';

  /**
   * Champ avec libellé et aide : <label for> puis le bouton « ? » (hors du label, pour ne pas polluer
   * le nom accessible du champ), puis le contrôle, rendu par children(id).
   */
  let { label, help, children }: { label: string; help?: HelpKey; children: Snippet<[string]> } = $props();
  const id = $props.id();
</script>

<div class="field">
  <span class="field-label"><label for={id}>{label}</label>{#if help}<HelpTip {help} {label} />{/if}</span>
  {@render children(id)}
</div>
