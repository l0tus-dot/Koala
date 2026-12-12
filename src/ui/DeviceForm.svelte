<script lang="ts">
  import Field from './forms/Field.svelte';
  import { onMount, setContext, tick, untrack } from 'svelte';
  import { getModel, MODELS } from '../catalog/models';
  import type { Device, Project } from '../model/types';
  import DeviceIcon from './DeviceIcon.svelte';
  import { alertsBySection, changeModel, defaultOpenSections, deviceName as nameOf, type SectionContext } from './devices';
  import CommonFields from './forms/CommonFields.svelte';
  import FieldAlerts from './forms/FieldAlerts.svelte';
  import { describedBy } from './forms/helpers';
  import L3Ignored from './forms/L3Ignored.svelte';
  import RouterFields from './forms/RouterFields.svelte';
  import SwitchFields from './forms/SwitchFields.svelte';
  import StatusBadge from './StatusBadge.svelte';
  import { askConfirm } from './confirm.svelte';
  import { alerts, app, fieldAlerts, formFocus, neighbourDevice, removeDevice, selectDevice } from './state.svelte';

  /** Formulaire d'un équipement ; recréé à chaque changement d'équipement (bloc {#key} de Workspace). */
  let { device, project }: { device: Device; project: Project } = $props();

  const all = $derived(alerts());
  const models = $derived(MODELS.filter((m) => m.kind === device.kind));
  const modelLabel = $derived(getModel(device.model)?.label ?? device.model);
  const uid = $props.id();
  const modelList = $derived(fieldAlerts(all, device.id, 'model'));

  /** Alertes de l'équipement par section, regroupées une seule fois pour toutes les sections. */
  const bySection = $derived(alertsBySection(all, device, project));

  // Sections ouvertes par défaut, décidées à l'affichage : elles ne se referment pas pendant la saisie.
  setContext<SectionContext>('device-sections', {
    device: () => device,
    project: () => project,
    alerts: () => bySection,
    defaults: untrack(() => defaultOpenSections(alerts(), device, project)),
  });

  const prev = $derived(app.selectedDeviceId === device.id ? neighbourDevice(-1) : undefined);
  const next = $derived(app.selectedDeviceId === device.id ? neighbourDevice(1) : undefined);

  let root = $state<HTMLElement>();
  let head = $state<HTMLElement>();
  let titleEl = $state<HTMLElement>();
  let modelSelect = $state<HTMLSelectElement>();

  onMount(() => {
    if (!formFocus.pending) return;
    formFocus.pending = false;
    root?.scrollIntoView?.({ block: 'start' });
    titleEl?.focus({ preventScroll: true });
  });

  // Hauteur réelle de l'en-tête collant, pour la marge de défilement (scroll-padding de Workspace) :
  // un champ qui reçoit le focus ne passe pas dessous, même quand l'en-tête tient sur deux lignes.
  $effect(() => {
    if (!head || typeof ResizeObserver === 'undefined') return;
    const el = head;
    const set = () => document.documentElement.style.setProperty('--device-head-h', `${el.offsetHeight}px`);
    const observer = new ResizeObserver(set);
    observer.observe(el);
    set();
    return () => observer.disconnect();
  });

  /** Passe à un autre équipement : défilement en haut de son formulaire et focus sur son en-tête. */
  function go(id: string) {
    formFocus.pending = true;
    selectDevice(id);
  }

  async function remove() {
    const name = nameOf(device);
    const id = device.id;
    const ok = await askConfirm({ title: `Supprimer ${name} ?`, confirm: `Supprimer ${name}`, cancel: 'Garder', danger: true });
    if (!ok) return;
    removeDevice(id);
    await tick();
    document.querySelector<HTMLElement>('.card[aria-current="true"], .add-switch')?.focus();
  }
</script>

