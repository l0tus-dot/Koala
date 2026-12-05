<script lang="ts">
  import AlertBanner from './AlertBanner.svelte';
  import DeviceForm from './DeviceForm.svelte';
  import DeviceList from './DeviceList.svelte';
  import OutputPanel from './OutputPanel.svelte';
  import PlanPanel from './PlanPanel.svelte';
  import { tick } from 'svelte';
  import { app, formFocus, neighbourDevice, selectedDevice, stepDevice, switchToFullProject } from './state.svelte';

  const single = $derived(app.project?.mode === 'single');
  const device = $derived(selectedDevice());

  /**
   * Alt + ↑/↓ dans la colonne Équipements : équipement précédent / suivant. Depuis la liste, le focus suit la
   * carte ; depuis le formulaire, il va sur l'en-tête du nouveau formulaire. Une liste déroulante garde son
   * Alt + ↓ natif (ouverture de la liste).
   */
  async function onKeydown(e: KeyboardEvent) {
    if (!e.altKey || (e.key !== 'ArrowUp' && e.key !== 'ArrowDown')) return;
    const target = e.target as HTMLElement;
    if (target.tagName === 'SELECT') return;
    const delta = e.key === 'ArrowUp' ? -1 : 1;
    if (!neighbourDevice(delta)) return;
    e.preventDefault();
    const fromList = !!target.closest('.devices');
    if (!fromList) formFocus.pending = true;
    const id = stepDevice(delta);
    if (!fromList) return;
    await tick();
    document.querySelector<HTMLElement>(`.card[data-device-id="${id}"]`)?.focus();
  }
</script>

{#if app.project}<AlertBanner />{/if}

<main class="workspace" class:single>
  {#if app.project && !single}
    <section aria-labelledby="col-plan">
      <h2 id="col-plan" tabindex="-1">Plan d'adressage</h2>
      <!-- Un autre projet ouvert : panneau neuf, l'assistant VLSM resté ouvert se ferme. -->
      {#key app.project}
        <PlanPanel project={app.project} />
      {/key}
    </section>
  {/if}
  <!-- Raccourci délégué : les touches viennent des cartes et des champs (interactifs) de la colonne. -->
  <!-- svelte-ignore a11y_no_noninteractive_element_interactions -->
  <section aria-labelledby="col-devices" onkeydown={onKeydown}>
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
  /* Plan | Équipements (plus large : formulaires à deux colonnes) | Configuration générée ; ≈ 430 px pour Équipements à 1024 px. */
  .workspace {
    display: grid; grid-template-columns: minmax(200px, 0.8fr) minmax(340px, 1.5fr) minmax(260px, 1fr);
    gap: 1rem; padding: 1rem; align-items: start;
  }
  .workspace.single { grid-template-columns: minmax(340px, 1.5fr) minmax(260px, 1fr); }
  section { background: var(--surface); border: 1px solid var(--border); border-radius: 8px; padding: 1rem; min-height: 12rem; min-width: 0; }
  h2 { font-size: 1rem; }
  .single-note { margin: 0.6rem 0; padding: 0.5rem 0.7rem; background: var(--warn-bg); border-radius: 6px; font-size: 0.9rem; }
  .single-note p { margin: 0 0 0.4rem; }
  @media (max-width: 900px) { .workspace, .workspace.single { grid-template-columns: 1fr; } }
</style>
