<script lang="ts" module>
  import { parseIp } from '../../addressing/ip';
  import { validPort } from '../../generators/cisco-ios/router-ifaces';
  import type { Acl } from '../../model/types';
  import type { Packet, Verdict } from '../../validation/acl-match';

  /** Paquet en cours de saisie : jamais enregistré dans le projet. */
  export type PacketForm = { open: boolean; src: string; dst: string; protocol: Packet['protocol']; port: string };
  
  /** Gardés le temps de la session : annuler ou changer d'équipement recrée le formulaire, pas la saisie. */
  const packets = new Map<string, PacketForm>();
  export function packetOf(deviceId: string, aclId: string): PacketForm {
    const key = `${deviceId} ${aclId}`;
    const kept = packets.get(key);
    if (kept) return kept;
    const packet: PacketForm = $state({ open: false, src: '', dst: '', protocol: 'tcp', port: '80' });
    packets.set(key, packet);
    return packet;
  }

  /** Le paquet saisi, ou ce qui manque pour répondre. Standard : la source suffit. */
  export function readPacket(acl: Acl, f: PacketForm): Packet | string {
    const src = parseIp(f.src);
    if (src === null) return 'une adresse source (192.168.10.5)';
    if (acl.type !== 'extended') return { src, dst: 0, protocol: 'tcp', port: null };
    const dst = parseIp(f.dst);
    if (dst === null) return 'une adresse de destination (10.0.0.80)';
    if (f.protocol === 'icmp') return { src, dst, protocol: 'icmp', port: null };
    const port = /^\d+$/.test(f.port.trim()) ? Number(f.port) : 0;
    return validPort(port) ? { src, dst, protocol: f.protocol, port } : 'un port de 1 à 65535';
  }
</script>

<script lang="ts">
  import Field from './Field.svelte';

  /** Essai d'un paquet sur l'ACL : dit s'il passe, et quelle règle en décide (AclEditor l'allume). */
  let { acl, written, form = $bindable(), missing, verdict }: { acl: Acl; written: boolean; form: PacketForm; missing: string | null; verdict: Verdict | null } = $props();
  const extended = $derived(acl.type === 'extended');
  const passes = $derived(verdict?.kind === 'empty' || (verdict?.kind === 'rule' && acl.rules[verdict.k].action === 'permit'));
  const text = $derived.by(() => {
    if (missing !== null) return `Pour répondre, il me faut ${missing}.`;
    if (verdict?.kind === 'rule') return `${passes ? 'Autorisé' : 'Refusé'} par la règle ${verdict.k + 1}.`;
    if (verdict?.kind === 'empty') return 'Autorisé : l’ACL n’a aucune règle écrite, tout passe.';
    return 'Refusé : aucune règle ne correspond, le refus invisible de la fin s’applique.';
  });
</script>

<details bind:open={form.open}>
  <summary>Tester cette ACL</summary>
  {#if acl.type === ''}
    <p class="hint">Choisis d’abord le type de l’ACL.</p>
  {:else if !written}
    <p class="hint">Cette ACL ne sera pas gardée par l’équipement : elle ne filtre rien. Les alertes des ACL disent pourquoi.</p>
  {:else}
    <div class="entry packet">
      <Field label="Source du paquet">
        {#snippet children(id)}<input class="w-ip" {id} type="text" inputmode="decimal" spellcheck="false" autocomplete="off" list="machines" bind:value={form.src} placeholder="192.168.10.5" />{/snippet}
      </Field>
      {#if extended}
        <Field label="Destination du paquet">
          {#snippet children(id)}<input class="w-ip" {id} type="text" inputmode="decimal" spellcheck="false" autocomplete="off" list="machines" bind:value={form.dst} placeholder="10.0.0.80" />{/snippet}
        </Field>
        <Field label="Protocole du paquet">
          {#snippet children(id)}
          <select class="w-short" {id} bind:value={form.protocol}>
            <option value="tcp">tcp</option>
            <option value="udp">udp</option>
            <option value="icmp">icmp (ping)</option>
          </select>
          {/snippet}
        </Field>
        {#if form.protocol !== 'icmp'}
          <Field label="Port du paquet">
            {#snippet children(id)}<input class="w-num" {id} type="text" inputmode="numeric" autocomplete="off" bind:value={form.port} placeholder="80" />{/snippet}
          </Field>
        {/if}
      {/if}
    </div>
    <p class="verdict" class:yes={missing === null && passes} class:no={missing === null && !passes} role="status">{form.open ? text : ''}</p>
  {/if}
</details>

<style>
  details { margin-top: 0.5rem; padding-top: 0.4rem; border-top: 1px dashed var(--border); }
  summary { padding: 0.2rem 0; font-weight: 600; font-size: 0.85rem; cursor: pointer; }
  .verdict { margin: 0.4rem 0 0; padding: 0.4rem 0.6rem; border-radius: 4px; background: var(--bg); font-size: 0.9rem; }
  .yes { background: var(--ok-bg); color: var(--ok); font-weight: 600; }
  .no { background: var(--danger-bg); color: var(--danger); font-weight: 600; }
</style>
