<script lang="ts">
  import './ui/theme.css';
  import ProjectBar from './ui/ProjectBar.svelte';
  import StartScreen from './ui/StartScreen.svelte';
  import Workspace from './ui/Workspace.svelte';
  import { app, initAutosave, notice, openFile } from './ui/state.svelte';

  initAutosave();

  function onDragOver(e: DragEvent) {
    e.preventDefault();
  }
  async function onDrop(e: DragEvent) {
    e.preventDefault();
    const file = e.dataTransfer?.files?.[0];
    if (file) await openFile(file);
  }
</script>

<svelte:window ondragover={onDragOver} ondrop={onDrop} />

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
