<script lang="ts">
  import { onMount } from 'svelte';
  import { newProject, newRouter, newSwitch } from '../model/factories';
  import { loadDraft } from '../persistence/draft';
  import { APP_VERSION, BUILD_DATE } from '../version';
  import { confirmReplace, openFile, openProject, startFocus } from './state.svelte';

  const draft = loadDraft();
  let fileInput: HTMLInputElement;
  let title = $state<HTMLElement>();

  // Retour par « Accueil » : le focus va sur le titre, le lecteur d'écran annonce le changement d'écran.
  onMount(() => {
    if (!startFocus.pending) return;
    startFocus.pending = false;
    title?.focus();
  });

  async function startProject() {
    if (await confirmReplace()) openProject(newProject('Mon projet', 'project'));
  }
  let singleChoice = $state(false);

  async function startSingle(kind: 'switch' | 'router') {
    if (!(await confirmReplace())) return;
    const p = newProject('Équipement seul', 'single');
    p.devices.push(kind === 'switch' ? newSwitch() : newRouter());
    openProject(p);
  }
  /** Après la confirmation, le focus revient au bouton Ouvrir : c'est là qu'on retombe en quittant le choix du fichier. */
  async function openClick(e: MouseEvent) {
    const button = e.currentTarget as HTMLElement;
    if (!(await confirmReplace())) return;
    button.focus();
    fileInput.click();
  }
  async function onFile(e: Event) {
    const input = e.currentTarget as HTMLInputElement;
    const file = input.files?.[0];
    if (file) await openFile(file);
    input.value = '';
  }
</script>

<main class="start">
  <h1 tabindex="-1" bind:this={title}>Koala</h1>
  <p>Génère une configuration Cisco IOS commentée, sans connexion Internet.</p>
  <div class="choices">
    <div class="choice">
      <button class="primary" aria-describedby="start-project-desc" onclick={startProject}>Nouveau projet</button>
      <p class="hint" id="start-project-desc">Un plan d'adressage (VLANs, réseaux) et plusieurs switchs et routeurs reliés entre eux.</p>
    </div>
    <div class="choice">
      <button aria-describedby="start-single-desc" aria-expanded={singleChoice} aria-controls={singleChoice ? 'single-choice' : undefined}
        onclick={() => (singleChoice = !singleChoice)}>Un seul équipement</button>
      <p class="hint" id="start-single-desc">La configuration d'un switch ou d'un routeur seul, pour un exercice rapide.</p>
    </div>
  </div>
  {#if singleChoice}
    <div class="actions" id="single-choice" role="group" aria-label="Type d'équipement">
      <button onclick={() => startSingle('switch')}>Un switch</button>
      <button onclick={() => startSingle('router')}>Un routeur</button>
    </div>
  {/if}
  <div class="actions">
    <button onclick={openClick}>Ouvrir</button>
    {#if draft}
      <button onclick={() => openProject(draft)}>Reprendre « {draft.name} »</button>
    {/if}
  </div>
  <p class="hint">ou glisse un fichier .json dans la fenêtre</p>
  <input bind:this={fileInput} type="file" accept=".json" hidden onchange={onFile} aria-label="Fichier projet" />
  <p class="version">Version {APP_VERSION} · construite le {BUILD_DATE}</p>
</main>

<style>
  .start { max-width: 36rem; margin: 12vh auto; padding: 0 1rem; display: grid; gap: 1rem; }
  h1:focus { outline: none; }
  h1:focus-visible { outline: 3px solid var(--accent); outline-offset: 2px; }
  .hint { margin: 0; color: var(--muted); font-size: 0.9rem; }
  .actions { display: flex; flex-wrap: wrap; gap: 0.6rem; }
  .choices { display: grid; gap: 0.75rem; }
  .choice { display: grid; gap: 0.3rem; justify-items: start; }
  .version { margin: 1.5rem 0 0; color: var(--muted); font-size: 0.8rem; }
</style>
