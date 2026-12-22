<script lang="ts">
  import { onMount, tick } from 'svelte';
  import { projectFileName, serializeProject } from '../persistence/file';
  import AlertBanner from './AlertBanner.svelte';
  import AlertList from './AlertList.svelte';
  import { saveJson } from './config-export';
  import { redo, redoLabel, undo, undoLabel } from './history.svelte';
  import { KOALA } from './logo';
  import MarkerButton from './MarkerButton.svelte';
  import { closeToast, toast } from './motion/toasts.svelte';
  import OpenFile from './OpenFile.svelte';
  import SettingsButton from './SettingsButton.svelte';
  import { cancelDraft, schema } from './schema/schema.svelte';
  import { dismiss } from './dismiss';
  import { settings, settingsPage } from './settings.svelte';
  import { alertPanel, app, closeProject, confirmLeave, focusInList, hasChanges, hasPasswords, markSaved, opened, projectSnapshot } from './state.svelte';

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

  /** Message « Rien à… » affiché : un seul à la fois. */
  let idle: number | null = null;
  /** Annule ou rétablit la dernière modification, où qu'elle soit, et la nomme : elle peut toucher un équipement non affiché. */
  function step(back: boolean) {
    // Un brouillon de câble n'est pas une étape : il est oublié, rien d'enregistré ne change.
    if (schema.draft) {
      cancelDraft();
      if (back) return;
    }
    const had = back ? undoLabel() : redoLabel();
    const label = back ? undo() : redo();
    if (idle !== null) closeToast(idle);
    idle = null;
    if (label) toast(`${back ? 'Annulé' : 'Rétabli'} : ${label}`);
    // Refusé par le navigateur : déjà dit par l'historique.
    else if (!had) idle = toast(back ? 'Rien à annuler' : 'Rien à rétablir');
  }
  /** Ctrl+Z, Ctrl+Maj+Z, Ctrl+Y ; dans un champ de texte, ils restent au navigateur. */
  async function onkeydown(e: KeyboardEvent) {
    const key = e.key.toLowerCase();
    if (!app.project || !(e.ctrlKey || e.metaKey) || e.altKey || (key !== 'z' && key !== 'y')) return;
    if ((e.target as Element).closest?.('input:not([type="checkbox"], [type="radio"]), textarea, dialog')) return;
    e.preventDefault();
    const known = new Set(app.project.devices.map((d) => d.id));
    const inList = !!document.activeElement?.closest('.card');
    step(key === 'z' && !e.shiftKey);
    // Depuis la liste : le focus suit l'équipement qui revient.
    const back = inList && app.project.devices.find((d) => !known.has(d.id));
    if (!back) return;
    await tick();
    focusInList(`.card[data-device-id="${back.id}"]`);
  }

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
    writeFailed = false;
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

  /** Mots de passe déjà dans le fichier : gardés d'office, pour ne pas les effacer sans le vouloir. */
  function openSave() {
    includePasswords = !!opened.file?.passwords && hasPasswords(app.project);
    writeFailed = false;
    saving = true;
  }
  let writing = false;
  let writeFailed = $state(false);
  /** other : choisir un autre fichier que celui du dernier enregistrement. */
  async function download(other = false) {
    const project = projectSnapshot();
    if (!project || writing) return;
    writing = true;
    writeFailed = false;
    const shown = app.project;
    const passwords = includePasswords && hasPasswords(project);
    const { done, file } = await saveJson(serializeProject(project, { includePasswords }), projectFileName(project), other ? null : opened.file?.to);
    writing = false;
    // Autre projet ouvert pendant l'écriture : ce fichier n'est pas le sien.
    if (app.project !== shown) return;
    writeFailed = done === 'failed';
    if (done !== 'saved') return;
    opened.file = file && { to: file, passwords };
    markSaved(project);
    closeSave();
  }
</script>

