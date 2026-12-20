<script lang="ts">
  import { onMount } from 'svelte';
  import MarkerButton from './MarkerButton.svelte';
  import { settingsPage } from './settings.svelte';

  /** marker : dans la barre du projet, même bouton surligné que les autres. */
  let { marker = false }: { marker?: boolean } = $props();

  let button = $state<HTMLButtonElement>();
  // Retour de la page « Paramètres » : le focus revient ici.
  onMount(() => {
    if (!settingsPage.back) return;
    settingsPage.back = false;
    button?.focus();
  });
  const open = () => (settingsPage.open = true);
</script>

{#if marker}
  <MarkerButton bind:element={button} onclick={open} title="Paramètres">Paramètres</MarkerButton>
{:else}
  <button type="button" class="go" bind:this={button} onclick={open} title="Paramètres">Paramètres</button>
{/if}
