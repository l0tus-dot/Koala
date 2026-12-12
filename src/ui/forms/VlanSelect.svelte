<script lang="ts">
  import type { Vlan } from '../../model/types';
  import { FIBERS, fiberOf } from '../fibres';
  import { vlanLabel } from './helpers';

  /**
   * Choix d'un VLAN du plan. Jusqu'à 8 VLAN : pastilles (boutons radio) aux couleurs des brins, flèches du
   * clavier comprises ; au-delà, ou si la valeur n'est pas dans le plan : liste déroulante. Une valeur absente
   * du plan reste affichée (la validation la signale).
   */
  let { value = $bindable(), vlans, label, describedby, id }:
    { value: number; vlans: Vlan[]; label?: string; describedby?: string; id?: string } = $props();
  const name = $props.id();
  const list = $derived(vlans.filter((x) => !Number.isNaN(x.id)));
  const chips = $derived(list.length > 0 && list.length <= FIBERS.length && list.some((v) => v.id === value));
</script>

{#if chips}
  <!-- Nom : label (aria-label) ou le libellé du champ (« <id>-label ») ; l'id va au choix courant, que le libellé vise. -->
  <div class="vlan-radios" role="radiogroup" aria-label={label} aria-labelledby={label ? undefined : `${id}-label`} aria-describedby={describedby}>
    {#each list as v (v)}
      {@const fiber = fiberOf(vlans, v.id)}
      <label class="chip" data-vlan={v.id} style:--strand={fiber ? `var(--fiber-${fiber})` : null}>
        <input type="radio" id={value === v.id ? id : undefined} {name} value={v.id} checked={value === v.id} onchange={() => (value = v.id)} />
        <span class="dot" aria-hidden="true"></span>{vlanLabel(v)}
      </label>
    {/each}
  </div>
{:else}
  <select {id} data-vlan={value} aria-label={label} aria-describedby={describedby} bind:value>
    {#if !vlans.some((v) => v.id === value)}
      <option value={value}>{Number.isNaN(value) ? '?' : value ?? '?'} (absent du plan)</option>
    {/if}
    {#each list as v (v)}
      <option value={v.id}>{vlanLabel(v)}</option>
    {/each}
  </select>
{/if}

<style>
  .vlan-radios { display: flex; flex-wrap: wrap; gap: 0.35rem; }
</style>
