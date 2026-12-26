<script lang="ts">
  import ConfigsPanel from './ConfigsPanel.svelte';
  import Decor from './Decor.svelte';
  import DeviceForm from './DeviceForm.svelte';
  import DeviceList from './DeviceList.svelte';
  import OutputPanel from './OutputPanel.svelte';
  import VlanBubble from './forms/VlanBubble.svelte';
  import PaneSplitter from './PaneSplitter.svelte';
  import { paneWidths } from './panes.svelte';
  import { followHeight } from './root-height';
  import { settings } from './settings.svelte';
  import { dismiss } from './dismiss';
  import { slidePlate } from './motion/motion';
  import { openConfigs } from './motion/shared.svelte';
  import Ticker from './motion/Ticker.svelte';
  import PlanPanel from './PlanPanel.svelte';
  import SchemaView from './schema/SchemaView.svelte';
  import TestsView from './tests/TestsView.svelte';
  import { tick, untrack } from 'svelte';
  import { deviceName, plural } from './devices';
  import { app, formFocus, neighbourDevice, outputPosition, selectedDevice, showPlan, showSchema, showTests, stepDevice, switchToFullProject } from './state.svelte';

  let root = $state<HTMLElement>();
  let rail = $state<HTMLElement>();
  let content = $state<HTMLElement>();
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
  /** Vue « Configurations » : celles de tous les équipements, sur la même largeur. */
  const configsView = $derived(!single && app.view === 'configs');
  /** Vue « Schéma » : le réseau dessiné, sur toute la zone, sans marge ni défilement. */
  const schemaView = $derived(!single && app.view === 'schema');
  const testsView = $derived(!single && app.view === 'tests');
  const wide = $derived(planView || configsView || schemaView || testsView);

  const output = $derived(outputPosition());

  /** Réglage « Disposition des boutons » sur le dock : le menu passe en bas ; replié ou élargi n'a plus de sens. */
  const docked = $derived(settings.nav === 'dock');
  const collapsed = $derived(settings.menuCollapsed && !docked);
  /** Dock sur écran étroit : la liste des équipements s'ouvre au-dessus. */
  let sheet = $state(false);
  let sheetButton = $state<HTMLButtonElement>();
  function closeSheet(back: boolean) {
    if (!sheet) return;
    sheet = false;
    if (back) sheetButton?.focus();
  }
  // Hauteur du dock : la page étroite et les messages lui laissent la place.
  $effect(() => {
    if (docked && rail) return followHeight(rail, '--dock-h');
  });
  // Écran étroit : la vue ou l'équipement choisi vient à l'écran s'il commence trop bas (longue liste) ou s'il est déjà dépassé.
  let last: string | null | undefined;
  $effect(() => {
    const id = app.selectedDeviceId;
    void app.view;
    untrack(() => {
      const first = last === undefined;
      const deleted = !!last && !app.project?.devices.some((d) => d.id === last);
      last = id;
      // Suppression : l'équipement suivant n'a pas été choisi, on reste dans la liste.
      if (first || deleted) return;
      const work = root?.querySelector<HTMLElement>('.editor, .draw');
      const y = work?.getBoundingClientRect().top ?? 0;
      if (!work || (y >= 0 && y <= window.innerHeight / 2)) return;
      work.scrollIntoView();
      // Le bouton choisi vient de sortir de l'écran : le focus suit le travail (Alt + flèches le rend ensuite à la carte).
      if (!docked && rail?.contains(document.activeElement)) (work.querySelector<HTMLElement>('#device-title') ?? work).focus({ preventScroll: true });
    });
  });

  /** D'une vue à l'autre, la plaque claire glisse. Vers un équipement ou depuis lui, elle change sur place. */
  let plate: DOMRect | undefined;
  $effect.pre(() => {
    void app.view;
    plate = untrack(() => root)?.querySelector('.views .current')?.getBoundingClientRect();
  });
  $effect(() => {
    void app.view;
    const now = untrack(() => root)?.querySelector<HTMLElement>('.views .current');
    if (now && plate) slidePlate(now, plate);
  });

  const shownId = $derived(wide ? null : device?.id);
  // Autre équipement affiché : formulaire et configuration repartent du haut, et sa carte reste visible dans le menu.
  $effect(() => {
    if (!shownId || !root) return;
    for (const pane of root.querySelectorAll('.editor, .output')) pane.scrollTop = 0;
    const menu = root.querySelector('.side');
    const card = menu?.querySelector('.card.current')?.getBoundingClientRect();
    if (!menu || !card) return;
    const { top, bottom } = menu.getBoundingClientRect();
    menu.scrollTop += Math.min(0, card.top - top) + Math.max(0, card.bottom - bottom);
  });

  /**
   * Largeurs choisies à la main, bornées pour que la configuration garde au moins 18rem, même si la fenêtre
   * rétrécit ensuite. null : largeur automatique (feuille de style).
   */
  const sideWidth = $derived(paneWidths.side === null || collapsed || docked ? null : `clamp(13rem, ${paneWidths.side}px, min(24rem, 100% - 38rem))`);
  const formWidth = $derived(paneWidths.form === null || output !== 'right' ? null : `clamp(20rem, ${paneWidths.form}px, 100% - var(--side, var(--side-auto)) - 18rem)`);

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

