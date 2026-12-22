<script module lang="ts">
  /** Action qui installe la nouvelle version et recharge la page ; null tant qu'aucune mise à jour n'attend. */
  let recharger = $state<(() => void) | null>(null);

  /**
   * Appelé par main.ts quand le service worker de la PWA a une nouvelle version prête.
   * Jamais appelé dans le fichier HTML unique : le bandeau n'y apparaît donc pas.
   */
  export function signalerMiseAJour(action: (() => void) | null): void {
    recharger = action;
  }
</script>

<script lang="ts">
  import { app, confirmLeave, hasPasswords, keptCopy, leaveNow } from './state.svelte';

  /** Le brouillon change aussi depuis un autre onglet. */
  let changes = $state(0);
  const unsaved = $derived.by(() => {
    void changes;
    return !!app.project || hasPasswords(keptCopy());
  });

  async function reload() {
    if (!(await confirmLeave())) return;
    leaveNow();
    recharger?.();
  }
</script>

<svelte:window onstorage={() => changes++} />

<!--
  Le brouillon est enregistré automatiquement, sauf les mots de passe : « Recharger » prévient s'il n'a pas pu l'être.
  Zone d'annonce toujours présente (lue par les lecteurs d'écran quand son texte arrive) ; seuls le texte et le bouton changent.
-->
<div role="status">
  {#if recharger}
    <div class="update">
      <span>Nouvelle version disponible.{#if unsaved}{' '}Les mots de passe ne seront pas gardés : enregistre d'abord si besoin.{/if}</span>
      <button type="button" class="small primary" onclick={reload}>Recharger</button>
    </div>
  {/if}
</div>

<style>
  .update {
    position: fixed; bottom: calc(1rem + var(--dock-gap, 0px)); left: 50%; transform: translateX(-50%); z-index: 20;
    display: flex; align-items: center; gap: 0.75rem; width: max-content; max-width: calc(100vw - 2rem);
    padding: 0.6rem 0.8rem 0.6rem 1rem; border: 1px solid var(--border); border-radius: 8px;
    background: var(--surface); color: var(--text); box-shadow: 0 4px 16px rgb(0 0 0 / 0.18);
  }
  button { flex: none; }
</style>
