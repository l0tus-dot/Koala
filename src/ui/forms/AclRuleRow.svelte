<script lang="ts">
  import Field from './Field.svelte';
  import type { Acl, AclRule, Project } from '../../model/types';
  import type { Alert } from '../../validation/types';
  import AclAddrField from './AclAddrField.svelte';
  import AclPortField from './AclPortField.svelte';
  import FieldAlerts from './FieldAlerts.svelte';
  import { describedBy } from './helpers';

  /**
   * Une règle d'ACL, compacte : en-tête « Règle N » avec ↑ ↓ ✕, puis deux colonnes
   * (Action | Protocole, Source | Destination, Port | Remarque) ; protocole, destination et port en étendue seulement.
   * lit : elle décide du paquet essayé (AclTester).
   */
  let { acl, rule, k, project, list, lit = false, onmove, onremove }: {
    acl: Acl; rule: AclRule; k: number; project: Project; list: Alert[]; lit?: boolean;
    onmove: (k: number, delta: -1 | 1) => void; onremove: (k: number) => void;
  } = $props();
  const uid = $props.id();
  const n = $derived(k + 1);
  const desc = $derived(describedBy(list, `${uid}-alerts`));
  const extended = $derived(acl.type === 'extended');

  /** En ip ou icmp, pas de port : il est vidé. */
  function pickProtocol(value: string) {
    if (value !== 'ip' && value !== 'tcp' && value !== 'udp' && value !== 'icmp') return;
    rule.protocol = value;
    if (value === 'ip' || value === 'icmp') rule.port = null;
  }

  function pickAction(value: string) {
    if (value === 'permit' || value === 'deny') rule.action = value;
  }
</script>

<div class="entry rule" class:lit class:deny={rule.action === 'deny'}>
  <div class="head">
    <span class="title">Règle {n}</span>
    <span class="tools">
      <button type="button" class="icon-btn" data-move="up" disabled={k === 0} aria-label="Monter la règle {n}"
        title="Monter la règle {n}" onclick={() => onmove(k, -1)}>↑</button>
      <button type="button" class="icon-btn" data-move="down" disabled={k === acl.rules.length - 1} aria-label="Descendre la règle {n}"
        title="Descendre la règle {n}" onclick={() => onmove(k, 1)}>↓</button>
      <button type="button" class="icon-btn remove" aria-label="Retirer la règle {n}" title="Retirer la règle {n}" onclick={() => onremove(k)}>✕</button>
    </span>
  </div>
  <Field label="Action" say="">
    {#snippet children(id)}
    <select class="w-name" {id} aria-label="Action de la règle {n}" aria-describedby={desc} value={rule.action} onchange={(e) => pickAction(e.currentTarget.value)}>
      <option value="permit">permit (autoriser)</option>
      <option value="deny">deny (refuser)</option>
    </select>
    {/snippet}
  </Field>
  {#if extended}
    <Field label="Protocole" say="le trafic">
      {#snippet children(id)}
      <select class="w-short" {id} aria-label="Protocole de la règle {n}" aria-describedby={desc} value={rule.protocol}
        onchange={(e) => pickProtocol(e.currentTarget.value)}>
        <option value="ip">ip (tout)</option>
        <option value="tcp">tcp</option>
        <option value="udp">udp</option>
        <option value="icmp">icmp (ping)</option>
      </select>
      {/snippet}
    </Field>
  {/if}
  <AclAddrField {rule} key="src" {n} {project} {desc} />
  {#if extended}
    <AclAddrField {rule} key="dst" {n} {project} {desc} />
    {#if rule.protocol === 'tcp' || rule.protocol === 'udp'}<AclPortField {rule} {n} {desc} />{/if}
  {/if}
  <Field label="Remarque">
    {#snippet children(id)}<input class="w-text" {id} type="text" aria-label="Remarque de la règle {n}" aria-describedby={desc}
      bind:value={rule.remark} maxlength="100" placeholder="facultative" />{/snippet}
  </Field>
  <FieldAlerts {list} id="{uid}-alerts" />
</div>

<style>
  .rule { grid-template-columns: 1fr 1fr; align-items: start; padding-top: 0.4rem; border-top: 1px dashed var(--border); }
  .lit { background: var(--ok-bg); box-shadow: inset 4px 0 var(--ok); padding-left: 0.6rem; }
  .lit.deny { background: var(--danger-bg); box-shadow: inset 4px 0 var(--danger); }
  .head { grid-column: 1 / -1; display: flex; align-items: center; justify-content: space-between; gap: 0.4rem; }
  .title { font-weight: 600; font-size: 0.85rem; }
  .tools { display: inline-flex; gap: 0.25rem; }
  /* Une colonne tant que deux ne laisseraient pas lire « permit (autoriser) » ni un réseau du plan en entier. */
  @container acl (max-width: 32rem) { .rule { grid-template-columns: 1fr; } }
</style>
