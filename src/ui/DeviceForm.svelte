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
  const title = $derived(`${nameOf(device)} — ${getModel(device.model)?.label ?? device.model}`);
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
  let modelSelect = $state<HTMLSelectElement>();

  onMount(() => {
    if (!formFocus.pending) return;
    formFocus.pending = false;
    root?.scrollIntoView?.({ block: 'start' });
    head?.focus({ preventScroll: true });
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
  <div class="device-head {device.kind}" tabindex="-1" bind:this={head}>
    <DeviceIcon kind={device.kind} />
    <h2 id="{uid}-title">{title}</h2>
    <StatusBadge deviceId={device.id} />
    <button type="button" class="remove" onclick={remove}>Supprimer {nameOf(device)}</button>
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
  .device-form { scroll-margin-top: 0.5rem; max-width: 52rem; }
  /*
   * En-tête collant en haut de la zone du formulaire : on sait toujours quel équipement on modifie.
   * top et marges négatifs : ils annulent la marge intérieure de la zone (.editor de Workspace), bord à bord.
   */
  .device-head {
    position: sticky; top: -0.75rem; z-index: 2; display: flex; flex-wrap: wrap; align-items: center; gap: 0.5rem 0.75rem;
    margin: -0.75rem -1.25rem 0.75rem; padding: 0.75rem 1.25rem; background: var(--bg);
    border-bottom: 1px solid var(--border);
  }
  h2 { margin: 0; font-size: 1.15rem; flex: 1; min-width: 8rem; overflow-wrap: anywhere; }
  .remove { padding: 0.25rem 0.6rem; font-size: 0.85rem; }
  .remove:hover { color: var(--danger); border-color: var(--danger); }
  .model { margin: 0 0 0.75rem; }
  .model :global(.field) { min-width: 14rem; }
  .pager { display: flex; gap: 0.5rem; margin-top: 1rem; }
  .pager .next { margin-left: auto; }
  /* Écran étroit : c'est la page qui défile, sans marge intérieure à compenser. */
  @media (max-width: 900px) { .device-head { top: 0; } }
</style>
