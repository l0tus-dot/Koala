<script lang="ts">
  import { projectFileName, serializeProject } from '../persistence/file';
  import type { Project } from '../model/types';
  import { app, closeProject, openFile } from './state.svelte';

  let fileInput = $state<HTMLInputElement>();
  let saving = $state(false);
  let includePasswords = $state(false);

  const hasContent = () => !!app.project && (app.project.vlans.length > 0 || app.project.devices.length > 0);

  function newProjectClick() {
    if (hasContent() && !window.confirm('Le projet en cours sera remplacé. Continuer ?')) return;
    closeProject();
  }

  function download() {
    const project = $state.snapshot(app.project) as Project;
    const blob = new Blob([serializeProject(project, { includePasswords })], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = projectFileName(project);
    a.click();
    URL.revokeObjectURL(url);
    saving = false;
    includePasswords = false;
  }

  async function onFile(e: Event) {
    const input = e.currentTarget as HTMLInputElement;
    const file = input.files?.[0];
    if (file) await openFile(file);
    input.value = '';
  }
</script>

{#if app.project}
  <header class="bar">
    <label>Nom du projet <input type="text" bind:value={app.project.name} /></label>
    <button onclick={() => fileInput?.click()}>Ouvrir</button>
    <button onclick={() => (saving = true)}>Enregistrer</button>
    <button onclick={newProjectClick}>Nouveau</button>
    <input bind:this={fileInput} type="file" accept=".json" hidden onchange={onFile} aria-label="Fichier projet" />
  </header>

  <dialog open={saving} aria-label="Enregistrer le projet" onkeydown={(e) => e.key === 'Escape' && (saving = false)}>
    <form onsubmit={(e) => { e.preventDefault(); download(); }}>
      <label><input type="checkbox" bind:checked={includePasswords} /> Inclure les mots de passe</label>
      {#if includePasswords}
        <p class="warn" role="alert">Le fichier contiendra les mots de passe en clair. Ne le partage pas.</p>
      {/if}
      <div class="row">
        <button type="submit" class="primary">Télécharger</button>
        <button type="button" onclick={() => (saving = false)}>Annuler</button>
      </div>
    </form>
  </dialog>
{/if}

<style>
  .bar { display: flex; flex-wrap: wrap; gap: 0.6rem; align-items: center; padding: 0.6rem 1rem; background: var(--surface); border-bottom: 1px solid var(--border); }
  dialog { position: fixed; top: 20%; margin: 0 auto; padding: 1rem; border: 1px solid var(--border); border-radius: 8px; background: var(--surface); color: var(--text); }
  form { display: grid; gap: 0.8rem; }
  .row { display: flex; gap: 0.6rem; }
  .warn { margin: 0; padding: 0.5rem 0.7rem; background: var(--warn-bg); border-radius: 6px; }
</style>
