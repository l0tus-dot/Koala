<script lang="ts">
  import { formatIp, prefixToMask } from '../addressing/ip';
  import type { Host, Project } from '../model/types';
  import { hostNet } from '../validation/host-net';
  import { deviceName, hostName, plural } from './devices';
  import { copiedState } from './motion/copied.svelte';
  import CopyLabel from './motion/CopyLabel.svelte';
  import { configsMemory } from './motion/shared.svelte';

  /** Ce qu'il faut régler sur chaque poste et serveur, calculé d'après le port où il est branché. */
  let { project }: { project: Project } = $props();

  const HEAD = ['Machine', 'Port', 'VLAN', 'Adresse', 'Masque', 'Passerelle', 'DNS'];
  const hosts = $derived(project.hosts ?? []);
  function line(h: Host): string[] {
    const n = hostNet(project, h);
    const d = project.devices.find((x) => x.id === h.link?.deviceId);
    const [range] = n.ranges;
    return [
      hostName(h), d ? `${deviceName(d)} ${h.link!.iface.trim()}` : 'débranchée', n.vlan ? `${n.vlan.id} ${n.vlan.name}`.trim() : '',
      !h.dhcp ? h.ip.trim() || 'à compléter' : range ? `DHCP : ${formatIp(range.from)} à ${formatIp(range.to)}${n.ranges.length > 1 ? '…' : ''}` : 'DHCP',
      n.net ? prefixToMask(n.net.prefix) : '', n.gateway === null ? '' : formatIp(n.gateway), n.dns,
    ];
  }
  const lines = $derived(configsMemory.hosts ? hosts.map((h) => ({ id: h.id, cells: line(h) })) : []);

  const copied = copiedState();
  let failed = $state(false);
  async function copy() {
    failed = false;
    try {
      // Tabulations : le tableau se colle dans un tableur ou un traitement de texte.
      await navigator.clipboard.writeText([HEAD, ...lines.map((l) => l.cells)].map((c) => c.join('\t')).join('\n'));
      copied.show('machines');
    } catch {
      failed = true;
    }
  }
  $effect(() => copied.clear);
</script>

{#if hosts.length}
  <details bind:open={configsMemory.hosts}>
    <summary>Adresses des machines <span class="count">({plural(hosts.length, 'machine')})</span></summary>
    <!-- Zone de défilement atteignable au clavier (flèches) et nommée : le tableau peut être plus large que le volet. -->
    <!-- svelte-ignore a11y_no_noninteractive_tabindex -->
    <div class="scroll" tabindex="0" role="region" aria-label="Adresses des machines">
      <table>
        <caption class="visually-hidden">Adresses à donner aux postes et aux serveurs</caption>
        <thead><tr>{#each HEAD as name (name)}<th scope="col">{name}</th>{/each}</tr></thead>
        <tbody>
          {#each lines as { id, cells: [name, ...rest] } (id)}
            <tr><th scope="row">{name}</th>{#each rest as cell, i (i)}<td>{cell}</td>{/each}</tr>
          {/each}
        </tbody>
      </table>
    </div>
    <div class="actions">
      <button type="button" class="small" onclick={copy}><CopyLabel done={!!copied.key} /> les adresses</button>
      <span role="status" class:failed>{copied.key ? 'Adresses copiées.' : failed ? 'Copie impossible : sélectionne le tableau et copie-le à la main.' : ''}</span>
    </div>
  </details>
{/if}

<style>
  details { margin-top: 0.75rem; }
  .count { color: var(--muted); }
  .scroll { overflow-x: auto; margin: 0.5rem 0; }
  table { border-collapse: collapse; font-size: 0.9rem; }
  th, td { padding: 0.35rem 0.9rem 0.35rem 0.5rem; border-bottom: 1px solid var(--border); text-align: left; white-space: nowrap; }
  tbody th { font-weight: 400; }
  .failed { color: var(--danger); }
  .actions { align-items: center; }
</style>
