<script lang="ts">
  import HelpTip from '../HelpTip.svelte';
  import { strandOf } from '../fibres';
  import Field from './Field.svelte';
  import Section from './Section.svelte';
  import { defaultExclusions } from '../../generators/cisco-ios/router';
  import type { DhcpPool, Project } from '../../model/types';
  import type { Alert } from '../../validation/types';
  import { fieldAlerts } from '../state.svelte';
  import FieldAlerts from './FieldAlerts.svelte';
  import { describedBy, focusRow, vlanLabel } from './helpers';

  /**
   * holder : routeur ou partie L3 d'un 3560 ; prefix : chemin des champs (« » ou « l3. ») ;
   * preferred : VLANs proposés d'abord pour un nouveau pool (ROAS du routeur, SVI de routage du 3560).
   */
  let { holder: r, deviceId, prefix = '', preferred = [], project, all }: {
    holder: { dhcp: DhcpPool[] }; deviceId: string; prefix?: string; preferred?: number[]; project: Project; all: Alert[];
  } = $props();
  const at = (field: string, row = false) => fieldAlerts(all, deviceId, `${prefix}${field}`, row);
  const uid = $props.id();
  let pools = $state<HTMLElement>();
  let addButton = $state<HTMLButtonElement>();
  const exclRows: Record<number, HTMLElement> = $state({});
  const exclAdd: Record<number, HTMLButtonElement> = $state({});

  const free = $derived(project.vlans.filter((v) => !Number.isNaN(v.id) && !r.dhcp.some((p) => p.vlanId === v.id)));
  let picked = $state<number | null>(null);
  // Par défaut : premier VLAN préféré sans pool, sinon premier VLAN libre.
  const choice = $derived(picked !== null && free.some((v) => v.id === picked)
    ? picked
    : (free.find((v) => preferred.includes(v.id)) ?? free[0])?.id ?? null);

  function add() {
    const vlan = project.vlans.find((v) => v.id === choice);
    if (!vlan) return;
    r.dhcp.push({ vlanId: vlan.id, dns: '', domainName: '', excluded: defaultExclusions(vlan) });
    picked = null;
    focusRow(pools, r.dhcp.length - 1);
  }

  function removePool(i: number) {
    r.dhcp.splice(i, 1);
    focusRow(pools, i, () => addButton);
  }

  function addExclusion(pool: DhcpPool, i: number) {
    pool.excluded.push({ from: '', to: '' });
    focusRow(exclRows[i], pool.excluded.length - 1);
  }

  function removeExclusion(pool: DhcpPool, i: number, j: number) {
    pool.excluded.splice(j, 1);
    focusRow(exclRows[i], j, exclAdd[i]);
  }

  /** Ce que dit le titre replié : « 172.16.0.193 à 172.16.0.199, 172.16.0.222 ». */
  const exclText = (pool: DhcpPool) => pool.excluded
    .map(({ from, to }) => (from.trim() === to.trim() ? from.trim() : `${from.trim() || '…'} à ${to.trim() || '…'}`) || 'à compléter').join(', ') || 'aucune';
  /** Un nouveau problème dans les exclusions se montre tout seul ; jamais refermé d'ici, une saisie peut être en cours. */
  const showTrouble = (i: number) => {
    let seen = '';
    return (el: HTMLDetailsElement) => {
      const now = at(`dhcp[${i}].excluded`, true).map((a) => `${a.code} ${a.field}`).join('\n');
      if (now && now !== seen) el.open = true;
      seen = now;
    };
  };

  const poolVlan = (id: number) => {
    const v = project.vlans.find((x) => x.id === id);
    return v ? vlanLabel(v) : `${Number.isNaN(id) ? '?' : id} (absent du plan)`;
  };
</script>

