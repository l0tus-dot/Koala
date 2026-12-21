<script lang="ts">
  import Field from './Field.svelte';
  import Section from './Section.svelte';
  import type { Project, RouterDevice } from '../../model/types';
  import type { Alert } from '../../validation/types';
  import { fieldAlerts } from '../state.svelte';
  import { followPort, removeRoutedRow, renameRoutedRow } from '../ports';
  import FieldAlerts from './FieldAlerts.svelte';
  import { describedBy, firstFreeIface, focusRow, roomFor } from './helpers';
  import IfaceSelect from './IfaceSelect.svelte';
  import IfaceFields from './IfaceFields.svelte';

  let { r, project, all }: { r: RouterDevice; project: Project; all: Alert[] } = $props();
  const uid = $props.id();
  let rows = $state<HTMLElement>();
  let addButton = $state<HTMLButtonElement>();

  function add() {
    if (!roomFor(r.interfaces)) return;
    const iface = firstFreeIface(r.model, [...r.interfaces.map((x) => x.iface), r.roas?.iface]);
    r.interfaces.push({ iface, ip: '', description: '' });
    focusRow(rows, r.interfaces.length - 1);
  }

  function remove(i: number) {
    removeRoutedRow(r, i);
    focusRow(rows, i, addButton);
  }
</script>

<Section key="interfaces">
<fieldset>
  <legend class="visually-hidden">Interfaces</legend>
  <div class="same-rows" bind:this={rows}>
    {#each r.interfaces as x, i (x)}
      {@const list = fieldAlerts(all, r.id, `interfaces[${i}]`, true)}
      {@const desc = describedBy(list, `${uid}-${i}`)}
      <div class="entry">
        <Field label="Interface">
          {#snippet children(id)}<IfaceSelect {id} bind:value={() => x.iface, (v) => { followPort(project, r, x, v); renameRoutedRow(r, i, v); }} model={r.model} label="Interface {i + 1}" describedby={desc} />{/snippet}
        </Field>
        <IfaceFields {x} of="de l'interface {i + 1}" to="à l'interface {i + 1}" {project} selfId={r.id} describedby={desc} nat example="10.0.0.1/30" />
        <button type="button" class="small remove" aria-label="Retirer l'interface {i + 1}" onclick={() => remove(i)}>Retirer</button>
        <FieldAlerts {list} id="{uid}-{i}" />
      </div>
    {/each}
  </div>
  <div class="actions"><button type="button" class="add" bind:this={addButton} onclick={add}><span class="plus">+</span> Interface</button></div>
</fieldset>
</Section>
