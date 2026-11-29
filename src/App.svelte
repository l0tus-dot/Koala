<script lang="ts">
  import './ui/theme.css';
  import ProjectBar from './ui/ProjectBar.svelte';
  import StartScreen from './ui/StartScreen.svelte';
  import Workspace from './ui/Workspace.svelte';
  import { app, confirmReplace, initAutosave, notice, openFile } from './ui/state.svelte';

  initAutosave();

  let depth = $state(0);

  function onDragEnter(e: DragEvent) {
    e.preventDefault();
    depth++;
  }
  function onDragLeave() {
    depth = Math.max(0, depth - 1);
  }
  function onDragOver(e: DragEvent) {
    e.preventDefault();
  }
  async function onDrop(e: DragEvent) {
    e.preventDefault();
    depth = 0;
    const file = e.dataTransfer?.files?.[0];
    if (file && confirmReplace()) await openFile(file);
  }
</script>

<svelte:window ondragenter={onDragEnter} ondragleave={onDragLeave} ondragover={onDragOver} ondrop={onDrop} />

{#if depth > 0}
  <div class="drop-overlay" aria-hidden="true">Dépose le fichier .json pour l'ouvrir</div>
{/if}

{#if notice.error}
  <div class="banner" role="alert">
    <span>{notice.error}</span>
    <button onclick={() => (notice.error = '')}>Fermer</button>
  </div>
{/if}

{#if app.project}
  <ProjectBar />
  <Workspace />
{:else}
  <StartScreen />
{/if}

<style>
  .drop-overlay {
    position: fixed; inset: 0; z-index: 10; display: grid; place-items: center; pointer-events: none;
    background: color-mix(in srgb, var(--accent) 18%, transparent); border: 4px dashed var(--accent);
    font-size: 1.3rem; font-weight: 600;
  }
</style>
