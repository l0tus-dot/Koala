<script lang="ts">
  import './ui/theme.css';
  import ConfirmDialog from './ui/ConfirmDialog.svelte';
  import { onPopState } from './ui/motion/shared.svelte';
  import ToastStack from './ui/motion/ToastStack.svelte';
  import { hostName } from './ui/devices';
  import ProjectBar from './ui/ProjectBar.svelte';
  import SettingsPage from './ui/SettingsPage.svelte';
  import StartScreen from './ui/StartScreen.svelte';
  import UpdateBanner from './ui/UpdateBanner.svelte';
  import Welcome from './ui/Welcome.svelte';
  import Workspace from './ui/Workspace.svelte';
  import { settingsPage, welcome } from './ui/settings.svelte';
  import { app, confirmReplace, initAutosave, launch, notice, openFile } from './ui/state.svelte';

  launch();
  initAutosave();

  let depth = $state(0);

  /** Seuls les fichiers sont interceptés : un texte glissé dans un champ garde son comportement normal. */
  function hasFiles(e: DragEvent): boolean {
    const dt = e.dataTransfer;
    return !!dt && ([...(dt.types ?? [])].includes('Files') || (dt.files?.length ?? 0) > 0);
  }
  const saveOpen = () => !!document.querySelector('dialog.save[open]');
  function onDragEnter(e: DragEvent) {
    if (!hasFiles(e)) return;
    e.preventDefault();
    if (saveOpen()) return;
    depth++;
  }
  function onDragLeave(e: DragEvent) {
    if (hasFiles(e)) depth = Math.max(0, depth - 1);
  }
  function onDragOver(e: DragEvent) {
    if (hasFiles(e)) e.preventDefault();
  }
  async function onDrop(e: DragEvent) {
    if (!hasFiles(e)) return;
    e.preventDefault();
    depth = 0;
    // Préconfiguration ou « Enregistrer » ouvert : rien ne s'ouvre derrière (le navigateur n'ouvre pas non plus le fichier, preventDefault).
    if (welcome.open || saveOpen()) return;
    const file = e.dataTransfer?.files?.[0];
    if (file && (await confirmReplace())) await openFile(file);
  }
</script>

<svelte:window ondragenter={onDragEnter} ondragleave={onDragLeave} ondragover={onDragOver} ondrop={onDrop} onpopstate={onPopState} />
<UpdateBanner />
<ConfirmDialog />

{#if depth > 0 && !welcome.open}
  <div class="drop-overlay" aria-hidden="true">Dépose le fichier .json pour l'ouvrir</div>
{/if}

{#snippet error()}
  {#if notice.error}
    <div class="banner" role="alert">
      <span>{notice.error}</span>
      <button class="cancel" onclick={() => (notice.error = '')}>Fermer</button>
    </div>
  {/if}
{/snippet}

{#if welcome.open}
  <Welcome />
{:else if settingsPage.open}
  {@render error()}
  <SettingsPage />
{:else if app.project}
  <!-- Écran de travail : barre du projet en haut, puis trois zones qui défilent chacune à part. -->
  <div class="shell">
    {@render error()}
    <ProjectBar />
    <Workspace />
    <!-- Postes et serveurs à adresse fixe, proposés par leur nom dans les ACL et le NAT ; c'est l'adresse qui est enregistrée. -->
    <datalist id="machines">
      {#each app.project.hosts?.filter((h) => !h.dhcp && h.ip.trim()) ?? [] as h (h.id)}<option value={h.ip.trim()}>{hostName(h)}</option>{/each}
    </datalist>
  </div>
{:else}
  {@render error()}
  <StartScreen />
{/if}

<!-- Après la page : le message survit à un changement de vue. -->
<ToastStack />

<style>
  .shell { display: flex; flex-direction: column; height: 100dvh; }
  @media (max-width: 56.25rem) { .shell { height: auto; } }
  .drop-overlay {
    position: fixed; inset: 0; z-index: 10; display: grid; place-items: center; pointer-events: none;
    background: color-mix(in srgb, var(--accent) 18%, transparent); border: 4px dashed var(--accent);
    font-size: 1.3rem; font-weight: 600;
  }
</style>
