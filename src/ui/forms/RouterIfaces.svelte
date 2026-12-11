<script lang="ts">
  import Field from './Field.svelte';
  import Section from './Section.svelte';
  import type { Project, RouterDevice, RouterIface } from '../../model/types';
  import type { Alert } from '../../validation/types';
  import { fieldAlerts } from '../state.svelte';
  import FieldAlerts from './FieldAlerts.svelte';
  import { describedBy, firstFreeIface, focusRow } from './helpers';
  import IfaceSelect from './IfaceSelect.svelte';
  import LinkPicker from './LinkPicker.svelte';

  let { r, project, all }: { r: RouterDevice; project: Project; all: Alert[] } = $props();
  const uid = $props.id();
  let rows = $state<HTMLElement>();
  let addButton = $state<HTMLButtonElement>();

  function add() {
    const iface = firstFreeIface(r.model, [...r.interfaces.map((x) => x.iface), r.roas?.iface]);
    r.interfaces.push({ iface, ip: '', description: '' });
    focusRow(rows, r.interfaces.length - 1);
  }

  /** « aucun » retire la clé nat de l'interface. */
  function pickNat(x: RouterIface, value: string) {
    if (value === 'inside' || value === 'outside') x.nat = value;
    else delete x.nat;
  }

  function remove(i: number) {
    r.interfaces.splice(i, 1);
    focusRow(rows, i, addButton);
  }
</script>

<Section key="interfaces" title="Interfaces">
<fieldset>
  <legend class="visually-hidden">Interfaces</legend>
  <div bind:this={rows}>
    {#each r.interfaces as x, i (x)}
      {@const list = fieldAlerts(all, r.id, `interfaces[${i}]`, true)}
      {@const desc = describedBy(list, `${uid}-${i}`)}
      <div class="entry">
        <Field label="Interface">
          {#snippet children(id)}<IfaceSelect {id} bind:value={x.iface} model={r.model} label="Interface {i + 1}" describedby={desc} />{/snippet}
        </Field>
        <Field label="IP/CIDR">
          {#snippet children(id)}<input {id} type="text" spellcheck="false" autocapitalize="off" aria-label="IP/CIDR de l'interface {i + 1}" aria-describedby={desc} bind:value={x.ip} placeholder="10.0.0.1/30" />{/snippet}
        </Field>
        <Field label="Description">
          {#snippet children(id)}<input {id} type="text" aria-label="Description de l'interface {i + 1}" bind:value={x.description} />{/snippet}
        </Field>
        <Field label="NAT" help="natRole" helpLabel="NAT (interface {i + 1})">
          {#snippet children(id)}
          <select {id} aria-label="Rôle NAT de l'interface {i + 1}" aria-describedby={desc} value={x.nat ?? ''}
            onchange={(e) => pickNat(x, e.currentTarget.value)}>
            <option value="">aucun</option>
            <option value="inside">inside (LAN)</option>
            <option value="outside">outside (FAI)</option>
          </select>
          {/snippet}
        </Field>
        <LinkPicker owner={x} {project} selfId={r.id} what="à l'interface {i + 1}" />
        <button type="button" class="row-remove" aria-label="Retirer l'interface {i + 1}" onclick={() => remove(i)}>Retirer</button>
        <FieldAlerts {list} id="{uid}-{i}" />
      </div>
    {/each}
  </div>
  <div class="actions"><button type="button" class="add" bind:this={addButton} onclick={add}>+ Interface</button></div>
</fieldset>
</Section>
