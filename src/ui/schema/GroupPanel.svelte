<script lang="ts">
  import { plural } from '../devices';
  import { refusal } from './link-edit';
  import PathBox from './PathBox.svelte';
  import { link, nameOf, removeSelection, schema, select, zoneMembers } from './schema.svelte';
  import ZonePicker from './ZonePicker.svelte';

  /** Plusieurs éléments choisis : leur zone, et pour deux équipements, leur chemin et le câble à tirer. */
  const ids = $derived(schema.devices);
  /** Exactement les équipements d'une zone : son nom se change ici. */
  const zone = $derived(schema.project?.zones?.find((z) => zoneMembers(z.id).length === ids.length && ids.every((x) => schema.byId.get(x)?.zone === z.id)));
  const why = $derived(ids.length === 2 && schema.project ? refusal(schema.project, schema.byId.get(ids[0])!, schema.byId.get(ids[1])!) : null);
</script>

<h2 id="schema-panel-title" tabindex="-1">{zone ? zone.name : ids.length ? plural(ids.length, 'équipement') : plural(schema.cables.length, 'câble')}</h2>
{#if ids.length}<p class="sub">{zone ? `${plural(ids.length, 'équipement')}. ` : ''}Déplace l’un d’eux : les autres suivent.</p>{/if}
{#if ids.length}
  <ul class="rows">{#each ids as id (id)}<li><button type="button" class="row act" onclick={() => select([id])}>{nameOf(id)}</button></li>{/each}</ul>
  {#if ids.length === 2}
    <h3>Entre les deux</h3>
    <PathBox />
    {#if why}<p class="hint">{why}</p>{:else}<button type="button" class="small" onclick={() => link(ids[0], ids[1])}>Les relier</button>{/if}
  {/if}
  <ZonePicker {ids} />
{/if}
<div class="actions foot">
  <button type="button" class="small cancel" onclick={() => select([])}>Ne rien choisir</button>
  <button type="button" class="small remove" onclick={removeSelection}>Supprimer</button>
</div>
