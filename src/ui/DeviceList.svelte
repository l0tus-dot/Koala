<script lang="ts">
  import type { Project } from '../model/types';
  import DeviceIcon from './DeviceIcon.svelte';
  import { DEVICE_KINDS, deviceName, modelName } from './devices';
  import { settings } from './settings.svelte';
  import StatusBadge from './StatusBadge.svelte';
  import { tick, untrack } from 'svelte';
  import { cascade, collapse } from './motion/motion';
  import { reorder, type Step } from './motion/reorder';
  import { swipe } from './motion/swipe';
  import { addDevice, app, deleteDevice, moveDevice, orderedDevices, selectDevice } from './state.svelte';

  /** current : équipement marqué comme affiché (null en vue plan : aucun). */
  let { project, current: shown }: { project: Project; current: string | null } = $props();


  // Mode équipement seul : pas d'ajout, sauf s'il ne reste aucun équipement.
  const canAdd = $derived(project.mode !== 'single' || project.devices.length === 0);

  /** Rangés par un tri automatique (paramètres), les équipements ne se déplacent pas : il les remettrait en place. */
  const movable = $derived(settings.deviceSort === 'added' && project.devices.length > 1);
  let said = $state('');
  /** L'équipement saisi : son rang change si la liste change pendant le déplacement (Ctrl+Z). */
  let grabbed = '';
  /** Déplacement au clavier, dit aux lecteurs d'écran. */
  function onstep(step: Step, from: number, at: number) {
    const place = `place ${at + 1} sur ${project.devices.length}`;
    if (step === 'grab') grabbed = project.devices[from].id;
    const moved = project.devices.find((d) => d.id === grabbed);
    // Disparu entre-temps : plus rien à annoncer.
    if (!moved) { said = ''; return; }
    const name = deviceName(moved);
    said = {
      grab: `${name} saisi, ${place}. Flèches pour déplacer, Espace pour déposer, Échap pour annuler.`,
      move: `${name}, ${place}.`, drop: `${name} déposé, ${place}.`, cancel: `Déplacement annulé, ${name} reste à sa place.`,
    }[step];
  }

  let list = $state<HTMLElement>();
  /** Suppression au clavier ou par glissement, sans question : un message propose de l'annuler. Le focus va à la carte voisine. */
  async function remove(id: string) {
    const order = orderedDevices(project).map((d) => d.id);
    const focused = document.activeElement?.closest<HTMLElement>('.card')?.dataset.deviceId === id;
    const at = order.indexOf(id);
    deleteDevice(id);
    if (!focused) return;
    await tick();
    const next = order[at + 1] ?? order[at - 1];
    (list?.querySelector<HTMLElement>(`[data-device-id="${next}"]`) ?? document.querySelector<HTMLElement>('.add-switch'))?.focus();
  }
</script>

