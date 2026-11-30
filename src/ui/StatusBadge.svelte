<script lang="ts">
  import { deviceStatus } from './devices';
  import { alerts } from './state.svelte';

  /** Badge d'état d'un équipement : le texte porte l'information, la couleur ne fait que la doubler. */
  let { deviceId }: { deviceId: string } = $props();
  const status = $derived(deviceStatus(alerts(), deviceId));
</script>

<span class="badge {status.level}">{#if status.level === 'ok'}<span aria-hidden="true">✓ </span>{/if}{status.text}</span>

<style>
  .badge {
    display: inline-block; padding: 0.05rem 0.5rem; border-radius: 999px; font-size: 0.78rem; font-weight: 600;
    white-space: nowrap; border: 1px solid currentColor;
  }
  .ok { color: var(--ok); background: var(--ok-bg); }
  .warning { color: var(--warn); background: var(--warn-bg); }
  .error { color: var(--danger); background: var(--danger-bg); }
</style>
