<script lang="ts">
  import { onMount } from 'svelte';
  import { projectFileName, serializeProject } from '../persistence/file';
  import AlertBanner from './AlertBanner.svelte';
  import AlertList from './AlertList.svelte';
  import { saveText } from './config-export';
  import { KOALA } from './logo';
  import MarkerButton from './MarkerButton.svelte';
  import OpenFile from './OpenFile.svelte';
  import SettingsButton from './SettingsButton.svelte';
  import { dismiss } from './dismiss';
  import { settings, settingsPage } from './settings.svelte';
  import { alertPanel, app, closeProject, confirmLeave, hasChanges, hasPasswords, markSaved, projectSnapshot } from './state.svelte';

  /** Disposition « menu Koala » : Accueil, Ouvrir et Paramètres sont sous le nom. */
  const inMenu = $derived(settings.nav === 'menu');
  let menu = $state(false);
  let menuButton = $state<HTMLButtonElement>();
  let top = $state<HTMLElement>();
  let opener = $state<ReturnType<typeof OpenFile>>();
  let saving = $state(false);
  let includePasswords = $state(false);
  let saveButton = $state<HTMLButtonElement>();
  let passwordBox = $state<HTMLInputElement>();
  let dialog = $state<HTMLDialogElement>();

  function closeMenu(back: boolean) {
    if (!menu) return;
    menu = false;
    if (back) menuButton?.focus();
  }
  function closeAlerts(back: boolean) {
    if (!alertPanel.open) return;
    alertPanel.open = false;
    if (back) document.getElementById('alert-toggle')?.focus();
  }

  // Retour des Paramètres : leur bouton est dans le menu refermé, le focus revient sur celui du menu.
  onMount(() => {
    if (!inMenu || !settingsPage.back) return;
    settingsPage.back = false;
    menuButton?.focus();
  });

  // Hauteur réelle de la barre : sur écran étroit, l'en-tête du formulaire se colle dessous (DeviceForm, Workspace).
  $effect(() => {
    if (!top || typeof ResizeObserver === 'undefined') return;
    const el = top;
    const observer = new ResizeObserver(() => document.documentElement.style.setProperty('--bar-h', `${el.offsetHeight}px`));
    observer.observe(el);
    return () => observer.disconnect();
  });

  /**
   * Fenêtre native en modale : au-dessus de tout (en-tête collant compris), page inerte, Échap et le geste
   * retour la ferment d'eux-mêmes (événement close, voir closeSave).
   */
  $effect(() => {
    if (!dialog) return;
    if (saving) {
      if (!dialog.open) dialog.showModal();
      passwordBox?.focus();
    } else if (dialog.open) {
      dialog.close();
    }
  });

  /**
   * Annuler, Télécharger, Échap ou clic à côté. La fenêtre est fermée d'abord : tant qu'elle est ouverte, la
   * page est inerte et le focus ne peut pas revenir sur « Enregistrer ».
   */
  function closeSave() {
    if (!saving) return;
    saving = false;
    includePasswords = false;
    if (dialog?.open) dialog.close();
    saveButton?.focus();
  }

  /** Accueil : sans question si le brouillon est bien gardé ; l'accueil confirme avant de l'écraser. */
  // Depuis le menu Koala, il se referme d'abord : le focus revient à son bouton, pas à un bouton disparu.
  async function homeClick() {
    closeMenu(true);
    if (await confirmLeave()) closeProject();
  }
  function openClick(e: MouseEvent) {
    const button = inMenu ? menuButton! : (e.currentTarget as HTMLElement);
    closeMenu(true);
    void opener?.open(button);
  }

  function download() {
    const project = projectSnapshot();
    if (!project) return;
    saveText(serializeProject(project, { includePasswords }), projectFileName(project), 'application/json');
    // Le navigateur ne dit pas si le fichier a bien été écrit : téléchargement lancé vaut enregistré.
    markSaved(project);
    closeSave();
  }
</script>

