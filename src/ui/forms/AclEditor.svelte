<script lang="ts">
  import { tick } from 'svelte';
  import Field from './Field.svelte';
  import { newAclRule } from '../../model/factories';
  import type { Acl, Project } from '../../model/types';
  import type { Alert } from '../../validation/types';
  import { fieldAlerts } from '../state.svelte';
  import AclRuleRow from './AclRuleRow.svelte';
  import FieldAlerts from './FieldAlerts.svelte';
  import { aclShortRef, describedBy, focusRow } from './helpers';

  /** Une ACL : identification, type (routeur seulement), règles dans l'ordre de lecture. */
  let { acl, i, deviceId, project, all, typed, onremove }: {
    acl: Acl; i: number; deviceId: string; project: Project; all: Alert[]; typed: boolean; onremove: () => void;
  } = $props();
  const uid = $props.id();
  const ref = $derived(aclShortRef(acl));
  const list = $derived(['', '.type', '.number', '.name'].flatMap((f) => fieldAlerts(all, deviceId, `acls[${i}]${f}`)));
  const desc = $derived(describedBy(list, `${uid}-alerts`));
  /** Règles passées d'étendue à standard : protocole, destination et port sont gardés mais ignorés. */
  const ignored = $derived(acl.type === 'standard' && typed
    && acl.rules.some((r) => r.protocol !== 'ip' || r.dst.kind !== 'any' || (r.port !== null && r.port !== undefined)));
  let rows = $state<HTMLElement>();
  let addButton = $state<HTMLButtonElement>();

  function addRule() {
    acl.rules.push(newAclRule());
    focusRow(rows, acl.rules.length - 1);
  }

  function removeRule(k: number) {
    acl.rules.splice(k, 1);
    focusRow(rows, k, addButton);
  }

  /** Échange deux règles ; le focus reste sur le même bouton de la règle déplacée (ou l'autre s'il est désactivé). */
  async function move(k: number, delta: -1 | 1) {
    const j = k + delta;
    if (j < 0 || j >= acl.rules.length) return;
    const a = acl.rules[k];
    acl.rules[k] = acl.rules[j];
    acl.rules[j] = a;
    await tick();
    const row = rows?.querySelectorAll<HTMLElement>(':scope > .entry')[j];
    const same = row?.querySelector<HTMLButtonElement>(`button[data-move="${delta < 0 ? 'up' : 'down'}"]`);
    const other = row?.querySelector<HTMLButtonElement>(`button[data-move="${delta < 0 ? 'down' : 'up'}"]`);
    (same && !same.disabled ? same : other)?.focus();
  }

  function pickType(value: string) {
    if (value === 'standard' || value === 'extended') acl.type = value;
  }

  function pickNaming(value: string) {
    if (value === 'numbered' || value === 'named') acl.naming = value;
  }
</script>

<div class="entry acl" role="group" aria-label="ACL {ref}">
  <p class="acl-title">ACL {ref}</p>
  <Field label="Identification">
    {#snippet children(id)}
    <select {id} aria-describedby={desc} value={acl.naming} onchange={(e) => pickNaming(e.currentTarget.value)}>
      <option value="numbered">numérotée</option>
      <option value="named">nommée</option>
    </select>
    {/snippet}
  </Field>
  {#if acl.naming === 'named'}
    <Field label="Nom">
      {#snippet children(id)}<input {id} type="text" aria-describedby={desc} bind:value={acl.name} placeholder="ADMIN" />{/snippet}
    </Field>
  {:else}
    <Field label="Numéro">
      {#snippet children(id)}<input {id} type="number" min={acl.type === 'extended' ? 100 : 1} max={acl.type === 'extended' ? 199 : 99}
        aria-describedby={desc} bind:value={acl.number} />{/snippet}
    </Field>
  {/if}
  {#if typed}
    <Field label="Type" help="aclType" helpLabel="Type (ACL {ref})">
      {#snippet children(id)}
      <select {id} aria-describedby={desc} value={acl.type} onchange={(e) => pickType(e.currentTarget.value)}>
        <option value="standard">standard (source seule)</option>
        <option value="extended">étendue</option>
      </select>
      {/snippet}
    </Field>
  {/if}
  <button type="button" onclick={onremove}>Supprimer l'ACL {ref}</button>
  <FieldAlerts {list} id="{uid}-alerts" />
  {#if ignored}<p class="hint wide">En standard, seule la source compte.</p>{/if}
  <div class="rules" bind:this={rows}>
    {#each acl.rules as rule, k (rule)}
      <AclRuleRow {acl} {rule} {k} {project} list={fieldAlerts(all, deviceId, `acls[${i}].rules[${k}]`, true)}
        onmove={move} onremove={removeRule} />
    {/each}
  </div>
  <div class="actions wide"><button type="button" bind:this={addButton} onclick={addRule}>+ Règle</button></div>
</div>

<style>
  .acl { margin: 0.5rem 0; padding: 0.4rem 0.6rem; border: 1px solid var(--border); border-radius: 6px; }
  .acl-title { grid-column: 1 / -1; margin: 0; font-weight: 600; font-size: 0.9rem; }
  .rules, .wide { grid-column: 1 / -1; }
</style>
