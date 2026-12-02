<script lang="ts">
  import Field from './forms/Field.svelte';
  import { onMount, setContext, tick, untrack } from 'svelte';
  import { getModel, MODELS } from '../catalog/models';
  import type { Device, Project } from '../model/types';
  import DeviceIcon from './DeviceIcon.svelte';
  import { changeModel, defaultOpenSections, deviceName as nameOf, type SectionContext } from './devices';
  import CommonFields from './forms/CommonFields.svelte';
  import FieldAlerts from './forms/FieldAlerts.svelte';
  import { describedBy } from './forms/helpers';
  import L3Ignored from './forms/L3Ignored.svelte';
  import RouterFields from './forms/RouterFields.svelte';
  import SwitchFields from './forms/SwitchFields.svelte';
  import StatusBadge from './StatusBadge.svelte';
  import { alerts, app, fieldAlerts, formFocus, neighbourDevice, removeDevice, selectDevice } from './state.svelte';

  /** Formulaire d'un équipement ; recréé à chaque changement d'équipement (bloc {#key} de Workspace). */
  let { device, project }: { device: Device; project: Project } = $props();

  const all = $derived(alerts());
  const models = $derived(MODELS.filter((m) => m.kind === device.kind));
  const title = $derived(`${nameOf(device)} — ${getModel(device.model)?.label ?? device.model}`);
  const uid = $props.id();
  const modelList = $derived(fieldAlerts(all, device.id, 'model'));

  // Sections ouvertes par défaut, décidées à l'affichage : elles ne se referment pas pendant la saisie.
  setContext<SectionContext>('device-sections', {
    device: () => device,
    project: () => project,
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
    if (!window.confirm(`Supprimer ${name} ?`)) return;
    removeDevice(device.id);
    await tick();
    document.querySelector<HTMLElement>('.card[aria-current="true"], .add-switch')?.focus();
  }
</script>

<div class="device-form" bind:this={root}>
  <header class="device-head {device.kind}" tabindex="-1" role="group" aria-labelledby="{uid}-title" bind:this={head}>
    <DeviceIcon kind={device.kind} />
    <h3 id="{uid}-title">{title}</h3>
    <StatusBadge deviceId={device.id} />
    <button type="button" class="remove" onclick={remove}>Supprimer {nameOf(device)}</button>
  </header>
  <div class="actions">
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
</div>

<style>
  .device-form { margin-top: 0.8rem; scroll-margin-top: 0.5rem; }
  .device-head {
    position: sticky; top: 0; z-index: 2; display: flex; flex-wrap: wrap; align-items: center; gap: 0.5rem;
    margin: 0 -0.2rem 0.4rem; padding: 0.5rem 0.6rem; background: var(--surface);
    border: 1px solid var(--border); border-left: 4px solid; border-radius: 8px;
  }
  .device-head.switch { border-left-color: var(--switch-tint); }
  .device-head.router { border-left-color: var(--router-tint); }
  h3 { margin: 0; font-size: 1rem; flex: 1; min-width: 8rem; overflow-wrap: anywhere; }
  .remove { padding: 0.25rem 0.6rem; font-size: 0.85rem; }
  .pager { display: flex; gap: 0.5rem; margin-top: 0.8rem; }
  .pager .next { margin-left: auto; }
</style>
