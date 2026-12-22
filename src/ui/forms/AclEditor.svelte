<script lang="ts">
  import { tick, untrack } from 'svelte';
  import Field from './Field.svelte';
  import { ruleText } from '../../generators/cisco-ios/acl';
  import { newAclRule } from '../../model/factories';
  import type { Acl, Project } from '../../model/types';
  import { decide } from '../../validation/acl-match';
  import type { Alert } from '../../validation/types';
  import { fieldAlerts } from '../state.svelte';
  import AclRuleRow from './AclRuleRow.svelte';
  import AclTester, { packetOf, readPacket } from './AclTester.svelte';
  import FieldAlerts from './FieldAlerts.svelte';
  import { aclShortRef, changeAclNaming, changeAclType, describedBy, focusRow } from './helpers';

  /**
   * Une ACL : en-tête « ACL N » avec ✕, identification et type (routeur seulement) sur une ligne,
   * puis les règles dans l'ordre de lecture. siblings : toutes les ACL de l'équipement ; reserved : numéros pris
   * ailleurs (ACL du NAT) ; tous deux servent à la renumérotation.
   */
  let { acl, i, deviceId, siblings, reserved, project, all, typed, onremove }: {
    acl: Acl; i: number; deviceId: string; siblings: Acl[]; reserved: number[]; project: Project; all: Alert[]; typed: boolean;
    onremove: () => void;
  } = $props();
  const uid = $props.id();
  const ref = $derived(aclShortRef(acl));
  const list = $derived(['', '.type', '.number', '.name'].flatMap((f) => fieldAlerts(all, deviceId, `acls[${i}]${f}`)));
  const desc = $derived(describedBy(list, `${uid}-alerts`));
  /** Règles passées d'étendue à standard : protocole, destination et port sont gardés mais ignorés. */
  const ignored = $derived(acl.type === 'standard' && typed
    && acl.rules.some((r) => r.protocol !== 'ip' || r.dst.kind !== 'any' || (r.port !== null && r.port !== undefined)));
  /** Paquet essayé sur l'ACL, et la règle qui en décide. */
  let packet = $state(untrack(() => packetOf(deviceId, acl.id)));
  const read = $derived(readPacket(acl, packet));
  const verdict = $derived(packet.open && typeof read !== 'string' ? decide(acl, read) : null);
  let rows = $state<HTMLElement>();
  let addButton = $state<HTMLButtonElement>();
  /** Focus d'une ligne de règle : son premier champ (pas les boutons ↑ ↓ ✕ de l'en-tête). */
  const FIELDS = 'input, select';

  function addRule() {
    acl.rules.push(newAclRule());
    focusRow(rows, acl.rules.length - 1, undefined, FIELDS);
  }

  function removeRule(k: number) {
    acl.rules.splice(k, 1);
    focusRow(rows, k, addButton, FIELDS);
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
    if (value === 'standard' || value === 'extended') changeAclType(acl, value, siblings, reserved);
  }

  function pickNaming(value: string) {
    if (value === 'numbered' || value === 'named') changeAclNaming(acl, value, siblings, reserved);
  }
</script>

<div class="entry acl" role="group" aria-label="ACL {ref}">
  <div class="head">
    <span class="title">ACL {ref}</span>
    <button type="button" class="icon-btn remove" aria-label="Supprimer l'ACL {ref}" title="Supprimer l'ACL {ref}" onclick={onremove}>✕</button>
  </div>
  <div class="ident">
    <Field label="Identification">
      {#snippet children(id)}
      <select class="w-short" {id} aria-describedby={desc} value={acl.naming} onchange={(e) => pickNaming(e.currentTarget.value)}>
        <option value="numbered">numérotée</option>
        <option value="named">nommée</option>
      </select>
      {/snippet}
    </Field>
    {#if acl.naming === 'named'}
      <Field label="Nom">
        {#snippet children(id)}<input class="w-name" {id} type="text" spellcheck="false" autocapitalize="off" aria-describedby={desc} bind:value={acl.name} placeholder="ADMIN" />{/snippet}
      </Field>
    {:else}
      <Field label="Numéro">
        {#snippet children(id)}<input class="w-num" {id} type="number" min={acl.type === 'extended' ? 100 : 1} max={acl.type === 'standard' ? 99 : 199}
          aria-describedby={desc} bind:value={acl.number} />{/snippet}
      </Field>
    {/if}
    {#if typed}
      <Field label="Type" help="aclType" helpLabel="Type (ACL {ref})">
        {#snippet children(id)}
        <select class="w-name" {id} aria-describedby={desc} value={acl.type} onchange={(e) => pickType(e.currentTarget.value)}>
          {#if acl.type === ''}<option value="" disabled>illisible : choisis</option>{/if}
          <option value="standard">standard (source seule)</option>
          <option value="extended">étendue</option>
        </select>
        {/snippet}
      </Field>
    {/if}
  </div>
  <FieldAlerts {list} id="{uid}-alerts" />
  {#if !typed && acl.type !== 'standard'}
    <div class="actions"><button type="button" class="quiet" onclick={() => pickType('standard')}>Convertir en ACL standard</button></div>
  {/if}
  {#if ignored}<p class="hint">En standard, seule la source compte.</p>{/if}
  <div class="rules" bind:this={rows}>
    {#each acl.rules as rule, k (rule)}
      <AclRuleRow {acl} {rule} {k} {project} list={fieldAlerts(all, deviceId, `acls[${i}].rules[${k}]`, true)}
        lit={verdict?.kind === 'rule' && verdict.k === k} onmove={move} onremove={removeRule} />
    {/each}
  </div>
  {#if packet.open && acl.type !== '' && acl.rules.some((r) => ruleText(acl, r) !== null)}<p class="hint end" class:lit={verdict?.kind === 'end'}>Fin de l’ACL : tout le reste est refusé (règle invisible).</p>{/if}
  <div class="actions"><button type="button" class="add" bind:this={addButton} onclick={addRule}><span class="plus">+</span> Règle</button></div>
  <AclTester {acl} bind:form={packet} missing={typeof read === 'string' ? read : null} {verdict} />
</div>

<style>
  .acl { display: block; container: acl / inline-size; margin: 0.5rem 0; padding: 0.4rem 0.6rem; border: 1px solid var(--border); border-radius: 6px; }
  .head { display: flex; align-items: center; justify-content: space-between; gap: 0.4rem; }
  .title { font-weight: 600; font-size: 0.9rem; }
  .end { padding: 0.2rem 0.5rem; border-left: 4px solid transparent; }
  .end.lit { border-left-color: var(--danger); background: var(--danger-bg); color: var(--danger); }
  /* Autant de colonnes que la largeur le permet (3 au plus) : « standard (source seule) » reste lisible en entier. */
  .ident { display: grid; grid-template-columns: repeat(auto-fit, minmax(min(13rem, 100%), 1fr)); gap: 0.4rem 0.6rem; align-items: end; margin: 0.3rem 0; }
</style>
