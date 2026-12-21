<script lang="ts">
  import { onDestroy } from 'svelte';
  import { redo, redoLabel, undo, undoLabel } from '../history.svelte';
  import { DEVICE_KINDS } from '../devices';
  import DeviceIcon from '../DeviceIcon.svelte';
  import SearchField from '../SearchField.svelte';
  import { toast } from '../motion/toasts.svelte';
  import { projectFileName } from '../../persistence/file';
  import { saveText } from '../config-export';
  import { schemaImage } from './export-image';
  import { add, arrange, filterOptions, schema, select } from './schema.svelte';

  /** Outils du schéma, sur une ligne : ajouter, chercher, filtrer, ranger, revenir en arrière, exporter. */
  const groups = $derived(schema.project ? filterOptions(schema.project) : []);
  const none = $derived(!schema.nodes.length);
  /** Rang du résultat montré ; Entrée passe au suivant. */
  let at = $state(0);
  const found = $derived(schema.found);

  function go(i: number) {
    if (!found?.length) return;
    at = (i + found.length) % found.length;
    schema.camera?.center([found[at]]);
  }
  function onkeydown(e: KeyboardEvent) {
    if (e.key !== 'Enter' || !found?.length) return;
    clearTimeout(still);
    e.preventDefault();
    go(at + (e.shiftKey ? -1 : 1));
    select([found[at]]);
  }
  /** La vue ne rejoint le premier résultat qu'une fois la frappe arrêtée : elle ne bouge pas à chaque lettre. */
  let still: ReturnType<typeof setTimeout> | undefined;
  onDestroy(() => clearTimeout(still));
  let busy = $state(false);
  async function save() {
    busy = true;
    let image: Blob | null = null;
    try {
      image = await schemaImage();
    } catch {
      image = null;
    } finally {
      busy = false;
    }
    if (image) saveText(image, projectFileName(schema.project!).replace(/\.json$/, '-schema.png'), 'image/png');
    toast(image ? 'Image du schéma enregistrée' : 'Le navigateur n’a pas pu créer l’image');
  }
  function arrangeAll() {
    arrange();
    // Une fois tout le monde arrivé : la vue entière.
    setTimeout(() => schema.camera?.fit(), 0);
  }
</script>

<div class="bar" role="toolbar" aria-label="Outils du schéma">
  {#each DEVICE_KINDS as { kind, label } (kind)}
    <button type="button" class="add" draggable="true" title="Cliquer, ou glisser sur le schéma"
      ondragstart={(e) => { e.dataTransfer!.setData('application/x-koala', kind); e.dataTransfer!.effectAllowed = 'copy'; }} onclick={() => add(kind)}>
      <span aria-hidden="true">+</span><DeviceIcon {kind} />{label}</button>
  {/each}
  <div class="find">
    <SearchField aria-label="Chercher un équipement" placeholder="Chercher un équipement" {onkeydown} disabled={none}
      bind:value={() => schema.query, (q) => { schema.query = q; at = 0; clearTimeout(still); still = setTimeout(() => go(0), 450); }} />
    {#if found}<small role="status">{found.length ? `${at + 1} sur ${found.length}` : 'Aucun équipement'}</small>{/if}
  </div>
  <select aria-label="Mettre en avant" bind:value={schema.filter} disabled={none}>
    <option value="">Tout montrer</option>
    {#each groups as g (g.label)}
      <optgroup label={g.label}>{#each g.options as o (o.value)}<option value={o.value}>{o.label}</option>{/each}</optgroup>
    {/each}
  </select>
  <span class="gap"></span>
  <button type="button" class="icon-btn" aria-label={undoLabel() ? `Annuler : ${undoLabel()}` : 'Annuler'} title={undoLabel() ? `Annuler : ${undoLabel()} (Ctrl+Z)` : 'Rien à annuler'} disabled={!undoLabel()} onclick={() => undo()}>
    <svg viewBox="0 0 20 20" width="18" height="18" aria-hidden="true" focusable="false"><path d="M7.5 4L3.5 8l4 4M4 8h8a4.5 4.5 0 010 9H8" /></svg>
  </button>
  <button type="button" class="icon-btn" aria-label={redoLabel() ? `Rétablir : ${redoLabel()}` : 'Rétablir'} title={redoLabel() ? `Rétablir : ${redoLabel()} (Ctrl+Y)` : 'Rien à rétablir'} disabled={!redoLabel()} onclick={() => redo()}>
    <svg viewBox="0 0 20 20" width="18" height="18" aria-hidden="true" focusable="false"><path d="M12.5 4l4 4-4 4M16 8H8a4.5 4.5 0 000 9h4" /></svg>
  </button>
  <button type="button" class="small" disabled={none} title="Ranger les équipements d’après leurs câbles et leurs zones" onclick={arrangeAll}>Organiser</button>
  <button type="button" class="small" disabled={none || busy} title="Tout le schéma en image PNG" onclick={save}>Exporter l’image</button>
</div>

<style>
  .bar { display: flex; flex-wrap: wrap; align-items: center; gap: 0.5rem; padding: 0.6rem 1rem; border-bottom: 1px solid var(--border); background: var(--surface); }
  .add { flex: none; display: inline-flex; align-items: center; gap: 0.4rem; cursor: grab; }
  .find { position: relative; display: flex; align-items: center; gap: 0.5rem; width: min(16.5rem, 100%); }
  .find :global(.searchfield) { flex: 1; min-width: 0; }
  small { color: var(--muted); white-space: nowrap; }
  select { max-width: 13rem; }
  .gap { flex: 1; }
  svg path { fill: none; stroke: currentColor; stroke-width: 1.7; stroke-linecap: round; stroke-linejoin: round; }
</style>