<main bind:this={root} class="workspace" class:plan-view={wide} class:collapsed class:docked
  class:output-below={!wide && output === 'below'} class:output-hidden={!wide && output === 'hidden'} style:--side={sideWidth} style:--form={formWidth} style:--pane-max={formWidth && 'none'} style:--output-min={formWidth && '18rem'}
  style:--gutter={formWidth && '1.25rem'}>
  {#if app.project}
    <!-- Raccourci délégué : les touches viennent des cartes (interactives) de la barre latérale. -->
    <!-- svelte-ignore a11y_no_noninteractive_element_interactions -->
    <nav class="side pane" aria-label="Projet" onkeydown={onKeydown} bind:this={rail} {@attach dismiss(closeSheet)}>
      <!-- Un choix referme la liste du dock (écran étroit) ; le clic, souris ou clavier, vient des boutons. -->
      <!-- svelte-ignore a11y_click_events_have_key_events, a11y_no_static_element_interactions -->
      <div class="content" bind:this={content} onclick={(e) => {
        const chosen = (e.target as HTMLElement).closest('.views button, .card, .rail-add');
        if (chosen) closeSheet(!chosen.matches('.plan-link'));
      }}>
        {#if single}
          <div class="single-note">
            <p>Mode équipement seul : les VLANs se saisissent dans le formulaire.</p>
            <button type="button" class="small go" onclick={toFullProject}>Passer en projet complet</button>
          </div>
        {:else}
          <div class="views">
            <button bind:this={planLink} type="button" class="plan-link" class:current={planView} aria-current={planView ? 'true' : undefined}
              title={collapsed ? "Plan d'adressage" : undefined} onclick={showPlan}>
              <svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true" focusable="false">
                <path d="M4 5h16M4 10h16M4 15h16M4 20h10M9 5v15" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" />
              </svg>
              <span class="plan-names">
                <strong>Plan d'adressage</strong>
                <small><Ticker value={app.project.vlans.length} />{plural(app.project.vlans.length, 'VLAN').replace(/^\d+/, '')}</small>
              </span>
            </button>
            <button type="button" class="plan-link" class:current={schemaView} aria-current={schemaView ? 'true' : undefined}
              title={collapsed ? 'Schéma' : undefined} onclick={showSchema}>
              <svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true" focusable="false">
                <path d="M8.5 3h7v5h-7zM3 16h7v5H3zM14 16h7v5h-7zM12 8v4M6.5 16v-4h11v4" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" />
              </svg>
              <span class="plan-names">
                <strong>Schéma</strong>
              </span>
            </button>
            <button type="button" class="plan-link" class:current={configsView} aria-current={configsView ? 'true' : undefined}
              title={collapsed ? 'Configurations' : undefined} onclick={openConfigs}>
              <svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true" focusable="false">
                <path d="M8 3h8l4 4v10H8zM16 3v4h4M8 7H4v14h12v-4M11.5 10.5h5M11.5 13.5h5" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" />
              </svg>
              <span class="plan-names">
                <strong>Configurations</strong>
              </span>
            </button>
            <button type="button" class="plan-link" class:current={testsView} aria-current={testsView ? 'true' : undefined}
              title={collapsed ? 'Tests' : undefined} onclick={showTests}>
              <svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true" focusable="false">
                <path d="M3.5 6l1.7 1.7L8.5 4.5M3.5 12.5l1.7 1.7 3.3-3.2M3.5 19l1.7 1.7 3.3-3.2M12 6.5h9M12 13h9M12 19.5h9" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" />
              </svg>
              <span class="plan-names">
                <strong>Tests</strong>
              </span>
            </button>
          </div>
        {/if}
        {#if docked}
          <button bind:this={sheetButton} type="button" class="plan-link sheet" aria-expanded={sheet} aria-controls="dock-devices" onclick={() => (sheet = !sheet)}>
            <svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true" focusable="false">
              <path d="M3 5h18v6H3zM3 14h18v6H3zM7 8h.01M7 17h.01" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" />
            </svg>
            <span class="plan-names"><strong>Équipements</strong></span>
          </button>
        {/if}
        <div id="dock-devices" class="kit" class:open={sheet}>
          <h2 id="col-devices">Équipements</h2>
          <DeviceList project={app.project} current={wide ? null : app.selectedDeviceId} />
        </div>
      </div>
    </nav>
    <!-- Chaque barre mesure la zone juste avant elle : rien entre les deux. -->
    {#if !collapsed && !docked}<PaneSplitter pane="side" label="Largeur du menu" column={2} />{/if}
    {#if !docked}<Decor zone="rail" area="1 / 1 / -1 / 2" host={rail} after={content} />{/if}
    <!-- Avant la zone de travail, donc derrière elle ; elle ne défile pas avec. -->
    <Decor zone="page" area="1 / 2 / 2 / 3" />

    {#if planView}
      <!-- Le titre et le tableau du plan sont nommés dans PlanPanel : la zone elle-même ne l'est pas, pour ne pas l'annoncer deux fois. -->
      <div class="pane editor plan" tabindex="-1">
        <!-- Un autre projet ouvert : panneau neuf, l'assistant VLSM resté ouvert se ferme. -->
        {#key app.project}
          <PlanPanel project={app.project} />
        {/key}
      </div>
    {:else if schemaView}
      <div class="pane draw" tabindex="-1">{#key app.project}<SchemaView />{/key}</div>
    {:else if configsView}
      <div class="pane editor plan" tabindex="-1">
        <!-- Même raison : coches du plan de câblage et défilement sont ceux du projet. -->
        {#key app.project}<ConfigsPanel project={app.project} />{/key}
      </div>
    {:else if testsView}
      <div class="pane editor plan" tabindex="-1">{#key app.project}<TestsView project={app.project} />{/key}</div>
    {:else}
      <!-- svelte-ignore a11y_no_static_element_interactions -->
      <div class="pane editor" onkeydown={onKeydown}>
        {#if device}
          {#key device.id}
            <DeviceForm {device} project={app.project} />
            {#if settings.vlanBubble}<VlanBubble project={app.project} />{/if}
          {/key}
        {:else}
          <p class="empty">Ajoute un équipement avec « + Switch » ou « + Routeur »<span class="in-sheet">, sous « Équipements »</span>.</p>
        {/if}
      </div>
      {#if output === 'right'}<PaneSplitter pane="form" label="Largeur du formulaire" column={3} />{/if}
      {#if output !== 'hidden'}<section class="pane output" aria-labelledby="col-output">
        <!-- tabindex=-1 : cible du lien « Voir la configuration » de l'en-tête (écran étroit). -->
        <h2 id="col-output" tabindex="-1">{device ? `Configuration de ${deviceName(device)}` : 'Configuration'}</h2>
        {#if device}<a class="back" href="#device-title">Revenir au formulaire</a>{/if}
        <OutputPanel />
      </section>{/if}
    {/if}
  {/if}
</main>

<style>
  /*
   * Barre latérale | formulaire | configuration générée, chacun avec son propre défilement : la configuration
   * reste visible pendant la saisie. Vues plan et « Configurations » : la page prend la place du formulaire et de la configuration.
   */
  .workspace {
    /* Marge de chaque côté du formulaire, reprise par son en-tête bord à bord (DeviceForm). */
    --gutter: 1.25rem;
    /* Largeur automatique du menu au plus : sert à borner celle du formulaire. */
    --side-auto: 16rem;
    /* Largeur utile du formulaire au plus, et sa part quand la configuration (1fr, au moins 22rem) est à sa droite. */
    --form-max: 62rem; --form-share: 2fr;
    /* position : les séparateurs (absolus) se placent dans la colonne de la grille qu'ils bordent. */
    position: relative; flex: 1; min-height: 0; display: grid;
    grid-template-columns: var(--side, minmax(13rem, 16rem)) var(--form, minmax(22rem, var(--form-share))) minmax(var(--output-min, 22rem), 1fr);
  }
  .workspace.plan-view { grid-template-columns: var(--side, minmax(13rem, 16rem)) 1fr; }
  /* position: relative : les textes réservés aux lecteurs d'écran (.visually-hidden, absolus) restent dans leur zone au lieu d'allonger la page. */
  .pane { position: relative; min-width: 0; min-height: 0; overflow: auto; scrollbar-gutter: stable; padding: 1rem 1.25rem 2rem; }
  /* Conteneurs nommés : la liste des équipements et le plan s'adaptent à leur propre largeur (@container). */
  /*
   * Rail vert sapin : les variables du thème sont redéfinies pour ce fond (texte clair, bordures et survol
   * translucides, anneau de focus clair), les composants de la liste n'ont rien à savoir.
   */
  .side {
    container: side / inline-size; padding: 1rem 0.75rem;
    background: var(--rail); color: var(--rail-ink);
    --text: var(--rail-ink); --muted: var(--rail-muted); --accent: var(--rail-ink); --surface: transparent;
    --switch-tint: currentColor; --router-tint: currentColor; --field-border: color-mix(in srgb, var(--rail-ink) 55%, transparent);
    --mark-ok: var(--rail-muted); --mark-warn: #ffe0a3; --mark-error: #ffd3cd;
    --border: color-mix(in srgb, var(--rail-ink) var(--rail-edge, 32%), transparent); --bg: color-mix(in srgb, var(--rail-ink) 10%, transparent);
  }
  .output { background: var(--surface); border-left: 1px solid var(--border); }
  /* Le défilement d'un formulaire long laisse l'en-tête collant de l'équipement en haut de la zone. */
  /* scroll-padding : un champ qui reçoit le focus ne passe pas sous l'en-tête collant du formulaire. */
  .editor { padding: 0.75rem var(--gutter) 2rem; }
  /* Seulement quand l'en-tête est collant (écran assez haut, voir DeviceForm) ; --device-head-h : sa hauteur mesurée. */
  @media (min-height: 700px) {
    .editor { scroll-padding-top: calc(var(--device-head-h, 4rem) + 0.5rem); }
  }
  .draw { display: flex; flex-direction: column; padding: 0; overflow: hidden; scrollbar-gutter: auto; }
  .editor.plan { container: plan / inline-size; padding: 1.25rem 2rem 2rem; }
  h2 { font-size: 0.8rem; font-weight: 600; color: var(--muted); text-transform: uppercase; letter-spacing: 0.04em; }
  .side h2 { margin: 1.25rem 0.25rem 0.5rem; }
  .output h2 { margin: 0 0 0.75rem; font-size: 1.15rem; color: inherit; text-transform: none; letter-spacing: normal; overflow-wrap: anywhere; }
  .in-sheet { display: none; }
  /* Retour au formulaire : seulement quand la configuration est sous lui (écran étroit). */
  .back { display: none; margin: -0.4rem 0 0.75rem; font-size: 0.85rem; color: var(--accent); }
  .plan-link {
    position: relative; isolation: isolate; width: 100%; min-height: 44px; display: flex; align-items: center; gap: 0.6rem; text-align: left; padding: 0.4rem 0.6rem;
    /* Sans cadre au repos, comme les cartes des équipements : la plaque claire dit seule où l'on est. */
    border-color: transparent; border-radius: 6px; background: none;
  }
  .views { display: flex; flex-direction: column; gap: 0.25rem; }
  .plan-link:hover { border-color: var(--border); background: var(--bg); }
  /* Affiché : bordure doublée (2 px), pas seulement une couleur (WCAG 1.4.1). */
  .plan-link.current { border-color: transparent; background: none; color: var(--rail-on-ink); --muted: var(--rail-on-muted); }
  /* La plaque est à part du texte : elle glisse d'une vue à l'autre (slidePlate) sans le déformer. */
  .plan-link.current::before {
    content: ''; position: absolute; z-index: -1; inset: -1px; border: 1px solid var(--rail-on-ink); border-radius: inherit; transform-origin: 0 0;
    box-shadow: inset 0 0 0 1px var(--rail-on-ink); background: var(--rail-on);
  }
  .plan-link.current svg { color: var(--rail-on-ink); }
  /* Couleurs forcées (contraste élevé de Windows) : fonds et ombres disparaissent, un contour les remplace. */
  @media (forced-colors: active) {
    .plan-link.current:not(:focus-visible) { outline: 2px solid Highlight; outline-offset: -2px; }
  }
  .plan-link svg { flex: none; color: var(--accent); }
  .plan-names { display: flex; flex-direction: column; line-height: 1.2; }
  .plan-names small { color: var(--muted); font-size: 0.78rem; }
  /* Note sur fond clair dans le rail : focus et survol reprennent la couleur de la note (l'accent du rail est clair). */
  .single-note { padding: 0 0.25rem; color: var(--muted); font-size: 0.85rem; }
  .single-note p { margin: 0 0 0.5rem; }
  .empty { color: var(--muted); margin: 1rem 0; }
  /*
   * Grand écran : la colonne du formulaire s'arrête à sa largeur maximale (--form-max) plus ses deux marges,
   * sinon le vide s'accumule entre lui et la configuration, qui prend le reste (contenu limité à 60rem, comme le plan).
   */
  @media (min-width: 111rem) {
    .workspace:not(.plan-view) {
      /* Marge progressive : la configuration ne rétrécit pas quand la fenêtre s'agrandit. */
      --gutter: clamp(1.25rem, 1.25rem + (100vw - 111rem) / 2, 2.5rem);
      grid-template-columns: var(--side, 16rem) var(--form, calc(var(--form-max) + 2 * var(--gutter))) 1fr;
    }
    .output > :global(*) { max-width: var(--pane-max, 60rem); }
  }
  /* « Ajustement à la place disponible » désactivé : tailles fixes, formulaire à 52rem. */
  :global(:root[data-fit='fixed']) .workspace { --form-max: 52rem; --form-share: 1.35fr; }
  /*
   * Configuration dessous ou masquée : le formulaire prend la place libérée, jusqu'à 76rem (au-delà, les lignes de
   * champs deviennent trop longues à suivre). « Ajustement à la place disponible » désactivé : il garde sa largeur (52rem).
   */
  :global(:root:not([data-fit='fixed'])) .workspace:is(.output-below, .output-hidden) .editor { --pane-max: 76rem; }
  /* Écran moyen (1024 px) : barre latérale plus étroite, pour laisser la place au formulaire. */
  @media (max-width: 71.875rem) {
    .workspace { --side-auto: 13.5rem; grid-template-columns: var(--side, 13.5rem) var(--form, minmax(20rem, 1.35fr)) minmax(18rem, 1fr); }
    .workspace.plan-view { grid-template-columns: var(--side, 13.5rem) 1fr; }
  }
  /* Configuration sous le formulaire ou masquée (paramètres) : deux colonnes. Écran étroit : tout est déjà empilé. */
  @media (min-width: 56.26rem) {
    .workspace:is(.output-below, .output-hidden):not(.plan-view) { grid-template-columns: var(--side, minmax(13rem, 16rem)) 1fr; }
    .workspace.output-below { grid-template-rows: minmax(0, 3fr) minmax(0, 2fr); }
    .output-below .side { grid-row: 1 / -1; }
    .output-below .output { border-left: none; border-top: 1px solid var(--border); }
    /* Menu replié : icônes, et le nom court dessous pour distinguer deux switchs. */
    .workspace.collapsed { --side: 6.25rem; }
    .collapsed .side { padding-inline: 0.4rem; }
    .collapsed .plan-link { justify-content: center; padding: 0.55rem 0.3rem; }
    .collapsed :is(.plan-names, h2:not(.output h2), .single-note p) {
      position: absolute; width: 1px; height: 1px; overflow: hidden; clip-path: inset(50%); white-space: nowrap;
    }
    .collapsed .single-note { padding: 0.3rem; }
    .collapsed .single-note button { width: 100%; }
  }
  /*
   * Dock (réglage « Disposition des boutons ») : la même navigation, en bas. La colonne du menu reste dans la grille, à zéro,
   * pour que séparateur et décor gardent leurs cases. Une rangée à elle : le dock ne cache jamais le travail.
   */
  .docked .side { container-type: normal; }
  .docked .kit h2 { position: absolute; width: 1px; height: 1px; overflow: hidden; clip-path: inset(50%); }
  @media (min-width: 56.26rem) {
    /* --dock-gap : place prise en bas de la fenêtre, laissée libre par les messages et l'avis de mise à jour. */
    :global(html:has(.workspace.docked)) { --dock-gap: calc(var(--dock-h, 4rem) + 0.5rem); }
    .workspace.docked { --side: 0px; grid-template-rows: minmax(0, 1fr) auto; }
    .workspace.docked.output-below { grid-template-rows: minmax(0, 3fr) minmax(0, 2fr) auto; }
    .docked :is(.editor, .draw) { grid-area: 1 / 2; }
    .docked .output { grid-area: 1 / 3; }
    .docked.output-below .output { grid-area: 2 / 2; }
    .docked :global(.splitter) { grid-row: 1; }
    .workspace.docked .side {
      grid-area: -2 / 1 / -1 / -1; justify-self: center; max-width: calc(100% - 2rem); max-height: 35dvh; margin: 0.5rem 1rem;
      padding: 0.4rem; scrollbar-gutter: auto; border-radius: 12px;
    }
    .docked :is(.content, .views, .kit) { display: flex; flex-direction: row; align-items: center; gap: 0.25rem; }
    .docked .content { gap: 0.5rem; }
    .docked .kit { min-width: 0; gap: 0.5rem; padding-left: 0.5rem; border-left: 1px solid var(--border); }
    .docked .plan-link { width: auto; white-space: nowrap; }
    .docked :is(.sheet, .plan-names small) { display: none; }
    .docked .single-note { display: flex; align-items: center; gap: 0.6rem; }
    .docked .single-note p { margin: 0; max-width: 24ch; line-height: 1.25; }
    .docked .single-note button { flex: none; }
    .docked :global(.devices) { flex-flow: row wrap; }
    .docked :global(.card) { min-height: 44px; }
    .docked :global(.kit .model) { position: absolute; width: 1px; height: 1px; overflow: hidden; clip-path: inset(50%); white-space: nowrap; }
    .docked :global(.kit .actions) { flex: none; margin: 0; }
  }
  /* Écran étroit : les zones s'empilent et la page défile d'un bloc. */
  @media (max-width: 56.25rem) {
    /* Menu ramassé : les quatre vues sur une ligne, les équipements côte à côte. Le travail commence plus haut. */
    .side { padding: 0.5rem; }
    .views { display: grid; grid-template-columns: repeat(4, auto); }
    .plan-link { justify-content: center; }
    .side h2 { position: absolute; width: 1px; height: 1px; overflow: hidden; clip-path: inset(50%); }
    .side :global(.devices) { display: grid; grid-template-columns: repeat(auto-fill, minmax(9.5rem, 1fr)); margin-top: 0.4rem; }
    .side :global(.actions) { margin-top: 0.4rem; }
    .side :global(.actions button) { flex: none; }
    .docked .content { display: grid; grid-template-columns: 1fr auto; gap: 0.25rem; align-items: center; }
    .docked .plan-names small { display: none; }
    .docked .sheet[aria-expanded='true'] { background: var(--bg); border-color: var(--border); }
    .docked .kit { grid-column: 1 / -1; }
    .docked .kit:not(.open) { display: none; }
    .docked .in-sheet { display: inline; }
    .back { display: inline-block; }
    .workspace, .workspace.plan-view { grid-template-columns: 1fr; }
    .pane { overflow: visible; }
    .side { border-bottom: none; }
    .output { border-left: none; border-top: 1px solid var(--border); }
    .editor.plan { padding: 1rem; }
    .draw { overflow: visible; }
  }
  /* Écran étroit et assez haut (en-tête collant) : la page défile, même marge que .editor. */
  @media (max-width: 56.25rem) and (min-height: 700px) {
    :global(html) { scroll-padding-top: calc(var(--bar-h, 0px) + var(--device-head-h, 4rem) + 0.5rem); }
    /* Cette marge est pour les champs : le début du travail, lui, se place juste sous la barre. */
    .editor, .draw, .editor :global(.device-form) { scroll-margin-top: calc(-1 * (var(--device-head-h, 4rem) + 0.5rem)); }
    /* Dock : fixé en bas, sa liste d'équipements s'ouvre par-dessus. */
    :global(html:has(.workspace.docked)) { --dock-gap: calc(var(--dock-h, 4rem) + 0.5rem); scroll-padding-bottom: var(--dock-gap); }
    .workspace.docked { padding-bottom: var(--dock-gap); }
    .docked .side { position: fixed; z-index: 7; inset: auto 0 0; padding: 0.25rem; }
    .docked .kit { position: absolute; inset: auto 0 100%; max-height: 50dvh; overflow: auto; padding: 0.5rem; background: var(--rail); border-top: 1px solid var(--border); }
  }
  /* Téléphone : les mots seuls, deux par ligne ; dans le dock, l'icône au-dessus. */
  @media (max-width: 37.5rem) {
    .workspace:not(.docked) .views { grid-template-columns: repeat(2, 1fr); }
    .plan-link { padding: 0.3rem 0.2rem; font-size: 0.85rem; text-align: center; }
    .plan-link .plan-names small { display: none; }
    .workspace:not(.docked) .plan-link svg { display: none; }
    .docked .plan-link { flex-direction: column; gap: 0.1rem; font-size: 0.75rem; }
  }
</style>