{#snippet home()}<MarkerButton onclick={homeClick} title="Revenir à l'accueil : le projet est gardé dans ce navigateur ; ses mots de passe, seulement tant que cet onglet reste ouvert">Accueil</MarkerButton>{/snippet}
{#snippet open()}<MarkerButton onclick={openClick} title="Ouvrir un fichier .json (tu peux aussi le glisser dans la fenêtre)">Ouvrir</MarkerButton>{/snippet}
{#snippet save()}
  <MarkerButton main={hasChanges()} title={hasChanges() ? 'Changements à enregistrer dans un fichier' : 'Aucun changement à enregistrer'}
    bind:element={saveButton} onclick={() => (saving = true)}>Enregistrer<span class="dot" class:on={hasChanges()} aria-hidden="true"></span></MarkerButton>
{/snippet}
{#snippet logo()}<svg viewBox="0 0 256 190" aria-hidden="true" focusable="false"><path fill="currentColor" fill-rule="evenodd" d={KOALA} /></svg>Koala{/snippet}
{#snippet alertZone()}<div class="alerts" {@attach dismiss(closeAlerts)}><AlertBanner /><AlertList /></div>{/snippet}

{#if app.project}
  <!-- Rangés par portée : sortir du projet, le projet et ses alertes, l'application. Sur téléphone, le nom passe en première ligne : le clavier suit (reading-flow), sauf sur Firefox et Safari, qui gardent l'ordre du code. -->
  <header class="top" bind:this={top}>
    <div class="bar" class:compact={inMenu}>
      {#if inMenu}
        <div class="koala" {@attach dismiss(closeMenu)}>
          <h1><button bind:this={menuButton} type="button" class="brand" aria-expanded={menu} aria-controls={menu ? 'koala-menu' : undefined} onclick={() => (menu = !menu)}>{@render logo()}<span class="arrow" aria-hidden="true"></span></button></h1>
          {#if menu}<div id="koala-menu">{@render home()}{@render open()}<SettingsButton marker /></div>{/if}
        </div>
      {:else}
        <h1 class="brand">{@render logo()}</h1>
        <div class="group">{@render home()}{@render open()}</div>
      {/if}
      <div class="doc">
        <label class="name"><span class="visually-hidden">Nom du projet</span>
          <input type="text" title="Nom du projet" bind:value={app.project.name} /></label>
        {#if !inMenu}{@render save()}{/if}
      </div>
      {@render alertZone()}
      {#if inMenu}{@render save()}{:else}<div class="last"><SettingsButton marker /></div>{/if}
      <OpenFile bind:this={opener} />
    </div>
  </header>

  <!-- closedby="any" : un clic à côté la ferme aussi (navigateurs qui le gèrent ; sinon Échap suffit). -->
  <dialog bind:this={dialog} class="save" closedby="any" aria-labelledby="save-title" aria-describedby="save-desc save-lost" onclose={() => { if (dialog && !dialog.open) closeSave(); }}>
    <form onsubmit={(e) => { e.preventDefault(); download(); }}>
      <h1 id="save-title">Enregistrer le projet</h1>
      <p id="save-desc" class="desc">Le projet est téléchargé dans un fichier .json, à rouvrir plus tard avec « Ouvrir » (ou en le glissant dans la fenêtre).</p>
      <label><input bind:this={passwordBox} type="checkbox" bind:checked={includePasswords} /> Inclure les mots de passe</label>
      {#if includePasswords}
        <p class="warn" role="alert">Le fichier contiendra les mots de passe en clair. Ne le partage pas.</p>
      {:else if hasPasswords(app.project)}
        <p id="save-lost" class="desc" role="status">Les mots de passe ne seront pas dans le fichier : il faudra les ressaisir.</p>
      {/if}
      <div class="row">
        <button type="submit" class="primary">Télécharger le projet (.json)</button>
        <button type="button" class="cancel" onclick={closeSave}>Annuler</button>
      </div>
    </form>
  </dialog>
{/if}

<style>
  .top { flex: none; position: relative; z-index: 8; }
  /* flex-wrap : texte agrandi (espacement WCAG 1.4.12), les groupes passent à la ligne. */
  .bar {
    display: flex; flex-wrap: wrap; gap: 0.5rem 1.25rem; align-items: center; padding: 0.5rem 1rem;
    background: var(--surface); border-bottom: 1px solid var(--border);
  }
  .brand { display: flex; align-items: center; gap: 0.5rem; font-weight: 700; font-size: 1.2rem; letter-spacing: -0.01em; color: var(--accent); }
  .brand svg { width: 2rem; height: 1.5rem; }
  .group, .doc { display: flex; align-items: center; gap: 0.25rem; }
  .doc { flex: 1 1 15rem; max-width: 27rem; min-width: 0; }
  .bar:not(.compact) .doc { padding-left: 1.25rem; border-left: 1px solid var(--border); }
  .name { flex: 1; min-width: 0; }
  .name input { width: 100%; font-weight: 600; text-overflow: ellipsis; }
  .last, .compact .alerts { margin-left: auto; }
  /* Place réservée : rien ne bouge quand le point apparaît. */
  .dot { display: inline-block; width: 0.5rem; height: 0.5rem; margin-left: 0.4rem; border-radius: 50%; background: var(--accent); opacity: 0; scale: 0.6; transition: opacity var(--motion-base) var(--ease-out), scale var(--motion-base) var(--ease-out); }
  .dot.on { opacity: 1; scale: 1; }
  @media (forced-colors: active) { .dot.on { background: ButtonText; } }

  /* Menu Koala (réglage « Disposition des boutons »). */
  .koala { position: relative; }
  .koala h1 { font-size: inherit; }
  .koala .brand { min-block-size: 44px; padding: 0 0.4rem; border-color: transparent; background: none; }
  .koala .brand:is(:hover, [aria-expanded='true']) { background: color-mix(in srgb, var(--marker) 45%, transparent); }
  .arrow { width: 0.9rem; height: 0.9rem; background: currentColor; mask: var(--icon-chevron) center / contain no-repeat; }
  [aria-expanded='true'] .arrow { rotate: 180deg; }
  #koala-menu {
    position: absolute; top: calc(100% + 0.25rem); left: 0; display: grid; justify-items: start; min-width: 11rem; padding: 0.35rem;
    background: var(--surface); border: 1px solid var(--field-border); border-radius: 8px;
    transition: opacity var(--motion-base) var(--ease-out), clip-path var(--motion-base) var(--ease-out);
    @starting-style { opacity: 0; clip-path: inset(0 0 100% 0); }
  }

  /* De plus en plus serré : une ligne à 1024 et à 768 px, deux sur téléphone. */
  @media (max-width: 74rem) {
    .bar { column-gap: 0.5rem; }
    .bar:not(.compact) .doc { flex-basis: 12rem; padding-left: 0.5rem; }
    .bar:not(.compact) .brand svg { display: none; }
    .bar :global(.marker) { padding-inline: 0.5rem; }
    .bar > :global(.marker), .bar > :is(.group, .doc, .last) :global(.marker) { font-size: 1rem; }
    .group, .doc { gap: 0.2rem; }
  }
  /* Écran étroit : la page défile d'un bloc, la barre reste. Pas sur un écran bas (ou un zoom fort) : elle masquerait le champ actif. */
  @media (max-width: 56.25rem) and (min-height: 700px) { .top { position: sticky; top: 0; } }
  @media (max-width: 37.5rem) {
    .bar { gap: 0 0.25rem; padding: 0.4rem 0.6rem; reading-flow: flex-visual; }
    .bar:not(.compact) .brand { position: absolute; width: 1px; height: 1px; overflow: hidden; clip-path: inset(50%); }
    .bar:not(.compact) .doc { order: -1; flex-basis: 100%; max-width: none; padding-left: 0; border-left: 0; }
    .compact .doc { flex-basis: 5rem; }
    .compact .brand svg { display: none; }
    .bar :global(.marker) { padding-inline: 0.4rem; }
  }
  dialog { position: fixed; z-index: 5; top: 20%; margin: 0 auto; padding: 1rem; border: 1px solid var(--border); border-radius: 8px; background: var(--surface); color: var(--text); }
  dialog::backdrop { background: rgb(0 0 0 / 0.3); }
  dialog { max-width: min(30rem, calc(100vw - 2rem)); }
  dialog h1 { font-size: 1.05rem; }
  .desc { margin: 0; font-size: 0.9rem; color: var(--muted); }
  form { display: grid; gap: 0.8rem; }
  .row { display: flex; flex-wrap: wrap; gap: 0.6rem; }
  .warn { margin: 0; padding: 0.5rem 0.7rem; background: var(--warn-bg); border-radius: 6px; }
</style>
