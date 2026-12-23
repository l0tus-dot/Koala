<script lang="ts">
  import { strandOf } from '../fibres';
  import Field from './Field.svelte';
  import type { AclRule, Project } from '../../model/types';
  import { vlanLabel } from './helpers';

  /**
   * Source ou destination d'une règle : any, hôte (IP) ou réseau, choisi parmi les réseaux du plan
   * ou saisi librement (« Autre réseau… »).
   */
  let { rule, key, n, project, desc }:
    { rule: AclRule; key: 'src' | 'dst'; n: number; project: Project; desc?: string } = $props();
  const text = $derived(key === 'src' ? 'source' : 'destination');
  const addr = $derived(rule[key]);
  const nets = $derived(project.vlans.filter((v) => v.network.trim())
    .map((v) => ({ vlan: v.id, cidr: v.network.trim(), label: `${vlanLabel(v)} (${v.network.trim()})` })));
  /**
   * Saisie libre (« Autre réseau… ») : d'emblée pour un réseau chargé hors du plan ; une fois choisie, elle reste
   * affichée pendant la frappe, même si la valeur tape un réseau du plan.
   */
  const loadedOther = () => addr.kind === 'net' && !nets.some((x) => x.cidr === addr.cidr);
  let other = $state(loadedOther());
  const choice = $derived(addr.kind === 'net' && !other && nets.some((x) => x.cidr === addr.cidr) ? addr.cidr : 'other');

  function pickKind(value: string) {
    other = false;
    if (value === 'host') rule[key] = { kind: 'host', ip: '' };
    else if (value === 'net') {
      other = nets.length === 0;
      rule[key] = { kind: 'net', cidr: nets[0]?.cidr ?? '' };
    } else rule[key] = { kind: 'any' };
  }

  function pickNet(value: string) {
    other = value === 'other';
    if (!other) rule[key] = { kind: 'net', cidr: value };
  }
  const vlan = $derived(nets.find((x) => x.cidr === choice)?.vlan);
</script>

<div class="stack">
<Field label={key === 'src' ? 'Source' : 'Destination'} say={key === 'src' ? 'qui vient de' : 'et qui va vers'}>
  {#snippet children(id)}
  <select class="w-short" {id} aria-label="{key === 'src' ? 'Source' : 'Destination'} de la règle {n}" aria-describedby={desc} value={addr.kind}
    onchange={(e) => pickKind(e.currentTarget.value)}>
    <option value="any">any (toutes)</option>
    <option value="host">hôte</option>
    <option value="net">réseau</option>
  </select>
  {/snippet}
</Field>
{#if addr.kind === 'host'}
  <Field label="IP {text}">
    {#snippet children(id)}<input class="w-ip" {id} type="text" spellcheck="false" autocapitalize="off" aria-label="IP {text} de la règle {n}" aria-describedby={desc}
      list="machines" bind:value={addr.ip} placeholder="192.168.10.5" />{/snippet}
  </Field>
{:else if addr.kind === 'net'}
  {#if nets.length}
    <Field label="Réseau {text}" say="">
      {#snippet children(id)}
      <!-- Choix longs (VLAN, nom et réseau) : plus large qu'un simple nom. -->
      <select class="w-name" style:--w="16rem" {id} data-vlan={vlan}
        style:--strand={strandOf(project.vlans, vlan)} aria-label="Réseau {text} de la règle {n}" aria-describedby={desc} value={choice}
        onchange={(e) => pickNet(e.currentTarget.value)}>
        {#each nets as x (x)}<option value={x.cidr} style:--strand={strandOf(project.vlans, x.vlan)}>{x.label}</option>{/each}
        <option value="other">Autre réseau…</option>
      </select>
      {/snippet}
    </Field>
  {/if}
  {#if choice === 'other'}
    <Field label="CIDR {text}">
      {#snippet children(id)}<input class="w-cidr" {id} type="text" spellcheck="false" autocapitalize="off" aria-label="CIDR {text} de la règle {n}" aria-describedby={desc}
        bind:value={addr.cidr} placeholder="192.168.30.0/24" />{/snippet}
    </Field>
  {/if}
{/if}
</div>
