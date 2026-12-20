<script lang="ts">
  import { projectFileName, serializeProject } from '../persistence/file';
  import AlertBanner from './AlertBanner.svelte';
  import AlertList from './AlertList.svelte';
  import { saveText } from './config-export';
  import { KOALA } from './logo';
  import MarkerButton from './MarkerButton.svelte';
  import OpenFile from './OpenFile.svelte';
  import SettingsButton from './SettingsButton.svelte';
  import { app, closeProject, confirmLeave, hasChanges, hasPasswords, markSaved, projectSnapshot } from './state.svelte';

  let opener = $state<ReturnType<typeof OpenFile>>();
  let saving = $state(false);
  let includePasswords = $state(false);
  let saveButton = $state<HTMLButtonElement>();
  let passwordBox = $state<HTMLInputElement>();
  let dialog = $state<HTMLDialogElement>();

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
  async function homeClick() {
    if (await confirmLeave()) closeProject();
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

{#if app.project}
  <header class="top">
    <div class="bar">
      <h1 class="brand"><svg viewBox="0 0 256 190" aria-hidden="true" focusable="false"><path fill="currentColor" fill-rule="evenodd" d={KOALA} /></svg>Koala</h1>
      <label class="name"><span class="visually-hidden">Nom du projet</span>
        <input type="text" title="Nom du projet" bind:value={app.project.name} /></label>
      <AlertBanner />
      <div class="file">
        <MarkerButton onclick={(e) => opener?.open(e)} title="Ouvrir un fichier .json (tu peux aussi le glisser dans la fenêtre)">Ouvrir</MarkerButton>
        <MarkerButton main={hasChanges()} title={hasChanges() ? 'Changements à enregistrer dans un fichier' : 'Aucun changement à enregistrer'}
          bind:element={saveButton} onclick={() => (saving = true)}>Enregistrer</MarkerButton>
        <MarkerButton onclick={homeClick} title="Revenir à l'accueil : le projet est gardé dans ce navigateur ; ses mots de passe, seulement tant que cet onglet reste ouvert">Accueil</MarkerButton>
        <SettingsButton marker />
      </div>
      <OpenFile bind:this={opener} />
    </div>
    <AlertList />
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
  .top { flex: none; position: relative; z-index: 3; }
  .bar {
    display: flex; flex-wrap: wrap; gap: 0.5rem 1.25rem; align-items: center; padding: 0.5rem 1rem;
    background: var(--surface); border-bottom: 1px solid var(--border);
  }
  .brand { display: flex; align-items: center; gap: 0.5rem; font-weight: 700; font-size: 1.2rem; letter-spacing: -0.01em; color: var(--accent); }
  .brand svg { width: 2rem; height: 1.5rem; }
  .name input { width: 20rem; max-width: 60vw; font-weight: 600; }
  /* flex-wrap : texte agrandi (espacement WCAG 1.4.12) à 320 px, les boutons passent à la ligne. */
  .file { display: flex; flex-wrap: wrap; gap: 0.5rem; margin-left: auto; }
  /* Jusqu'à 1280 px, puis 1184 px : de plus en plus serré, la barre tient sur une ligne dès 1024 px. */
  @media (max-width: 80rem) { .name input { width: 18rem; } }
  @media (max-width: 74rem) {
    .bar { column-gap: 0.75rem; }
    .name input { width: 11rem; }
    .brand svg { display: none; }
    .file { gap: 0.2rem; }
    .bar :global(.marker) { padding-inline: 0.5rem; }
    .file > :global(.marker) { font-size: 1rem; }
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
