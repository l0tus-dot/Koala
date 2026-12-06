<script lang="ts">
  import { alertPanel, alerts, goToAlert } from './state.svelte';

  /** Liste détaillée des alertes, dépliée sous la barre du projet ; une alerte cliquable mène au champ. */
  const list = $derived(alerts());

  function onKeydown(e: KeyboardEvent) {
    if (e.key !== 'Escape') return;
    alertPanel.open = false;
    document.getElementById('alert-toggle')?.focus();
  }
</script>

{#if alertPanel.open && list.length}
  <!-- svelte-ignore a11y_no_noninteractive_element_interactions -->
  <ul id="alert-list" aria-label="Liste des alertes" onkeydown={onKeydown}>
    {#each list as a}
      {@const label = `${a.level === 'error' ? 'Erreur' : 'Attention'} : ${a.message}`}
      <li class={a.level === 'error' ? 'err' : 'warn'}>
        {#if a.deviceId || a.field?.startsWith('vlans[')}
          <button type="button" class="link" onclick={() => goToAlert(a)}>{label}</button>
        {:else}
          <span>{label}</span>
        {/if}
      </li>
    {/each}
  </ul>
{/if}

<style>
  ul {
    list-style: none; margin: 0; padding: 0.5rem 1rem; display: grid; gap: 0.25rem; max-height: 14rem; overflow: auto;
    background: var(--surface); border-bottom: 1px solid var(--border);
  }
  li { border-radius: 6px; font-size: 0.9rem; }
  li > span, li > .link { display: block; width: 100%; text-align: left; padding: 0.35rem 0.6rem; border-radius: 6px; }
  li.err > span, li.err > .link { background: var(--danger-bg); color: var(--danger); border-color: var(--danger); }
  li.warn > span, li.warn > .link { background: var(--warn-bg); color: var(--warn); }
</style>