<section class="device-form" aria-labelledby="{uid}-title" bind:this={root}>
  <div class="device-head {device.kind}" bind:this={head}>
    <DeviceIcon kind={device.kind} />
    <h2 id="device-title" tabindex="-1" bind:this={titleEl}><span id="{uid}-title">{nameOf(device)}<span class="model-part">{` — ${modelLabel}`}</span></span></h2>
    <StatusBadge deviceId={device.id} />
    <!-- Écran étroit : la configuration est tout en bas de la page ; ce lien y mène directement. -->
    <a class="to-config" href="#col-output" title="Voir la configuration">
      <svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true" focusable="false">
        <path d="M5 4L1.5 8 5 12M11 4l3.5 4-3.5 4" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" />
      </svg>
      <span class="link-text">Voir la configuration</span>
    </a>
    <button type="button" class="remove" title="Supprimer {nameOf(device)}" onclick={remove}>
      <svg viewBox="0 0 16 16" width="14" height="14" aria-hidden="true" focusable="false">
        <path d="M2.5 4h11M6 4V2.5h4V4M4 4l.7 9.5h6.6L12 4" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linejoin="round" />
      </svg>
      <span class="remove-text">Supprimer {nameOf(device)}</span>
    </button>
  </div>
  <div class="actions model">
    <Field label="Modèle">
      {#snippet children(id)}
      <select {id} aria-describedby={describedBy(modelList, `${uid}-model`)} bind:this={modelSelect} value={device.model} onchange={(e) => changeModel(device, e.currentTarget.value)}>
        {#if !models.some((m) => m.key === device.model)}
          <option value={device.model}>{device.model} (inconnu)</option>
        {/if}
        {#each models as m (m.key)}
          <option value={m.key}>{m.label}</option>
        {/each}
      </select>
      {/snippet}
    </Field>
    <FieldAlerts list={modelList} id="{uid}-model" />
  </div>
  <CommonFields {device} {all}>
    {#if device.kind === 'switch'}<L3Ignored sw={device} {all} onremoved={() => modelSelect?.focus()} />{/if}
  </CommonFields>
  {#if device.kind === 'switch'}
    <SwitchFields sw={device} {project} {all} />
  {:else}
    <RouterFields r={device} {project} {all} />
  {/if}
  {#if prev || next}
    <nav class="pager" aria-label="Autres équipements">
      {#if prev}
        {@const id = prev.id}
        <button type="button" aria-label="Précédent : {nameOf(prev)}" onclick={() => go(id)}>← {nameOf(prev)}</button>
      {/if}
      {#if next}
        {@const id = next.id}
        <button type="button" class="next" aria-label="Suivant : {nameOf(next)}" onclick={() => go(id)}>{nameOf(next)} →</button>
      {/if}
    </nav>
  {/if}
</section>

<style>
  /* Conteneur nommé : l'en-tête et certaines lignes s'adaptent à la largeur du formulaire, pas de la fenêtre. */
  .device-form { container: device-form / inline-size; scroll-margin-top: 0.5rem; max-width: var(--pane-max, 52rem); }
  /*
   * En-tête collant en haut de la zone du formulaire : on sait toujours quel équipement on modifie.
   * top et marges négatifs : ils annulent la marge intérieure de la zone (.editor de Workspace), bord à bord.
   */
  .device-head {
    position: static; top: -0.75rem; z-index: 2; display: flex; flex-wrap: wrap; align-items: center; gap: 0.5rem 0.75rem;
    margin: -0.75rem calc(-1 * var(--gutter)) 0.75rem; padding: 0.75rem var(--gutter); background: var(--bg);
    border-bottom: 1px solid var(--border);
  }
  /*
   * Collant seulement si l'écran est assez haut : sur un écran bas (ou un zoom fort), il masquerait le champ
   * qui a le focus (WCAG 2.4.11). La marge de défilement suit sa hauteur réelle (--device-head-h, Workspace).
   */
  @media (min-height: 700px) {
    .device-head { position: sticky; }
  }
  /* Base de 8 rem : le titre se replie sur lui-même plutôt que de renvoyer les boutons à la ligne. */
  h2 { margin: 0; font-size: 1.15rem; flex: 1 1 8rem; min-width: 0; overflow-wrap: anywhere; }
  .remove { display: inline-flex; align-items: center; gap: 0.35rem; padding: 0.25rem 0.6rem; font-size: 0.85rem; }
  .remove:hover { color: var(--danger); border-color: var(--danger); }
  /* Lien vers la configuration : seulement quand elle est sous le formulaire (écran étroit). */
  .to-config { display: none; align-items: center; gap: 0.35rem; font-size: 0.85rem; color: var(--accent); }
  .model { margin: 0 0 0.75rem; }
  .model :global(.field) { min-width: 14rem; }
  .pager { display: flex; gap: 0.5rem; margin-top: 1rem; }
  .pager .next { margin-left: auto; }
  /*
   * Formulaire étroit (moins de 32 rem, par exemple à 1024 px de large) : Supprimer et le lien deviennent des
   * icônes de 32 px sur la ligne du titre, l'en-tête reste bas. Leur texte reste lu (masqué visuellement
   * seulement) : le nom accessible ne change pas.
   */
  @container device-form (width < 32rem) {
    .remove { justify-content: center; width: 2rem; height: 2rem; padding: 0; }
    .remove-text, .link-text {
      position: absolute; width: 1px; height: 1px; overflow: hidden; clip-path: inset(50%); white-space: nowrap;
    }
  }
  /* Écran étroit : c'est la page qui défile, sans marge intérieure à compenser. */
  @media (max-width: 56.25rem) {
    .device-form { max-width: none; }
    .device-head { top: 0; gap: 0.4rem 0.5rem; padding: 0.5rem 1rem; }
    h2 { font-size: 1.05rem; flex-basis: 3rem; }
    /* Le modèle reste lu avec le titre ; il est déjà affiché juste dessous (liste « Modèle »). */
    .model-part { position: absolute; width: 1px; height: 1px; overflow: hidden; clip-path: inset(50%); white-space: nowrap; }
    /* Formulaire en pleine largeur : Supprimer et le lien restent des icônes (sinon le texte déborde du carré). */
    .remove { justify-content: center; width: 2rem; height: 2rem; padding: 0; }
    .remove-text, .link-text {
      position: absolute; width: 1px; height: 1px; overflow: hidden; clip-path: inset(50%); white-space: nowrap;
    }
    /* La configuration est sous le formulaire : lien direct, en icône. */
    .to-config { display: inline-grid; place-items: center; width: 2rem; height: 2rem; border: 1px solid var(--border); border-radius: 6px; }
  }
</style>
