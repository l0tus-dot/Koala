<script lang="ts">
  import { tick } from 'svelte';
  import type { Vlan } from '../../model/types';
  import { FIBERS, strandOf } from '../fibres';
  import { vlanLabel } from './helpers';

  /**
   * Choix d'un VLAN du plan. Jusqu'à 8 VLAN : pastilles (boutons radio) aux couleurs des brins, flèches du
   * clavier comprises ; au-delà, ou si la valeur n'est pas dans le plan : liste déroulante. Une valeur absente
   * du plan reste affichée (la validation la signale). mixed : plusieurs ports aux VLAN différents, aucun n'est coché.
   */
  let { value = $bindable(), vlans, label, describedby, id, mixed = false }:
    { value: number; vlans: Vlan[]; label?: string; describedby?: string; id?: string; mixed?: boolean } = $props();
  const name = $props.id();
  const list = $derived(vlans.filter((x) => !Number.isNaN(x.id)));
  const chips = $derived(list.length > 0 && list.length <= FIBERS.length && (mixed || list.some((v) => v.id === value)));
  const picked = $derived(mixed ? undefined : value);
  let radios = $state<HTMLElement>();

  /** Valeur absente du plan remplacée : les pastilles prennent la place de la liste, et son focus. */
  async function keepFocus() {
    await tick();
    radios?.querySelector<HTMLInputElement>('input:checked')?.focus();
  }
</script>

{#if chips}
  <!-- Nom : label (aria-label) ou le libellé du champ (« <id>-label ») ; l'id va au choix courant, que le libellé vise. -->
  <div bind:this={radios} class="vlan-radios" role="radiogroup" aria-label={label} aria-labelledby={label ? undefined : `${id}-label`} aria-describedby={describedby}>
    {#each list as v (v)}
      <label class="chip" data-vlan={v.id} style:--strand={strandOf(vlans, v.id)}>
        <input type="radio" id={picked === v.id ? id : undefined} {name} value={v.id} checked={picked === v.id} onchange={() => (value = v.id)} />
        <span class="dot" aria-hidden="true"></span>{vlanLabel(v)}
      </label>
    {/each}
  </div>
{:else}
  <select class="w-name" {id} data-vlan={value} style:--strand={strandOf(vlans, picked)} aria-label={label} aria-describedby={describedby} bind:value={() => picked, (v) => v !== undefined && (value = v)} onchange={keepFocus}>
    {#if mixed}<option value={undefined}>(VLAN différents)</option>{/if}
    {#if !mixed && !vlans.some((v) => v.id === value)}
      <option value={value}>{Number.isNaN(value) ? '?' : value ?? '?'} (absent du plan)</option>
    {/if}
    {#each list as v (v)}
      <option value={v.id} style:--strand={strandOf(vlans, v.id)}>{vlanLabel(v)}</option>
    {/each}
  </select>
{/if}

<style>
  .vlan-radios { display: flex; flex-wrap: wrap; gap: 0.35rem; }
</style>
