<script lang="ts">
  import { onMount } from 'svelte';
  import { settingsPage } from './settings.svelte';

  let button = $state<HTMLButtonElement>();
  // Retour de la page « Paramètres » : le focus revient ici.
  onMount(() => {
    if (!settingsPage.back) return;
    settingsPage.back = false;
    button?.focus();
  });
</script>

<button type="button" bind:this={button} onclick={() => (settingsPage.open = true)} title="Paramètres">
  <svg viewBox="0 0 20 20" width="18" height="18" aria-hidden="true" focusable="false"><path d="M3 6h7M14 6h3M3 14h3M10 14h7M12 3.8a2.2 2.2 0 1 0 0 4.4 2.2 2.2 0 0 0 0-4.4zM8 11.8a2.2 2.2 0 1 0 0 4.4 2.2 2.2 0 0 0 0-4.4z" /></svg>
  <span class="label">Paramètres</span>
</button>

<style>
  button { display: inline-flex; align-items: center; justify-content: center; gap: 0.45rem; }
  svg { display: none; fill: none; stroke: currentColor; stroke-width: 1.6; stroke-linecap: round; }
  /* 1024 px : la barre du projet tient sur une ligne grâce à l'icône seule. */
  @media (min-width: 56.26rem) and (max-width: 71.875rem) {
    :global(.bar) svg { display: block; }
    :global(.bar) .label { position: absolute; width: 1px; height: 1px; overflow: hidden; clip-path: inset(50%); white-space: nowrap; }
  }
</style>