<ul class="devices" bind:this={list} {@attach (ul) => untrack(() => cascade(ul, app.project))}
  {@attach movable && ((ul) => reorder(ul, { onmove: (from, to) => moveDevice(project.devices[from].id, to), onstep }))}>
  {#each orderedDevices(project) as d (d.id)}
    {@const current = d.id === shown}
    <li transition:collapse>
      <span class="bin" aria-hidden="true"><span>Supprimer</span></span>
      <button type="button" class="card {d.kind}" class:current aria-current={current ? 'true' : undefined}
        aria-keyshortcuts="Alt+ArrowUp Alt+ArrowDown Delete" {@attach (el) => swipe(el, () => remove(d.id))}
        onkeydown={(e) => { if (e.key === 'Delete') { e.preventDefault(); remove(d.id); } }} data-device-id={d.id} title={[(settings.menuCollapsed || settings.nav === 'dock') && `${deviceName(d)} (${modelName(d.model)})`, project.devices.length > 1 && 'Alt + ↑/↓ pour changer d’équipement'].filter(Boolean).join('\n') || undefined} onclick={() => selectDevice(d.id)}>
        <DeviceIcon kind={d.kind} />
        <span class="names">
          <span class="line"><strong class="host">{deviceName(d)}</strong><StatusBadge deviceId={d.id} compact /></span>
          <small class="model">{modelName(d.model)}</small>
        </span>
      </button>
      {#if movable}
        <button type="button" class="grip" aria-label="Déplacer {deviceName(d)}" title="Glisser pour déplacer (clavier : Espace, puis les flèches)">
          <svg viewBox="0 0 6 14" width="6" height="14" aria-hidden="true"><path d="M1 2h.01M5 2h.01M1 7h.01M5 7h.01M1 12h.01M5 12h.01" /></svg>
        </button>
      {/if}
    </li>
  {/each}
</ul>
<p role="status" class="visually-hidden">{said}</p>
{#if project.devices.length === 0}
  <p class="hint">Aucun équipement : ajoute un switch ou un routeur.</p>
{/if}
{#if canAdd}
  <div class="actions">
    {#each DEVICE_KINDS as k (k.kind)}
      <button type="button" class="rail-add add-{k.kind}" onclick={() => addDevice(k.kind)}>+ {k.label}</button>
    {/each}
  </div>
{/if}

<style>
  /* overflow-anchor : une carte déplacée n'emmène pas le défilement avec elle. */
  .devices { overflow-anchor: none; --row-gap: 0.25rem; list-style: none; margin: 0; padding: 0; display: flex; flex-direction: column; gap: var(--row-gap); }
  /* Glisser une carte : le fond dit ce qui va arriver, et se remplit de rouge dès qu'un relâchement supprimerait. */
  li { position: relative; border-radius: 6px; }
  li:global(:is([data-swipe], [inert])) { overflow: clip; }
  .bin {
    position: absolute; inset: 0; display: flex; align-items: center; padding: 0 0.7rem; border-radius: inherit;
    visibility: hidden; background: color-mix(in srgb, var(--rail-ink) 12%, transparent); font-size: 0.85rem; font-weight: 600;
    transition: background-color var(--motion-fast);
  }
  li:global([data-swipe]) .bin { visibility: visible; }
  li:global([data-side='left']) .bin { justify-content: flex-end; }
  li:global([data-swipe='armed']) .bin { background: #b3261e; color: #fff; }
  li:global([data-swipe]) .card { position: relative; background: var(--rail); border-color: var(--rail-muted); }
  li:global([data-swipe]) .card.current { background: var(--rail-on); }
  /* Poignée : dans la marge gauche de la carte, sans place à elle. Au doigt, seule à ne pas faire défiler. */
  .grip {
    position: absolute; inset: 0 auto 0 0; width: 1.2rem; display: flex; align-items: center; justify-content: flex-start; padding: 0 0 0 0.15rem;
    border-color: transparent; background: none; color: var(--muted); cursor: grab; touch-action: none; opacity: 0;
    transition: opacity var(--motion-fast);
  }
  .grip path { stroke: currentColor; stroke-width: 1.75; stroke-linecap: round; }
  li:hover .grip, .grip:focus-visible { opacity: 1; }
  .card.current + .grip { color: var(--rail-on-muted); }
  @media (any-pointer: coarse) { .grip { width: 1.75rem; opacity: 1; } }
  li:global([data-swipe]) .grip { opacity: 0; }
  /* Carte saisie : sa ligne marque l'emplacement de dépôt. */
  li:global([data-drag]) { background: color-mix(in srgb, var(--rail-ink) 10%, transparent); outline: 1px dashed var(--rail-muted); outline-offset: -1px; cursor: grabbing; }
  li:global(:is([data-drag], [data-drop])) { z-index: 1; }
  li:global(:is([data-drag], [data-drop])) .card { position: relative; background: var(--rail); border-color: var(--rail-muted); box-shadow: 0 4px 14px rgb(0 0 0 / 0.35); }
  li:global(:is([data-drag], [data-drop])) .card.current { background: var(--rail-on); }
  li:global([data-drag]) .grip:not(:focus-visible) { opacity: 0; }
  /* Carte : la couleur du type vit dans le pictogramme ; la sélection, dans le fond et la bordure d'accent. */
  .card {
    width: 100%; display: flex; align-items: center; gap: 0.6rem; text-align: left; padding: 0.45rem 0.6rem;
    border-color: transparent; background: transparent;
  }
  li:where(:hover) .card { border-color: var(--border); background: var(--bg); }
  /* Sur le rail : la carte affichée devient une plaque claire (forme pleine, pas seulement une teinte). */
  .card.current {
    border-color: var(--rail-on-ink); box-shadow: inset 0 0 0 1px var(--rail-on-ink);
    background: var(--rail-on); color: var(--rail-on-ink); --muted: var(--rail-on-muted);
    --mark-ok: var(--rail-on-muted); --mark-warn: #6b4300; --mark-error: #8f1d14;
  }
  /* Couleurs forcées (contraste élevé de Windows) : fonds et ombres disparaissent, un contour les remplace. */
  @media (forced-colors: active) {
    .card.current:not(:focus-visible) { outline: 2px solid Highlight; outline-offset: -2px; }
  }
  .names { flex: 1; min-width: 0; display: flex; flex-direction: column; gap: 0.15rem; line-height: 1.2; }
  .line { display: flex; align-items: center; justify-content: space-between; gap: 0.15rem 0.4rem; }
  .host { overflow-wrap: anywhere; min-width: 3ch; }
  .model { color: var(--muted); font-size: 0.78rem; }
  .hint { margin: 0.5rem 0.25rem 0; font-size: 0.78rem; }
  .actions { margin: 0.75rem 0 0; }
  .actions button { flex: 1 0 auto; }
  /* Menu replié (paramètres) : pictogramme, nom court dessous, état réduit à son signe. Le reste est lu et dans l'infobulle. */
  @media (min-width: 56.26rem) {
    :global(.collapsed) .bin span { display: none; }
    :global(.collapsed) .card { position: relative; flex-direction: column; gap: 0.2rem; padding: 0.4rem 0.2rem; text-align: center; }
    :global(.collapsed) .names { width: 100%; }
    :global(.collapsed) .line { justify-content: center; flex-wrap: nowrap; }
    :global(.collapsed) .host { font-size: 0.72rem; }
    /* À côté du pictogramme : le nom garde toute la largeur. */
    :global(.collapsed) .line > :global(.state) { position: absolute; top: 0.3rem; right: 0.2rem; }
    :global(.collapsed) .line > :global(.state span[aria-hidden]) { display: none; }
    :global(.collapsed) .devices { margin-top: 0.75rem; }
    :global(.collapsed) :is(.model, .hint) {
      position: absolute; width: 1px; height: 1px; overflow: hidden; clip-path: inset(50%); white-space: nowrap;
    }
    :global(.collapsed) .actions button { width: 100%; }
  }
  /* Barre latérale large (écran étroit : elle passe au-dessus du formulaire) : cartes en grille. */
  @container side (width > 28rem) {
    .devices { display: grid; grid-template-columns: repeat(auto-fill, minmax(12rem, 1fr)); }
    .actions button { flex: none; }
  }
</style>
