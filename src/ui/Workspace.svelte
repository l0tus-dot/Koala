<script lang="ts">
  import AlertBanner from './AlertBanner.svelte';
  import DeviceForm from './DeviceForm.svelte';
  import DeviceList from './DeviceList.svelte';
  import OutputPanel from './OutputPanel.svelte';
  import PlanPanel from './PlanPanel.svelte';
  import { app, selectedDevice, switchToFullProject } from './state.svelte';

  const single = $derived(app.project?.mode === 'single');
  const device = $derived(selectedDevice());
</script>

{#if app.project}<AlertBanner />{/if}

<main class="workspace" class:single>
  {#if app.project && !single}
    <section aria-labelledby="col-plan">
      <h2 id="col-plan">Plan d'adressage</h2>
      <PlanPanel project={app.project} />
    </section>
  {/if}
  <section aria-labelledby="col-devices">
    <h2 id="col-devices">Équipements</h2>
    {#if app.project}
      {#if single}
        <div class="single-note">
          <p>Mode équipement seul : les VLANs se saisissent dans le formulaire.</p>
          <button type="button" onclick={switchToFullProject}>Passer en projet complet</button>
        </div>
      {/if}
      <DeviceList project={app.project} />
      {#if device}
        {#key device.id}
          <DeviceForm {device} project={app.project} />
        {/key}
      {/if}
    {/if}
  </section>
  <section aria-labelledby="col-output">
    <h2 id="col-output">Configuration générée</h2>
    {#if app.project}<OutputPanel />{/if}
  </section>
</main>

<style>
  .workspace { display: grid; grid-template-columns: repeat(3, 1fr); gap: 1rem; padding: 1rem; align-items: start; }
  .workspace.single { grid-template-columns: repeat(2, 1fr); }
  section { background: var(--surface); border: 1px solid var(--border); border-radius: 8px; padding: 1rem; min-height: 12rem; min-width: 0; }
  h2 { font-size: 1rem; }
  .single-note { margin: 0.6rem 0; padding: 0.5rem 0.7rem; background: var(--warn-bg); border-radius: 6px; font-size: 0.9rem; }
  .single-note p { margin: 0 0 0.4rem; }
  @media (max-width: 900px) { .workspace, .workspace.single { grid-template-columns: 1fr; } }
</style>
