<script lang="ts">
  import Field from './Field.svelte';
  import Section from './Section.svelte';
  import { portExample } from '../../catalog/models';
  import { expandPortSpec } from '../../catalog/ports';
  import type { Project, SwitchDevice } from '../../model/types';
  import type { Alert } from '../../validation/types';
  import { fieldAlerts } from '../state.svelte';
  import FieldAlerts from './FieldAlerts.svelte';
  import { describedBy, focusRow, roomFor } from './helpers';
  import { localError } from './local-error.svelte';
  import VlanSelect from './VlanSelect.svelte';
  import { fiberOf } from '../fibres';
  import { defaultAccessVlan } from '../ports';

  let { sw, project, all }: { sw: SwitchDevice; project: Project; all: Alert[] } = $props();
  const uid = $props.id();
  const example = $derived(portExample(sw.model));
  let rows = $state<HTMLElement>();
  let addButton = $state<HTMLButtonElement>();
  /** Saisie de ports illisible : signalée à la sortie du champ, comme les alertes. */
  const portsError = localError();

  function add() {
    if (!roomFor(sw.access)) return;
    sw.access.push({ ports: '', vlanId: defaultAccessVlan(project, sw) });
    focusRow(rows, sw.access.length - 1);
  }

  function remove(i: number) {
    sw.access.splice(i, 1);
    focusRow(rows, i, addButton);
  }
</script>

<Section key="access">
<fieldset>
  <legend class="visually-hidden">Ports d'accès</legend>
  <div class="same-rows one-head" bind:this={rows}>
    {#each sw.access as a, i (a)}
      {@const list = fieldAlerts(all, sw.id, `access[${i}]`, true)}
      {@const unreadable = !!a.ports && !expandPortSpec(a.ports)}
      {@const bad = portsError.visible(unreadable, a)}
      {@const desc = [bad ? `${uid}-p${i}` : undefined, describedBy(list, `${uid}-${i}`)].filter(Boolean).join(' ') || undefined}
      {@const fiber = fiberOf(project.vlans, a.vlanId)}
      <div class="entry strand-row" style:--strand={fiber ? `var(--fiber-${fiber})` : null}>
        <Field label="Ports" help="accessPortsSpec" helpLabel="Ports (ligne {i + 1})">
          {#snippet children(id)}<input class="w-name" {id} type="text" spellcheck="false" autocapitalize="off" aria-label="Ports d'accès {i + 1}" aria-describedby={desc} aria-invalid={bad}
            onfocusin={() => portsError.focusin(unreadable, a)} onfocusout={() => portsError.focusout(a)}
            bind:value={a.ports} placeholder={example[0]} />{/snippet}
        </Field>
        <button type="button" class="small remove" aria-label="Retirer les ports d'accès {i + 1}" onclick={() => remove(i)}>Retirer</button>
        <Field label="VLAN">
          {#snippet children(id)}<VlanSelect {id} bind:value={a.vlanId} vlans={project.vlans} label="VLAN des ports d'accès {i + 1}" describedby={desc} />{/snippet}
        </Field>
        {#if bad}
          <p class="field-err" id="{uid}-p{i}">Saisie illisible : écris par exemple {example[0]} ou {example[1]}.</p>
        {/if}
        <FieldAlerts {list} id="{uid}-{i}" />
      </div>
    {/each}
  </div>
  <div class="actions"><button type="button" class="add" bind:this={addButton} onclick={add}><span class="plus">+</span> Ports d'accès</button></div>
</fieldset>
</Section>

<style>
  /* Brin du VLAN choisi, le même que sur les ports et dans la configuration générée. */
  .strand-row { box-shadow: inset 4px 0 0 var(--strand, transparent); padding-left: 0.7rem; }
</style>