<Section key="dhcp">
<fieldset>
  <legend class="visually-hidden">Pools DHCP</legend>
  <div class="same-rows" bind:this={pools}>
    {#each r.dhcp as pool, i (pool)}
      {@const list = [...at(`dhcp[${i}].vlanId`), ...at(`dhcp[${i}].dns`), ...at(`dhcp[${i}].excluded`)]}
      {@const desc = describedBy(list, `${uid}-${i}`)}
      <div class="entry pool">
        <p class="pool-title" data-vlan={pool.vlanId}>Pool {i + 1} : VLAN {poolVlan(pool.vlanId)}</p>
        <Field label="DNS">
          {#snippet children(id)}<input class="w-ip" {id} type="text" spellcheck="false" autocapitalize="off" aria-label="DNS du pool {i + 1}" aria-describedby={desc} bind:value={pool.dns} placeholder="8.8.8.8" />{/snippet}
        </Field>
        <Field label="Domaine">
          {#snippet children(id)}<input class="w-name" {id} type="text" spellcheck="false" autocapitalize="off" aria-label="Domaine du pool {i + 1}" bind:value={pool.domainName} placeholder="lab.local" />{/snippet}
        </Field>
        <button type="button" class="small remove" aria-label="Retirer le pool {i + 1}" onclick={() => removePool(i)}>Retirer</button>
        <FieldAlerts {list} id="{uid}-{i}" />
        <details class="excl" {@attach showTrouble(i)}>
          <summary><span class="excl-title">Adresses exclues</span> <span class="hint">{exclText(pool)}</span></summary>
          <p class="hint">Le DHCP ne les distribue pas. <HelpTip help="dhcpExclusions" label="Adresses exclues de la distribution" helpLabel="Adresses exclues (pool {i + 1})" /></p>
          <div class="one-head" bind:this={exclRows[i]}>
            {#each pool.excluded as e, j (e)}
              {@const elist = at(`dhcp[${i}].excluded[${j}]`, true)}
              {@const edesc = describedBy(elist, `${uid}-${i}-${j}`)}
              <div class="entry">
                <Field label="Début">{#snippet children(id)}<input class="w-ip" {id} type="text" spellcheck="false" autocapitalize="off" aria-label="Début de l'exclusion {j + 1} du pool {i + 1}" aria-describedby={edesc} bind:value={e.from} />{/snippet}</Field>
                <Field label="Fin">{#snippet children(id)}<input class="w-ip" {id} type="text" spellcheck="false" autocapitalize="off" aria-label="Fin de l'exclusion {j + 1} du pool {i + 1}" aria-describedby={edesc} bind:value={e.to} />{/snippet}</Field>
                <button type="button" class="small remove" aria-label="Retirer l'exclusion {j + 1} du pool {i + 1}" onclick={() => removeExclusion(pool, i, j)}>Retirer</button>
                <FieldAlerts list={elist} id="{uid}-{i}-{j}" />
              </div>
            {/each}
          </div>
          <div class="actions">
            <button type="button" class="add" bind:this={exclAdd[i]} onclick={() => addExclusion(pool, i)}><span class="plus">+</span> Exclusion au pool {i + 1}</button>
          </div>
        </details>
      </div>
    {/each}
  </div>
  {#if free.length > 0}
    <div class="actions">
      <Field label="VLAN du nouveau pool">
        {#snippet children(id)}
        <select class="w-name" {id} data-vlan={choice} style:--strand={strandOf(project.vlans, choice)} value={choice} onchange={(e) => (picked = Number(e.currentTarget.value))}>
          {#each free as v (v)}
            <option value={v.id} style:--strand={strandOf(project.vlans, v.id)}>{vlanLabel(v)}</option>
          {/each}
        </select>
        {/snippet}
      </Field>
      <button type="button" class="add" bind:this={addButton} onclick={add}><span class="plus">+</span> Pool DHCP</button>
    </div>
  {:else}
    <p class="hint">{project.vlans.length ? 'Chaque VLAN du plan a déjà son pool.' : 'Ajoute un VLAN au plan pour créer un pool DHCP.'}</p>
  {/if}
</fieldset>
</Section>

<style>
  .pool-title { grid-column: 1 / -1; margin: 0; font-weight: 600; font-size: 0.9rem; }
  .excl { grid-column: 1 / -1; }
  .excl .hint { margin: 0; }
  .excl > :not(summary) { margin-left: 1rem; }
  .excl-title { font-size: 0.9rem; }
</style>
