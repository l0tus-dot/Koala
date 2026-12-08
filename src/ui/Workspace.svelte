<script lang="ts">
  import DeviceForm from './DeviceForm.svelte';
  import DeviceList from './DeviceList.svelte';
  import OutputPanel from './OutputPanel.svelte';
  import PlanPanel from './PlanPanel.svelte';
  import { tick } from 'svelte';
  import { plural } from './devices';
  import { app, formFocus, neighbourDevice, selectedDevice, showPlan, stepDevice, switchToFullProject } from './state.svelte';

  let planLink = $state<HTMLButtonElement>();

  /** Passe en projet complet : le focus va sur le bouton « Plan d'adressage » qui apparaît. */
  async function toFullProject() {
    switchToFullProject();
    await tick();
    planLink?.focus();
  }

  const single = $derived(app.project?.mode === 'single');
  const device = $derived(selectedDevice());
  /** Vue plan : le plan occupe toute la largeur à droite de la barre latérale. */
  const planView = $derived(!single && app.view === 'plan');

  /**
   * Alt + ↑/↓ dans la barre latérale ou le formulaire : équipement précédent / suivant. Depuis la liste, le
   * focus suit la carte ; depuis le formulaire, il va sur l'en-tête du nouveau formulaire. Une liste
   * déroulante garde son Alt + ↓ natif (ouverture de la liste).
   */
  async function onKeydown(e: KeyboardEvent) {
    if (!e.altKey || (e.key !== 'ArrowUp' && e.key !== 'ArrowDown')) return;
    const target = e.target as HTMLElement;
    if (target.tagName === 'SELECT') return;
    const delta = e.key === 'ArrowUp' ? -1 : 1;
    // Depuis une carte, on part de cette carte (en vue plan, elle n'est pas forcément l'équipement sélectionné).
    const card = target.closest<HTMLElement>('.card');
    const from = card?.dataset.deviceId ?? app.selectedDeviceId;
    if (!neighbourDevice(delta, from)) return;
    e.preventDefault();
    const fromList = !!target.closest('.devices');
    if (!fromList) formFocus.pending = true;
    const id = stepDevice(delta, from);
    if (!fromList) return;
    await tick();
    document.querySelector<HTMLElement>(`.card[data-device-id="${id}"]`)?.focus();
  }
</script>

