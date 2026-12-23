<script lang="ts">
  import type { Device, Host } from '../model/types';

  /** Pictogramme du type d'équipement : switch (boîtier à ports), routeur (cercle à flèches), poste (écran) ou serveur (tour). Décoratif. */
  let { kind }: { kind: Device['kind'] | Host['kind'] } = $props();
</script>

<svg class="device-icon {kind}" viewBox="0 0 24 24" width="24" height="24" aria-hidden="true" focusable="false">
  {#if kind === 'switch'}
    <rect x="2" y="7" width="20" height="10" rx="2" fill="none" stroke="currentColor" stroke-width="1.8" />
    {#each [5, 9, 13, 17] as x (x)}
      <rect {x} y="12" width="2.4" height="2.6" fill="currentColor" />
    {/each}
    <circle cx="5.8" cy="9.6" r="0.9" fill="currentColor" />
  {:else if kind === 'pc'}
    <path d="M3 5h18v11H3zM8.5 20h7M12 16v4" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round" stroke-linecap="round" />
  {:else if kind === 'server'}
    <path d="M7 3h10v18H7zM10 7h4M10 10.5h4" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round" stroke-linecap="round" />
    <circle cx="12" cy="17" r="1.1" fill="currentColor" />
  {:else}
    <circle cx="12" cy="12" r="9.5" fill="none" stroke="currentColor" stroke-width="1.8" />
    <path d="M12 4.5v5M10 6.5l2-2 2 2M12 19.5v-5M10 17.5l2 2 2-2M4.5 12h5M6.5 10l-2 2 2 2M19.5 12h-5M17.5 10l2 2-2 2"
      fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" />
  {/if}
</svg>

<style>
  .device-icon { flex: none; }
  .switch { color: var(--switch-tint); }
  .router { color: var(--router-tint); }
</style>
