<script lang="ts">
  import type { Vlan } from '../../model/types';

  /** ids est modifié sur place (tableau réactif de l'équipement). */
  let { ids, vlans, legend }: { ids: number[]; vlans: Vlan[]; legend: string } = $props();

  const orphans = $derived(ids.filter((id) => !vlans.some((v) => v.id === id)));

  function toggle(id: number, on: boolean) {
    const i = ids.indexOf(id);
    if (on && i < 0) {
      ids.push(id);
      ids.sort((a, b) => a - b);
    } else if (!on && i >= 0) {
      ids.splice(i, 1);
    }
  }
</script>

<fieldset class="vlan-checks">
  <legend>{legend}</legend>
  <div class="checks">
    {#each vlans as v (v.id)}
      <label><input type="checkbox" checked={ids.includes(v.id)} onchange={(e) => toggle(v.id, e.currentTarget.checked)} />
        {v.name ? `${v.id} – ${v.name}` : `${v.id}`}</label>
    {/each}
    {#each orphans as id (id)}
      <label><input type="checkbox" checked onchange={() => toggle(id, false)} /> {id} (absent du plan)</label>
    {/each}
    {#if vlans.length === 0 && orphans.length === 0}
      <span class="hint">Aucun VLAN dans le plan.</span>
    {/if}
  </div>
</fieldset>

<style>
  .vlan-checks { grid-column: 1 / -1; margin: 0; padding: 0.3rem 0.6rem; }
  .vlan-checks legend { font-weight: 400; font-size: 0.85rem; }
</style>
