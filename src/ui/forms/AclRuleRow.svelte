<script lang="ts">
  import Field from './Field.svelte';
  import type { Acl, AclRule, Project } from '../../model/types';
  import type { Alert } from '../../validation/types';
  import AclAddrField from './AclAddrField.svelte';
  import AclPortField from './AclPortField.svelte';
  import FieldAlerts from './FieldAlerts.svelte';
  import { describedBy } from './helpers';

  /** Une règle d'ACL ; protocole, destination et port seulement pour une ACL étendue. */
  let { acl, rule, k, project, list, onmove, onremove }: {
    acl: Acl; rule: AclRule; k: number; project: Project; list: Alert[];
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

<div class="entry rule">
  <p class="rule-title">Règle {n}</p>
  <Field label="Action">
    {#snippet children(id)}
    <select {id} aria-label="Action de la règle {n}" aria-describedby={desc} value={rule.action} onchange={(e) => pickAction(e.currentTarget.value)}>
      <option value="permit">permit (autoriser)</option>
      <option value="deny">deny (refuser)</option>
    </select>
    {/snippet}
  </Field>
  {#if extended}
    <Field label="Protocole">
      {#snippet children(id)}
      <select {id} aria-label="Protocole de la règle {n}" aria-describedby={desc} value={rule.protocol}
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
    {#snippet children(id)}<input {id} type="text" aria-label="Remarque de la règle {n}" aria-describedby={desc}
      bind:value={rule.remark} placeholder="facultative" />{/snippet}
  </Field>
  <div class="moves">
    <button type="button" data-move="up" disabled={k === 0} onclick={() => onmove(k, -1)}>Monter la règle {n}</button>
    <button type="button" data-move="down" disabled={k === acl.rules.length - 1} onclick={() => onmove(k, 1)}>Descendre la règle {n}</button>
    <button type="button" onclick={() => onremove(k)}>Retirer la règle {n}</button>
  </div>
  <FieldAlerts {list} id="{uid}-alerts" />
</div>

<style>
  .rule { padding-top: 0.4rem; border-top: 1px dashed var(--border); }
  .rule-title { grid-column: 1 / -1; margin: 0; font-weight: 600; font-size: 0.85rem; }
  .moves { grid-column: 1 / -1; display: flex; flex-wrap: wrap; gap: 0.4rem; }
</style>
