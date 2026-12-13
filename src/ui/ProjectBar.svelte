<script lang="ts">
  import { projectFileName, serializeProject } from '../persistence/file';
  import AlertBanner from './AlertBanner.svelte';
  import AlertList from './AlertList.svelte';
  import { saveText } from './config-export';
  import OpenFile from './OpenFile.svelte';
  import SettingsButton from './SettingsButton.svelte';
  import { app, closeProject, confirmLeave, projectSnapshot } from './state.svelte';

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
    closeSave();
  }
</script>

{#if app.project}
  <header class="top">
    <div class="bar">
      <h1 class="brand">Koala</h1>
      <label class="name"><span class="name-label">Nom du projet</span>
        <input type="text" bind:value={app.project.name} /></label>
      <AlertBanner />
      <div class="file">
        <button onclick={(e) => opener?.open(e)} title="Ouvrir un fichier .json (tu peux aussi le glisser dans la fenêtre)">Ouvrir</button>
        <button bind:this={saveButton} onclick={() => (saving = true)}>Enregistrer</button>
        <button onclick={homeClick} title="Revenir à l'accueil : le projet est gardé dans ce navigateur, sauf les mots de passe">Accueil</button>
        <SettingsButton />
      </div>
      <OpenFile bind:this={opener} />
    </div>
    <AlertList />
  </header>

  <!-- closedby="any" : un clic à côté la ferme aussi (navigateurs qui le gèrent ; sinon Échap suffit). -->
  <dialog bind:this={dialog} class="save" closedby="any" aria-labelledby="save-title" aria-describedby="save-desc" onclose={() => { if (dialog && !dialog.open) closeSave(); }}>
    <form onsubmit={(e) => { e.preventDefault(); download(); }}>
      <h1 id="save-title">Enregistrer le projet</h1>
      <p id="save-desc" class="desc">Le projet est téléchargé dans un fichier .json, à rouvrir plus tard avec « Ouvrir » (ou en le glissant dans la fenêtre).</p>
      <label><input bind:this={passwordBox} type="checkbox" bind:checked={includePasswords} /> Inclure les mots de passe</label>
      {#if includePasswords}
        <p class="warn" role="alert">Le fichier contiendra les mots de passe en clair. Ne le partage pas.</p>
      {/if}
      <div class="row">
        <button type="submit" class="primary">Télécharger le projet (.json)</button>
        <button type="button" onclick={closeSave}>Annuler</button>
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
  .brand { font-weight: 700; font-size: 1.05rem; letter-spacing: -0.01em; color: var(--accent); }
  .name-label { font-size: 0.8rem; color: var(--muted); }
  .name input { width: 16rem; max-width: 60vw; font-weight: 600; }
  /* flex-wrap : texte agrandi (espacement WCAG 1.4.12) à 320 px, les boutons passent à la ligne. */
  .file { display: flex; flex-wrap: wrap; gap: 0.5rem; margin-left: auto; }
  /* 1024 px : la barre tient sur une ligne. */
  @media (max-width: 71.875rem) {
    .bar { column-gap: 0.75rem; }
    .name input { width: 10rem; }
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
