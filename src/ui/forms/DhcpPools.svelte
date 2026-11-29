<script lang="ts">
  import { defaultExclusions } from '../../generators/cisco-ios/router';
  import type { Project, RouterDevice } from '../../model/types';
  import type { Alert } from '../../validation/types';
  import { fieldAlerts } from '../state.svelte';
  import FieldAlerts from './FieldAlerts.svelte';

  let { r, project, all }: { r: RouterDevice; project: Project; all: Alert[] } = $props();

  const free = $derived(project.vlans.filter((v) => !r.dhcp.some((p) => p.vlanId === v.id)));
  let picked = $state<number | null>(null);
  // Par défaut : premier VLAN du ROAS sans pool, sinon premier VLAN libre.
  const choice = $derived(picked !== null && free.some((v) => v.id === picked)
    ? picked
    : (free.find((v) => r.roas?.vlanIds.includes(v.id)) ?? free[0])?.id ?? null);

  function add() {
    const vlan = project.vlans.find((v) => v.id === choice);
    if (!vlan) return;
    r.dhcp.push({ vlanId: vlan.id, dns: '', domainName: '', excluded: defaultExclusions(vlan) });
    picked = null;
  }

  const vlanName = (id: number) => {
    const v = project.vlans.find((x) => x.id === id);
    return v ? (v.name ? `${v.id} – ${v.name}` : `${v.id}`) : `${id} (absent du plan)`;
  };
</script>

<fieldset>
  <legend>Pools DHCP</legend>
  {#each r.dhcp as pool, i (i)}
    <div class="entry pool">
      <p class="pool-title">Pool {i + 1} : VLAN {vlanName(pool.vlanId)}</p>
      <label>DNS <input type="text" aria-label="Serveur DNS du pool {i + 1}" bind:value={pool.dns} placeholder="8.8.8.8" /></label>
      <label>Domaine <input type="text" aria-label="Nom de domaine du pool {i + 1}" bind:value={pool.domainName} placeholder="lab.local" /></label>
      <button type="button" onclick={() => r.dhcp.splice(i, 1)}>Retirer le pool {i + 1}</button>
      <FieldAlerts list={fieldAlerts(all, r.id, `dhcp[${i}].vlanId`)} />
      <FieldAlerts list={fieldAlerts(all, r.id, `dhcp[${i}].dns`)} />
      <FieldAlerts list={fieldAlerts(all, r.id, `dhcp[${i}].excluded`)} />
      <div class="excl">
        {#each pool.excluded as e, j (j)}
          <div class="entry">
            <label>Exclure de <input type="text" aria-label="Début de l'exclusion {j + 1} du pool {i + 1}" bind:value={e.from} /></label>
            <label>à <input type="text" aria-label="Fin de l'exclusion {j + 1} du pool {i + 1}" bind:value={e.to} /></label>
            <button type="button" onclick={() => pool.excluded.splice(j, 1)}>Retirer l'exclusion {j + 1} du pool {i + 1}</button>
            <FieldAlerts list={fieldAlerts(all, r.id, `dhcp[${i}].excluded[${j}]`, true)} />
          </div>
        {/each}
        <div class="actions">
          <button type="button" onclick={() => pool.excluded.push({ from: '', to: '' })}>+ Exclusion au pool {i + 1}</button>
        </div>
      </div>
    </div>
  {/each}
  {#if free.length > 0}
    <div class="actions">
      <label class="stack">VLAN du nouveau pool
        <select value={choice} onchange={(e) => (picked = Number(e.currentTarget.value))}>
          {#each free as v (v.id)}
            <option value={v.id}>{v.name ? `${v.id} – ${v.name}` : v.id}</option>
          {/each}
        </select>
      </label>
      <button type="button" onclick={add}>+ Pool DHCP</button>
    </div>
  {:else}
    <p class="hint">{project.vlans.length ? 'Chaque VLAN du plan a déjà son pool.' : 'Ajoute un VLAN au plan pour créer un pool DHCP.'}</p>
  {/if}
</fieldset>

<style>
  .pool-title { grid-column: 1 / -1; margin: 0; font-weight: 600; font-size: 0.9rem; }
  .excl { grid-column: 1 / -1; padding-left: 1rem; border-left: 2px solid var(--border); }
  .excl .entry:last-of-type { border-bottom: none; }
</style>
