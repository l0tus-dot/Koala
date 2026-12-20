<script lang="ts">
  import Field from './Field.svelte';
  import { aclTargets } from '../../generators/cisco-ios/acl';
  import type { AclBinding, Device, Project } from '../../model/types';
  import type { Alert } from '../../validation/types';
  import { fieldAlerts } from '../state.svelte';
  import FieldAlerts from './FieldAlerts.svelte';
  import { aclShortRef, describedBy, focusRow, ifaceVlan } from './helpers';

  /** Applications des ACL d'un routeur ou d'un 3560 : ACL, interface (physique, sous-interface ROAS, port routé ou « VlanN ») et sens. */
  let { d: r, project, all }: { d: Device; project: Project; all: Alert[] } = $props();
  const uid = $props.id();
  const acls = $derived(r.acls ?? []);
  const targets = $derived(aclTargets(project, r));
  let rows = $state<HTMLElement>();
  let addButton = $state<HTMLButtonElement>();

  function add() {
    if (!acls.length) return;
    if (!r.aclBindings) r.aclBindings = [];
    r.aclBindings.push({ aclId: acls[0].id, iface: targets[0] ?? '', direction: 'in' });
    focusRow(rows, r.aclBindings.length - 1);
  }

  function remove(j: number) {
    r.aclBindings?.splice(j, 1);
    if (r.aclBindings?.length === 0) delete r.aclBindings;
    focusRow(rows, j, addButton);
  }

  function pickDirection(b: AclBinding, value: string) {
    if (value === 'in' || value === 'out') b.direction = value;
  }
</script>

<div class="bindings" role="group" aria-labelledby="{uid}-title">
  <p class="sub-title" id="{uid}-title">Application sur les interfaces</p>
  <div bind:this={rows}>
    {#each r.aclBindings ?? [] as b, j (b)}
      {@const list = fieldAlerts(all, r.id, `aclBindings[${j}]`, true)}
      {@const desc = describedBy(list, `${uid}-${j}`)}
      {@const n = j + 1}
      <div class="entry">
        <Field label="ACL">
          {#snippet children(id)}
          <select class="w-name" {id} aria-label="ACL de l'application {n}" aria-describedby={desc} bind:value={b.aclId}>
            {#if !acls.some((a) => a.id === b.aclId)}<option value={b.aclId}>{b.aclId ? '(ACL supprimée)' : '(aucune ACL)'}</option>{/if}
            {#each acls as a (a.id)}<option value={a.id}>ACL {aclShortRef(a)}</option>{/each}
          </select>
          {/snippet}
        </Field>
        <Field label="Interface">
          {#snippet children(id)}
          <!-- SVI (Vlan10) ou sous-interface (Gi0/0.10) : détails du VLAN au survol. -->
          <select class="w-short" {id} data-vlan={ifaceVlan(b.iface)} aria-label="Interface de l'application {n}" aria-describedby={desc} bind:value={b.iface}>
            {#if !targets.includes(b.iface)}<option value={b.iface}>{b.iface || '(choisir)'}{b.iface ? ' (absente)' : ''}</option>{/if}
            {#each targets as t (t)}<option value={t}>{t}</option>{/each}
          </select>
          {/snippet}
        </Field>
        <Field label="Sens" help="aclDirection" helpLabel="Sens (application {n})">
          {#snippet children(id)}
          <select class="w-short" {id} aria-label="Sens de l'application {n}" aria-describedby={desc} value={b.direction}
            onchange={(e) => pickDirection(b, e.currentTarget.value)}>
            {#if b.direction === ''}<option value="">(choisir)</option>{/if}
            <option value="in">in (entrée)</option>
            <option value="out">out (sortie)</option>
          </select>
          {/snippet}
        </Field>
        <button type="button" class="small remove" aria-label="Retirer l'application {n}" onclick={() => remove(j)}>Retirer</button>
        <FieldAlerts {list} id="{uid}-{j}" />
      </div>
    {/each}
  </div>
  {#if acls.length}
    <div class="actions"><button type="button" class="add" bind:this={addButton} onclick={add}><span class="plus">+</span> Appliquer une ACL</button></div>
  {:else}
    <p class="hint">Crée d'abord une ACL pour l'appliquer sur une interface.</p>
  {/if}
</div>