{#snippet home()}<MarkerButton onclick={homeClick} title="Revenir à l'accueil : le projet est gardé dans ce navigateur ; ses mots de passe, seulement tant que cet onglet reste ouvert">Accueil</MarkerButton>{/snippet}
{#snippet open()}<MarkerButton onclick={openClick} title="Ouvrir un fichier .json (tu peux aussi le glisser dans la fenêtre)">Ouvrir</MarkerButton>{/snippet}
{#snippet save()}
  <MarkerButton main={hasChanges()} title={hasChanges() ? 'Changements à enregistrer dans un fichier' : 'Aucun changement à enregistrer'}
    bind:element={saveButton} onclick={openSave}>Enregistrer<span class="dot" class:on={hasChanges()} aria-hidden="true"></span></MarkerButton>
{/snippet}
{#snippet logo()}<svg viewBox="0 0 256 190" aria-hidden="true" focusable="false"><path fill="currentColor" fill-rule="evenodd" d={KOALA} /></svg>Koala{/snippet}
{#snippet alertZone()}<div class="alerts" {@attach dismiss(closeAlerts)}><AlertBanner /><AlertList /></div>{/snippet}

{#snippet steps(name: string, key: string, label: string | null, back: boolean, path: string)}
  <button type="button" class="icon-btn" aria-label={label ? `${name} : ${label}` : `Rien à ${name.toLowerCase()}`} title={label ? `${name} : ${label} (${key})` : `Rien à ${name.toLowerCase()}`}
    aria-disabled={!label} onclick={() => step(back)}><svg viewBox="0 0 20 20" width="18" height="18" aria-hidden="true" focusable="false"><path d={path} /></svg></button>
{/snippet}

<svelte:window {onkeydown} />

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
        <!-- data-keep-draft : avec un câble en cours, la flèche oublie ce câble et rien d'autre. -->
        <div class="steps" data-keep-draft>
          {@render steps('Annuler', 'Ctrl+Z', schema.draft ? 'câble en cours' : undoLabel(), true, 'M7.5 4L3.5 8l4 4M4 8h8a4.5 4.5 0 010 9H8')}
          {@render steps('Rétablir', 'Ctrl+Y', redoLabel(), false, 'M12.5 4l4 4-4 4M16 8H8a4.5 4.5 0 000 9h4')}
        </div>
        {#if !inMenu}{@render save()}{/if}
      </div>
      {@render alertZone()}
      {#if inMenu}{@render save()}{:else}<div class="last"><SettingsButton marker /></div>{/if}
      <OpenFile bind:this={opener} />
    </div>
  </header>

  <!-- closedby="any" : un clic à côté la ferme aussi (navigateurs qui le gèrent ; sinon Échap suffit). -->
  <dialog bind:this={dialog} class="save" closedby="any" aria-labelledby="save-title" aria-describedby="save-desc save-lost" onclose={() => { if (dialog && !dialog.open) closeSave(); }}>
    <form onsubmit={(e) => { e.preventDefault(); void download(); }}>
      <h1 id="save-title">Enregistrer le projet</h1>
      <p id="save-desc" class="desc">{#if opened.file}Le projet sera enregistré dans {opened.file.to.name}, à la place de sa version précédente.{:else}Le projet sera enregistré dans un fichier .json, à rouvrir plus tard avec « Ouvrir » (ou en le glissant dans la fenêtre).{/if}</p>
      <label><input bind:this={passwordBox} type="checkbox" bind:checked={includePasswords} /> Inclure les mots de passe</label>
      {#if includePasswords}
        <p class="warn" role="alert">Le fichier contiendra les mots de passe en clair. Ne le partage pas.</p>
      {:else if hasPasswords(app.project)}
        <p id="save-lost" class="desc" role="status">{opened.file?.passwords ? `${opened.file.to.name} contient des mots de passe : ils en seront retirés, et il faudra les ressaisir.` : 'Les mots de passe ne seront pas dans le fichier : il faudra les ressaisir.'}</p>
      {/if}
      {#if opened.newer && !opened.file}
        <p class="desc">Ce projet vient de Koala {opened.newer}, plus récent que le tien : certains réglages peuvent manquer. Enregistre-le sous un autre nom pour garder le fichier d’origine.</p>
      {/if}
      {#if writeFailed}
        <p class="warn" role="alert">Le fichier n’a pas pu être écrit : le projet n’est pas enregistré. Réessaie, ou choisis un autre {opened.file ? 'fichier avec « Enregistrer sous… »' : 'dossier'}.</p>
      {/if}
      <div class="row">
        <button type="submit" class="primary">{opened.file ? `Enregistrer dans ${opened.file.to.name}` : 'Enregistrer le projet (.json)'}</button>
        {#if opened.file}<button type="button" onclick={() => download(true)}>Enregistrer sous…</button>{/if}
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
  .steps { display: flex; gap: 0.1rem; }
  .steps [aria-disabled='true'] { opacity: 0.5; cursor: default; }
  .steps path { fill: none; stroke: currentColor; stroke-width: 1.7; stroke-linecap: round; stroke-linejoin: round; }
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
