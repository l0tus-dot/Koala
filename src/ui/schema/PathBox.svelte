<script lang="ts">
  import { plural } from '../devices';
  import { nameOf, schema } from './schema.svelte';

  /** Chemin entre deux équipements : le plus court en nombre de câbles, et ce qui y passe. */
  const path = $derived(schema.path);
</script>

<div role="status">
{#if schema.ends}
  <div class="result" class:loss={!path}>
    {#if path}
      <p><strong>{path.devices.map(nameOf).join(' → ')}</strong></p>
      <p>{plural(path.wires.length, 'câble')}.
        {#if path.vlans?.length}{path.vlans.length > 1 ? `Les VLAN ${path.vlans.join(', ')} passent` : `Le VLAN ${path.vlans[0]} passe`} de bout en bout.
        {:else if path.vlans}Aucun VLAN ne passe de bout en bout.
        {:else}Un câble routé, un port routé ou un câble à compléter est sur le trajet : les VLAN s’y arrêtent.{/if}</p>
      <p class="hint">Le plus court en nombre de câbles, pas forcément celui que choisirait le routage.</p>
    {:else}<p>Aucun câble ne mène de {nameOf(schema.ends[0])} à {nameOf(schema.ends[1])}.</p>{/if}
  </div>
{/if}
</div>
