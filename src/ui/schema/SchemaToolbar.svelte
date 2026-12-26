<script lang="ts">
  import { onDestroy } from 'svelte';
  import { DEVICE_KINDS } from '../devices';
  import DeviceIcon from '../DeviceIcon.svelte';
  import SearchField from '../SearchField.svelte';
  import { toast } from '../motion/toasts.svelte';
  import { projectFileName } from '../../persistence/file';
  import { saveText } from '../config-export';
  import { schemaImage } from './export-image';
  import { add, arrange, filterOptions, schema, select } from './schema.svelte';
  import { isTracing, openBox, tracing } from './tracing.svelte';

  /** Outils du schéma, sur une ligne : ajouter, chercher, filtrer, ranger, exporter. */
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
  <button type="button" class="add" aria-label="Machine" aria-haspopup="menu" aria-expanded={schema.menu?.only === 'host'} title="Ajouter un poste ou un serveur"
    onmousedown={(e) => e.preventDefault() /* sinon le menu se ferme en perdant le focus, et le clic le rouvre */}
    onclick={(e) => { schema.menu = schema.menu?.only ? null : { x: e.currentTarget.offsetLeft, y: 6, from: null, only: 'host' }; }}>
    <span aria-hidden="true">+</span><DeviceIcon kind="pc" />Machine</button>
  <div class="find">
    <SearchField aria-label="Chercher un équipement ou une machine" placeholder="Chercher un équipement" {onkeydown} disabled={none}
      bind:value={() => schema.query, (q) => { schema.query = q; at = 0; clearTimeout(still); still = setTimeout(() => go(0), 450); }} />
    {#if found}<small role="status">{found.length ? `${at + 1} sur ${found.length}` : 'Aucun résultat'}</small>{/if}
  </div>
  <select aria-label="Mettre en avant" bind:value={schema.filter} disabled={none}>
    <option value="">Tout montrer</option>
    {#each groups as g (g.label)}
      <optgroup label={g.label}>{#each g.options as o (o.value)}<option value={o.value}>{o.label}</option>{/each}</optgroup>
    {/each}
  </select>
  <span class="gap"></span>
  <button type="button" class="small" id="trace-open" disabled={none} aria-expanded={isTracing()} title="Prévoir si une machine en joint une autre" onclick={() => (isTracing() ? (tracing.open = false) : openBox())}>Tester</button>
  <button type="button" class="small" disabled={none} title="Ranger tout le schéma d’après ses câbles et ses zones" onclick={arrangeAll}>Organiser</button>
  <button type="button" class="small" disabled={none || busy} aria-label="Exporter l’image" title="Tout le schéma en image PNG" onclick={save}>Exporter<span class="more">&nbsp;l’image</span></button>
</div>

<style>
  .bar { display: flex; flex-wrap: wrap; align-items: center; gap: 0.5rem; padding: 0.6rem 1rem; border-bottom: 1px solid var(--border); background: var(--surface); }
  .add { flex: none; display: inline-flex; align-items: center; gap: 0.4rem; }
  .add[draggable] { cursor: grab; }
  /* Petit écran de PC : sans les dessins, la barre tient sur une ligne. */
  @media (max-width: 1360px) { .add :global(svg), .more { display: none; } }
  .find { position: relative; display: flex; align-items: center; gap: 0.5rem; width: min(16.5rem, 100%); }
  .find :global(.searchfield) { flex: 1; min-width: 0; }
  small { color: var(--muted); white-space: nowrap; }
  select { max-width: 13rem; }
  .gap { flex: 1; }
</style>
