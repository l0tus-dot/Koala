<script lang="ts">
  import type { Snippet } from 'svelte';
  import type { HelpKey } from '../help';
  import HelpTip from '../HelpTip.svelte';

  /**
   * Champ avec libellé et aide : <label for> puis le bouton d'aide (hors du label, pour ne pas polluer
   * le nom accessible du champ), puis le contrôle, rendu par children(id).
   */
  /** helpLabel : nom donné au bouton d'aide quand le libellé se répète (« Ports (ligne 2) »). */
  let { label, help, helpLabel, children }:
    { label: string; help?: HelpKey; helpLabel?: string; children: Snippet<[string]> } = $props();
  const id = $props.id();
</script>

<div class="field">
  <span class="field-label"><label for={id} id="{id}-label">{label}</label>{#if help}<HelpTip {help} {label} {helpLabel} />{/if}</span>
  {@render children(id)}
</div>
