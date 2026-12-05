<script lang="ts">
  import { newProject, newRouter, newSwitch } from '../model/factories';
  import { loadDraft } from '../persistence/draft';
  import { confirmReplace, openFile, openProject } from './state.svelte';

  const draft = loadDraft();
  let fileInput: HTMLInputElement;

  function startProject() {
    if (confirmReplace()) openProject(newProject('Mon projet', 'project'));
  }
  let singleChoice = $state(false);

  function startSingle(kind: 'switch' | 'router') {
    if (!confirmReplace()) return;
    const p = newProject('Équipement seul', 'single');
    p.devices.push(kind === 'switch' ? newSwitch() : newRouter());
    openProject(p);
  }
  async function onFile(e: Event) {
    const input = e.currentTarget as HTMLInputElement;
    const file = input.files?.[0];
    if (file) await openFile(file);
    input.value = '';
  }
</script>

<section class="start">
  <h1>Koala</h1>
  <p>Génère une configuration Cisco IOS commentée, sans connexion Internet.</p>
  <div class="actions">
    <button class="primary" onclick={startProject}>Nouveau projet</button>
    <button aria-expanded={singleChoice} aria-controls={singleChoice ? 'single-choice' : undefined}
      onclick={() => (singleChoice = !singleChoice)}>Un seul équipement</button>
    <button onclick={() => { if (confirmReplace()) fileInput.click(); }}>Ouvrir</button>
    {#if draft}
      <button onclick={() => openProject(draft)}>Reprendre « {draft.name} »</button>
    {/if}
  </div>
  {#if singleChoice}
    <div class="actions" id="single-choice" role="group" aria-label="Type d'équipement">
      <button onclick={() => startSingle('switch')}>Un switch</button>
      <button onclick={() => startSingle('router')}>Un routeur</button>
    </div>
  {/if}
  <p class="hint">ou glisse un fichier .json dans la fenêtre</p>
  <input bind:this={fileInput} type="file" accept=".json" hidden onchange={onFile} aria-label="Fichier projet" />
</section>

<style>
  .start { max-width: 36rem; margin: 12vh auto; padding: 0 1rem; display: grid; gap: 1rem; }
  .hint { margin: 0; color: var(--muted); font-size: 0.9rem; }
  .actions { display: flex; flex-wrap: wrap; gap: 0.6rem; }
</style>