<main class="workspace" class:plan-view={planView}>
  {#if app.project}
    <!-- Raccourci délégué : les touches viennent des cartes (interactives) de la barre latérale. -->
    <!-- svelte-ignore a11y_no_noninteractive_element_interactions -->
    <nav class="side pane" aria-label="Projet" onkeydown={onKeydown}>
      {#if single}
        <div class="single-note">
          <p>Mode équipement seul : les VLANs se saisissent dans le formulaire.</p>
          <button type="button" onclick={toFullProject}>Passer en projet complet</button>
        </div>
      {:else}
        <button bind:this={planLink} type="button" class="plan-link" class:current={planView} aria-current={planView ? 'true' : undefined}
          onclick={showPlan}>
          <svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true" focusable="false">
            <path d="M4 5h16M4 10h16M4 15h16M4 20h10M9 5v15" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" />
          </svg>
          <span class="plan-names">
            <strong>Plan d'adressage</strong>
            <small>{plural(app.project.vlans.length, 'VLAN')}</small>
          </span>
        </button>
      {/if}
      <h2 id="col-devices">Équipements</h2>
      <DeviceList project={app.project} current={planView ? null : app.selectedDeviceId} />
    </nav>

    {#if planView}
      <!-- Le titre et le tableau du plan sont nommés dans PlanPanel : la zone elle-même ne l'est pas, pour ne pas l'annoncer deux fois. -->
      <div class="pane editor plan">
        <!-- Un autre projet ouvert : panneau neuf, l'assistant VLSM resté ouvert se ferme. -->
        {#key app.project}
          <PlanPanel project={app.project} />
        {/key}
      </div>
    {:else}
      <!-- svelte-ignore a11y_no_static_element_interactions -->
      <div class="pane editor" onkeydown={onKeydown}>
        {#if device}
          {#key device.id}
            <DeviceForm {device} project={app.project} />
          {/key}
        {:else}
          <p class="empty">Ajoute un équipement avec « + Switch » ou « + Routeur ».</p>
        {/if}
      </div>
      <section class="pane output" aria-labelledby="col-output">
        <!-- tabindex=-1 : cible du lien « Voir la configuration » de l'en-tête (écran étroit). -->
        <h2 id="col-output" tabindex="-1">Configuration générée</h2>
        {#if device}<a class="back" href="#device-title">Revenir au formulaire</a>{/if}
        <OutputPanel />
      </section>
    {/if}
  {/if}
</main>

<style>
  /*
   * Barre latérale | formulaire | configuration générée, chacun avec son propre défilement : la configuration
   * reste visible pendant la saisie. Vue plan : le plan prend la place du formulaire et de la configuration.
   */
  .workspace {
    flex: 1; min-height: 0; display: grid;
    grid-template-columns: minmax(13rem, 16rem) minmax(22rem, 1.35fr) minmax(18rem, 1fr);
  }
  .workspace.plan-view { grid-template-columns: minmax(13rem, 16rem) 1fr; }
  .pane { min-width: 0; min-height: 0; overflow: auto; padding: 1rem 1.25rem 2rem; }
  /* Conteneurs nommés : la liste des équipements et le plan s'adaptent à leur propre largeur (@container). */
  .side { container: side / inline-size; background: var(--surface); border-right: 1px solid var(--border); padding: 1rem 0.75rem; }
  .output { background: var(--surface); border-left: 1px solid var(--border); }
  /* Le défilement d'un formulaire long laisse l'en-tête collant de l'équipement en haut de la zone. */
  /* scroll-padding : un champ qui reçoit le focus ne passe pas sous l'en-tête collant du formulaire. */
  .editor { padding-top: 0.75rem; }
  /* Seulement quand l'en-tête est collant (écran assez haut, voir DeviceForm) ; --device-head-h : sa hauteur mesurée. */
  @media (min-height: 700px) {
    .editor { scroll-padding-top: calc(var(--device-head-h, 4rem) + 0.5rem); }
  }
  .editor.plan { container: plan / inline-size; padding: 1.25rem 2rem 2rem; }
  h2 { font-size: 0.8rem; font-weight: 600; color: var(--muted); text-transform: uppercase; letter-spacing: 0.04em; }
  .side h2 { margin: 1.25rem 0.25rem 0.5rem; }
  .output h2 { margin: 0 0 0.75rem; }
  /* Retour au formulaire : seulement quand la configuration est sous lui (écran étroit). */
  .back { display: none; margin: -0.4rem 0 0.75rem; font-size: 0.85rem; color: var(--accent); }
  .plan-link {
    width: 100%; display: flex; align-items: center; gap: 0.6rem; text-align: left; padding: 0.5rem 0.6rem;
    /* Léger fond au repos : on le reconnaît comme un bouton. */
    border-color: var(--border); background: var(--bg);
  }
  .plan-link:hover { border-color: var(--accent); }
  /* Affiché : bordure doublée (2 px), pas seulement une couleur (WCAG 1.4.1). */
  .plan-link.current {
    border-color: var(--accent); box-shadow: inset 0 0 0 1px var(--accent);
    background: color-mix(in srgb, var(--accent) 10%, var(--surface));
  }
  /* Couleurs forcées (contraste élevé de Windows) : fonds et ombres disparaissent, un contour les remplace. */
  @media (forced-colors: active) {
    .plan-link.current:not(:focus-visible) { outline: 2px solid Highlight; outline-offset: -2px; }
  }
  .plan-link svg { flex: none; color: var(--accent); }
  .plan-names { display: flex; flex-direction: column; line-height: 1.2; }
  .plan-names small { color: var(--muted); font-size: 0.78rem; }
  .single-note { padding: 0.6rem 0.7rem; background: var(--warn-bg); border-radius: 6px; font-size: 0.85rem; }
  .single-note p { margin: 0 0 0.5rem; }
  .empty { color: var(--muted); margin: 1rem 0; }
  /* Écran moyen (1024 px) : barre latérale plus étroite, pour laisser la place au formulaire. */
  @media (max-width: 1150px) {
    .workspace { grid-template-columns: 13.5rem minmax(20rem, 1.35fr) minmax(15rem, 1fr); }
    .workspace.plan-view { grid-template-columns: 13.5rem 1fr; }
  }
  /* Écran étroit : les zones s'empilent et la page défile d'un bloc. */
  @media (max-width: 900px) {
    .back { display: inline-block; }
    .workspace, .workspace.plan-view { grid-template-columns: 1fr; }
    .pane { overflow: visible; }
    .side { border-right: none; border-bottom: 1px solid var(--border); }
    .output { border-left: none; border-top: 1px solid var(--border); }
    .editor.plan { padding: 1rem; }
  }
  /* Écran étroit et assez haut (en-tête collant) : la page défile, même marge que .editor. */
  @media (max-width: 900px) and (min-height: 700px) {
    :global(html) { scroll-padding-top: calc(var(--device-head-h, 4rem) + 0.5rem); }
  }
</style>
