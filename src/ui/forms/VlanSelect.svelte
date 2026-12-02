<script lang="ts">
  import type { Vlan } from '../../model/types';
  import { vlanLabel } from './helpers';

  /** Liste les VLANs du plan ; une valeur absente du plan reste affichée (la validation la signale). */
  let { value = $bindable(), vlans, label, describedby, id }:
    { value: number; vlans: Vlan[]; label?: string; describedby?: string; id?: string } = $props();
</script>

<select {id} aria-label={label} aria-describedby={describedby} bind:value>
  {#if !vlans.some((v) => v.id === value)}
    <option value={value}>{Number.isNaN(value) ? '?' : value ?? '?'} (absent du plan)</option>
  {/if}
  {#each vlans.filter((x) => !Number.isNaN(x.id)) as v (v)}
    <option value={v.id}>{vlanLabel(v)}</option>
  {/each}
</select>
