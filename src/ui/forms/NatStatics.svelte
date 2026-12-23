<script lang="ts">
  import HelpTip from '../HelpTip.svelte';
  import Field from './Field.svelte';
  import type { NatConfig, NatStatic, RouterDevice } from '../../model/types';
  import type { Alert } from '../../validation/types';
  import { fieldAlerts } from '../state.svelte';
  import FieldAlerts from './FieldAlerts.svelte';
  import { describedBy, focusRow } from './helpers';

  let { r, nat, all }: { r: RouterDevice; nat: NatConfig; all: Alert[] } = $props();
  const uid = $props.id();
  let rows = $state<HTMLElement>();
  let addButton = $state<HTMLButtonElement>();
  /** Adresse (sans le préfixe) de la première interface outside : IP publique proposée. */
  const outsideIp = $derived(r.interfaces.find((x) => x.nat === 'outside')?.ip.split('/')[0].trim() ?? '');

  function add() {
    nat.statics.push({ protocol: 'tcp', localIp: '', localPort: null, publicIp: outsideIp, publicPort: null });
    focusRow(rows, nat.statics.length - 1);
  }

  function remove(i: number) {
    nat.statics.splice(i, 1);
    focusRow(rows, i, addButton);
  }

  /** En IP, pas de ports : ils sont vidés. */
  function pickProtocol(s: NatStatic, value: string) {
    if (value !== 'ip' && value !== 'tcp' && value !== 'udp') return;
    s.protocol = value;
    if (value === 'ip') {
      s.localPort = null;
      s.publicPort = null;
    }
  }
</script>

<div class="statics" role="group" aria-label="NAT statiques">
  <p class="statics-title">NAT statiques <HelpTip help="natStatic" label="NAT statiques" /></p>
  <div bind:this={rows}>
    {#each nat.statics as s, i (s)}
      {@const list = fieldAlerts(all, r.id, `nat.statics[${i}]`, true)}
      {@const desc = describedBy(list, `${uid}-${i}`)}
      {@const n = i + 1}
      <div class="entry">
        <Field label="Protocole">
          {#snippet children(id)}
          <select class="w-short" {id} aria-label="Protocole du NAT statique {n}" aria-describedby={desc} value={s.protocol}
            onchange={(e) => pickProtocol(s, e.currentTarget.value)}>
            <option value="ip">IP</option>
            <option value="tcp">TCP</option>
            <option value="udp">UDP</option>
          </select>
          {/snippet}
        </Field>
        <Field label="IP locale">
          {#snippet children(id)}<input class="w-ip" {id} type="text" spellcheck="false" autocapitalize="off" aria-label="IP locale du NAT statique {n}" aria-describedby={desc}
            list="machines" bind:value={s.localIp} placeholder="172.16.0.200" />{/snippet}
        </Field>
        {#if s.protocol !== 'ip'}
          <Field label="Port local">
            {#snippet children(id)}<input class="w-num" {id} type="number" min="1" max="65535" aria-label="Port local du NAT statique {n}"
              aria-describedby={desc} bind:value={s.localPort} placeholder="80" />{/snippet}
          </Field>
        {/if}
        <Field label="IP publique">
          {#snippet children(id)}<input class="w-ip" {id} type="text" spellcheck="false" autocapitalize="off" aria-label="IP publique du NAT statique {n}" aria-describedby={desc}
            bind:value={s.publicIp} placeholder="203.0.113.2" />{/snippet}
        </Field>
        {#if s.protocol !== 'ip'}
          <Field label="Port public">
            {#snippet children(id)}<input class="w-num" {id} type="number" min="1" max="65535" aria-label="Port public du NAT statique {n}"
              aria-describedby={desc} bind:value={s.publicPort} placeholder="80" />{/snippet}
          </Field>
        {/if}
        <button type="button" class="small remove" aria-label="Retirer le NAT statique {n}" onclick={() => remove(i)}>Retirer</button>
        <FieldAlerts {list} id="{uid}-{i}" />
      </div>
    {/each}
  </div>
  <div class="actions"><button type="button" class="add" bind:this={addButton} onclick={add}><span class="plus">+</span> NAT statique</button></div>
</div>

<style>
  .statics-title { display: flex; align-items: center; gap: 0.3rem; margin: 0.6rem 0 0.2rem; font-weight: 600; font-size: 0.9rem; }
</style>
