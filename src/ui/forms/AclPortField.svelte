<script lang="ts">
  import Field from './Field.svelte';
  import type { AclRule } from '../../model/types';

  /** Port de destination d'une règle tcp/udp : services courants (écrits en numéro) ou « Autre… » avec un champ numéro. */
  let { rule, n, desc }: { rule: AclRule; n: number; desc?: string } = $props();
  const PORTS = [
    { port: 80, label: 'HTTP (80)' }, { port: 443, label: 'HTTPS (443)' }, { port: 22, label: 'SSH (22)' },
    { port: 23, label: 'Telnet (23)' }, { port: 53, label: 'DNS (53)' }, { port: 21, label: 'FTP (21)' },
    { port: 25, label: 'SMTP (25)' },
  ];
  /** « Autre… » : d'emblée pour un port chargé hors de la liste ; une fois choisi, le champ numéro reste affiché, même vide ou sur 80. */
  const loadedOther = () => rule.port !== null && rule.port !== undefined && !PORTS.some((p) => p.port === rule.port);
  let other = $state(loadedOther());
  const choice = $derived(other ? 'other'
    : rule.port === null || rule.port === undefined ? ''
    : PORTS.some((p) => p.port === rule.port) ? String(rule.port) : 'other');

  function pick(value: string) {
    other = value === 'other';
    if (value === '') rule.port = null;
    else if (!other) rule.port = Number(value);
    // Pas encore de numéro : 0 (invalide, signalé), car null voudrait dire « tous les ports ».
    else rule.port ??= 0;
  }
</script>

<div class="stack">
<Field label="Port de destination" say="sur le port">
  {#snippet children(id)}
  <select class="w-short" {id} aria-label="Port de destination de la règle {n}" aria-describedby={desc} value={choice} onchange={(e) => pick(e.currentTarget.value)}>
    <option value="">tous</option>
    {#each PORTS as p (p.port)}<option value={String(p.port)}>{p.label}</option>{/each}
    <option value="other">Autre…</option>
  </select>
  {/snippet}
</Field>
{#if choice === 'other'}
  <Field label="Numéro de port">
    {#snippet children(id)}<input class="w-num" {id} type="number" min="1" max="65535" aria-label="Numéro de port de la règle {n}"
      aria-describedby={desc} value={rule.port || ''}
      oninput={(e) => (rule.port = Number(e.currentTarget.value))} placeholder="8080" />{/snippet}
  </Field>
{/if}
</div>
