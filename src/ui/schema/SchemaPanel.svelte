<script lang="ts">
  import { tick } from 'svelte';
  import { schema } from './schema.svelte';
  import CablePanel from './CablePanel.svelte';
  import DevicePanel from './DevicePanel.svelte';
  import HostPanel from './HostPanel.svelte';
  import GroupPanel from './GroupPanel.svelte';
  import OverviewPanel from './OverviewPanel.svelte';

  /** Détails de ce qui est choisi ; rien de choisi : le réseau entier. */
  const one = $derived(schema.picked.length === 1 && !schema.cables.length ? schema.picked[0] : null);
  const cable = $derived(schema.cables.length === 1 && !schema.picked.length ? schema.cables[0] : null);
  /**
   * Le panneau change sous le focus (une remarque, un câble, « Supprimer »…) : le bouton disparu le laissait retomber au début de
   * la page. Il passe au titre du nouveau panneau, mais seulement s'il était dans le panneau.
   */
  let aside = $state<HTMLElement>();
  let inside = false;
  const shown = $derived(one ?? cable ?? (schema.picked.length || schema.cables.length ? 'groupe' : 'réseau'));
  $effect(() => {
    void shown;
    void tick().then(() => {
      const lost = !document.activeElement || document.activeElement === document.body;
      if (inside && lost) document.getElementById('schema-panel-title')?.focus();
    });
  });
  /** Échap : retour sur l'élément choisi, dans le schéma. */
  function onkeydown(e: KeyboardEvent) {
    if (e.key !== 'Escape' || e.defaultPrevented) return;
    document.querySelector<HTMLElement>('.schema :is(.svelte-flow__node, .svelte-flow__edge).selected')?.focus();
  }
</script>

<svelte:window onfocusin={(e) => (inside = !!aside?.contains(e.target as Node))} onpointerdown={(e) => (inside = !!aside?.contains(e.target as Node))} />
<!-- svelte-ignore a11y_no_noninteractive_element_interactions -->
<aside bind:this={aside} aria-labelledby="schema-panel-title" {onkeydown}>
  {#if one}{#key one}{#if schema.hostById.has(one)}<HostPanel id={one} />{:else}<DevicePanel id={one} />{/if}{/key}
  {:else if cable}{#key cable}<CablePanel id={cable} />{/key}
  {:else if schema.picked.length || schema.cables.length}<GroupPanel />
  {:else}<OverviewPanel />{/if}
</aside>

<style>
  aside { min-height: 0; overflow: auto; scrollbar-gutter: stable; padding: 1rem 1.1rem 2rem; border-left: 1px solid var(--border); background: var(--surface); }
  aside :global(h2) { font-size: 1.15rem; overflow-wrap: anywhere; outline-offset: 4px; }
  aside :global(h3) { margin: 1.1rem 0 0.35rem; font-size: 0.9rem; font-weight: 600; }
  aside :global(.sub) { margin: 0.1rem 0 0.6rem; color: var(--muted); font-size: 0.88rem; }
  aside :global(ul.rows) { margin: 0; padding: 0; list-style: none; }
  aside :global(ul.rows > li) { border-top: 1px solid var(--border); }
  aside :global(ul.rows > li:last-child) { border-bottom: 1px solid var(--border); }
  aside :global(.row) { width: 100%; padding: 0.45rem 0.35rem; border-radius: 0; background: none; text-align: left; font-size: 0.9rem; }
  aside :global(.row:hover) { background: var(--marker); color: var(--marker-ink); }
  aside :global(.row small) { display: block; color: var(--muted); }
  aside :global(.row:hover small) { color: inherit; }
  aside :global(:is(.field, .stack) select) { width: 100%; }
  aside :global(.field) { margin: 0.6rem 0; }
  aside :global(.foot) { margin-top: 1.2rem; padding-top: 0.6rem; border-top: 1px solid var(--border); justify-content: space-between; }
  aside :global(.result) { margin: 0.5rem 0; padding: 0.5rem 0.7rem; border: 1px solid var(--border); border-radius: 6px; background: var(--bg); font-size: 0.9rem; }
  aside :global(.result p) { margin: 0.15rem 0; }
  aside :global(.result.loss) { border-color: var(--danger); }
</style>
