<script lang="ts">
  import { getModel } from '../catalog/models';
  import type { Project } from '../model/types';
  import DeviceIcon from './DeviceIcon.svelte';
  import { deviceName } from './devices';
  import StatusBadge from './StatusBadge.svelte';
  import { addDevice, selectDevice } from './state.svelte';

  /** current : équipement marqué comme affiché (null en vue plan : aucun). */
  let { project, current: shown }: { project: Project; current: string | null } = $props();

  const modelOf = (key: string) => getModel(key)?.label ?? key;

  // Mode équipement seul : pas d'ajout, sauf s'il ne reste aucun équipement.
  const canAdd = $derived(project.mode !== 'single' || project.devices.length === 0);
</script>

<ul class="devices">
  {#each project.devices as d (d.id)}
    {@const current = d.id === shown}
    <li>
      <button type="button" class="card {d.kind}" class:current aria-current={current ? 'true' : undefined}
        aria-keyshortcuts="Alt+ArrowUp Alt+ArrowDown" data-device-id={d.id} onclick={() => selectDevice(d.id)}>
        <DeviceIcon kind={d.kind} />
        <span class="names">
          <span class="line"><strong class="host">{deviceName(d)}</strong><StatusBadge deviceId={d.id} /></span>
          <small class="model">{modelOf(d.model)}</small>
        </span>
      </button>
    </li>
  {/each}
</ul>
{#if project.devices.length > 1}
  <p class="hint alt-hint">Alt + ↑/↓ pour changer d’équipement</p>
{/if}
{#if project.devices.length === 0}
  <p class="hint">Aucun équipement : ajoute un switch ou un routeur.</p>
{/if}
{#if canAdd}
  <div class="actions">
    <button type="button" class="add add-switch" onclick={() => addDevice('switch')}>+ Switch</button>
    <button type="button" class="add add-router" onclick={() => addDevice('router')}>+ Routeur</button>
  </div>
{/if}

<style>
  .devices { list-style: none; margin: 0; padding: 0; display: flex; flex-direction: column; gap: 0.25rem; }
  /* Carte : la couleur du type vit dans le pictogramme ; la sélection, dans le fond et la bordure d'accent. */
  .card {
    width: 100%; display: flex; align-items: center; gap: 0.6rem; text-align: left; padding: 0.45rem 0.6rem;
    border-color: transparent; background: transparent;
  }
  .card:hover { border-color: var(--border); background: var(--bg); }
  /* Sur le rail : la carte affichée devient une plaque claire (forme pleine, pas seulement une teinte). */
  .card.current {
    border-color: var(--rail-on-ink); box-shadow: inset 0 0 0 1px var(--rail-on-ink);
    background: var(--rail-on); color: var(--rail-on-ink); --muted: var(--rail-on-muted);
  }
  /* Couleurs forcées (contraste élevé de Windows) : fonds et ombres disparaissent, un contour les remplace. */
  @media (forced-colors: active) {
    .card.current:not(:focus-visible) { outline: 2px solid Highlight; outline-offset: -2px; }
  }
  .names { flex: 1; min-width: 0; display: flex; flex-direction: column; gap: 0.15rem; line-height: 1.2; }
  .line { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 0.15rem 0.4rem; }
  .host { overflow-wrap: anywhere; min-width: 3ch; }
  .model { color: var(--muted); font-size: 0.78rem; }
  .hint { margin: 0.5rem 0.25rem 0; font-size: 0.78rem; }
  /* Pas de touche Alt sur un écran tactile seul. */
  @media (hover: none) and (pointer: coarse) {
    .alt-hint { display: none; }
  }
  .actions { margin: 0.75rem 0 0; }
  .actions button { flex: 1; padding: 0.4rem 0.5rem; font-size: 0.9rem; }
  /* Barre latérale large (écran étroit : elle passe au-dessus du formulaire) : cartes en grille. */
  @container side (width > 28rem) {
    .devices { display: grid; grid-template-columns: repeat(auto-fill, minmax(12rem, 1fr)); }
    .actions button { flex: none; }
  }
</style>
