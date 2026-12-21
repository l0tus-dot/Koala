<script lang="ts">
  import type { HelpKey } from '../help';
  import HelpTip from '../HelpTip.svelte';
  import type { Vlan } from '../../model/types';
  import { addSorted, vlanLabel } from './helpers';
  import { fiberOf } from '../fibres';

  /** ids est modifié sur place (tableau réactif de l'équipement) ; onremove est appelé après un décochage, onadd après un cochage ;
   * also : autres listes (trunks choisis ensemble) qui suivent chaque changement ; un VLAN est coché s'il est dans toutes ;
   * native : VLAN natif qui passe de toute façon : montré coché et verrouillé ; il se change dans « VLAN natif ». */
  let { ids, also = [], vlans, legend, onremove, onadd, describedby, help, native }:
    { ids: number[]; also?: number[][]; vlans: Vlan[]; legend: string; onremove?: (id: number) => void; onadd?: (id: number) => void; describedby?: string; help?: HelpKey; native?: number } = $props();

  const lists = $derived([ids, ...also]);
  const orphans = $derived([...new Set(lists.flat())].filter((id) => !vlans.some((v) => v.id === id)));

  function toggle(id: number, on: boolean) {
    for (const list of lists) {
      const i = list.findIndex((x) => Object.is(x, id));
      if (on) addSorted(list, id);
      else if (i >= 0) list.splice(i, 1);
    }
    if (on) onadd?.(id);
    else onremove?.(id);
  }
</script>

<fieldset class="vlan-checks" aria-describedby={describedby}>
  <legend>{legend}</legend>
  <div class="checks">
    {#if help}<HelpTip {help} label={legend} />{/if}
    {#each vlans.filter((x) => !Number.isNaN(x.id)) as v (v)}
      {@const fiber = fiberOf(vlans, v.id)}
      <label class="chip" data-vlan={v.id} style:--strand={fiber ? `var(--fiber-${fiber})` : null}><input type="checkbox" checked={v.id === native || lists.every((l) => l.includes(v.id))} disabled={v.id === native}
        onchange={(e) => toggle(v.id, e.currentTarget.checked)} /><span class="dot" aria-hidden="true"></span>{vlanLabel(v)}{v.id === native ? ' (natif)' : ''}</label>
    {/each}
    {#each orphans as id (String(id))}
      <label class="chip"><input type="checkbox" checked onchange={() => toggle(id, false)} /><span class="dot" aria-hidden="true"></span>{Number.isNaN(id) ? 'numéro illisible (décoche-le)' : `${id} (absent du plan)`}</label>
    {/each}
    {#if vlans.length === 0 && orphans.length === 0}
      <span class="hint">Aucun VLAN dans le plan.</span>
    {/if}
  </div>
</fieldset>

<style>
  .vlan-checks { grid-column: 1 / -1; margin: 0; padding: 0.3rem 0.6rem; }
  .vlan-checks legend { font-weight: 400; font-size: 0.85rem; }
  .vlan-checks .checks { gap: 0.35rem; margin-block: 0; }
</style>
