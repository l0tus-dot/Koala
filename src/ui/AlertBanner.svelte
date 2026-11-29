<script lang="ts">
  import { alerts, selectDevice } from './state.svelte';

  const list = $derived(alerts());
  const errors = $derived(list.filter((a) => a.level === 'error').length);
  const warnings = $derived(list.length - errors);
  let open = $state(false);

  const plural = (n: number, word: string) => `${n} ${word}${n > 1 ? 's' : ''}`;
  const summary = $derived(
    [plural(errors, 'erreur'), plural(warnings, 'avertissement')].join(', '),
  );
</script>

<section class="alert-banner" class:has-error={errors > 0} aria-label="Alertes">
  <div class="head">
    {#if list.length === 0}
      <p role="status">Aucune alerte.</p>
    {:else}
      <p role="status">{summary}</p>
      <button type="button" aria-expanded={open} aria-controls={open ? 'alert-list' : undefined} onclick={() => (open = !open)}>
        {open ? 'Masquer les alertes' : 'Afficher les alertes'}
      </button>
    {/if}
  </div>
  {#if open && list.length}
    <ul id="alert-list">
      {#each list as a}
        {@const label = `${a.level === 'error' ? 'Erreur' : 'Attention'} : ${a.message}`}
        <li class={a.level === 'error' ? 'err' : 'warn'}>
          {#if a.deviceId}
            {@const id = a.deviceId}
            <button type="button" class="link" onclick={() => selectDevice(id)}>{label}</button>
          {:else}
            <span>{label}</span>
          {/if}
        </li>
      {/each}
    </ul>
  {/if}
</section>

<style>
  .alert-banner { padding: 0.4rem 1rem; background: var(--surface); border-bottom: 1px solid var(--border); }
  .alert-banner.has-error { border-left: 6px solid var(--danger); }
  .head { display: flex; flex-wrap: wrap; gap: 0.8rem; align-items: center; }
  .head p { margin: 0; font-weight: 600; }
  ul { list-style: none; margin: 0.4rem 0 0; padding: 0; display: grid; gap: 0.25rem; max-height: 14rem; overflow: auto; }
  li { border-radius: 6px; font-size: 0.9rem; }
  li > span, li > .link { display: block; width: 100%; text-align: left; padding: 0.35rem 0.6rem; border-radius: 6px; }
  li.err > span, li.err > .link { background: var(--danger-bg); color: var(--danger); border-color: var(--danger); }
  li.warn > span, li.warn > .link { background: var(--warn-bg); }
</style>
