<script lang="ts">
  import { deviceStatus } from './devices';
  import StateMark from './StateMark.svelte';
  import { alerts } from './state.svelte';

  /** État d'un équipement, en toutes lettres ; compact : le même signe que les catégories du formulaire (menu). */
  let { deviceId, compact = false }: { deviceId: string; compact?: boolean } = $props();
  const status = $derived(deviceStatus(alerts(), deviceId));
</script>

{#if compact}
  <StateMark state={status.level === 'ok' ? 'set' : status.level} count={status.errors || status.warnings} said={status.text} />
{:else}
  <span class="badge {status.level}">{#if status.level === 'ok'}<span aria-hidden="true">✓ </span>{/if}{status.text}</span>
{/if}

<style>
  .badge {
    display: inline-block; padding: 0.05rem 0.5rem; border-radius: 999px; font-size: 0.78rem; font-weight: 600;
    white-space: nowrap; border: 1px solid currentColor;
  }
  .ok { color: var(--ok); background: var(--ok-bg); }
  .warning { color: var(--warn); background: var(--warn-bg); }
  .error { color: var(--danger); background: var(--danger-bg); }
</style>
