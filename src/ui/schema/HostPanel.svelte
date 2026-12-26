<script lang="ts">
  import { formatIp, parseIp } from '../../addressing/ip';
  import { hostNet } from '../../validation/host-net';
  import { alertsOf, deviceName, hostName, kindOf, thingName } from '../devices';
  import Field from '../forms/Field.svelte';
  import { vlanLabel } from '../forms/helpers';
  import FieldAlerts from '../forms/FieldAlerts.svelte';
  import Segmented from '../forms/Segmented.svelte';
  import CopyLabel from '../motion/CopyLabel.svelte';
  import { copiedState } from '../motion/copied.svelte';
  import { act } from '../history.svelte';
  import StatusBadge from '../StatusBadge.svelte';
  import { alerts, app, fieldAlerts } from '../state.svelte';
  import { addressUses, hostSheet, hostSpot, hostSpots, hostVlans, sheetText } from './hosts';
  import PathBox from './PathBox.svelte';
  import { duplicateHost, plug, removeDevices, schema, unplug } from './schema.svelte';
  import { tracing } from './tracing.svelte';
  import ZonePicker from './ZonePicker.svelte';

  /** Poste ou serveur choisi : où il est branché, son adresse, et ce qu'on écrit dans Packet Tracer. */
  let { id }: { id: string } = $props();
  const host = $derived(app.project?.hosts?.find((h) => h.id === id));
  const plain = $derived(schema.hostById.get(id));
  const p = $derived(schema.project);
  const mine = $derived(alertsOf(alerts(), id));
  const net = $derived(p && plain ? hostNet(p, plain) : null);
  const cord = $derived(schema.links.find((w) => w.b.id === id));
  const device = $derived(cord && schema.byId.get(cord.a.id));
  const vlan = $derived(device?.kind === 'switch' && cord?.a.mode === 'access' ? net?.vlan?.id : undefined);
  const vlans = $derived(p && device ? hostVlans(p, device) : []);
  const spots = $derived(p && device ? hostSpots(p, device, vlan) : []);
  const choices = $derived(p?.devices.map((d) => {
    const s = d.id === device?.id ? null : hostSpot(p, d);
    return { id: d.id, name: deviceName(d), why: s && 'refused' in s ? s.refused : '' };
  }) ?? []);
  const sheet = $derived(p && plain ? hostSheet(p, plain) : []);
  const others = $derived(p ? [...p.devices, ...(p.hosts ?? [])].filter((x) => x.id !== id) : []);
  let why = $state('');

  // Adresse changée : les règles d'ACL et de NAT qui avaient l'ancienne peuvent suivre, sur demande.
  let was = $state('');
  let typing = $state(false);
  const stale = $derived(p ? addressUses(p, was) : []);
  // Une autre machine l'a encore : les règles la visent peut-être.
  const shared = $derived(!!p?.hosts?.some((h) => h.id !== id && !h.dhcp && parseIp(h.ip) === parseIp(was)));
  const moved = $derived(!typing && stale.length > 0 && !shared && !!plain && !plain.dhcp && parseIp(plain.ip) !== null && parseIp(plain.ip) !== parseIp(was));

  /** La liste revient à la valeur du projet si le branchement est refusé. */
  function go(e: Event & { currentTarget: HTMLSelectElement }, now: string, act: (value: string) => string | null | void) {
    why = act(e.currentTarget.value) ?? '';
    if (why) e.currentTarget.value = now;
  }

  /** Le bouton disparaît une fois les règles à jour : le clavier revient au champ. */
  function follow() {
    act(`Règles de ${hostName(plain!)} mises à jour`, () => { for (const set of addressUses(app.project!, was)) set(host!.ip.trim()); });
    schema.said = `Règles mises à jour : ${host!.ip.trim()}.`;
    document.querySelector<HTMLElement>('[data-host-field="ip"]')?.focus();
  }

  const copied = copiedState();
  let failed = $state(false);
  async function copy() {
    failed = false;
    try {
      await navigator.clipboard.writeText(sheetText(p!, plain!));
      copied.show('fiche');
    } catch {
      failed = true;
    }
  }
  $effect(() => copied.clear);
</script>

{#if host && plain && p && net}
  <h2 id="schema-panel-title" tabindex="-1">{hostName(plain)}</h2>
  <p class="sub">{kindOf(plain)} <StatusBadge deviceId={id} /></p>

  <Field label="Nom">
    {#snippet children(f)}<input id={f} type="text" spellcheck="false" bind:value={host.name} />{/snippet}
  </Field>

  <h3>Branchement</h3>
  <Field label="Équipement">
    {#snippet children(f)}
      <select id={f} data-host-field="link" value={device?.id ?? ''} aria-describedby="{f}-a {f}-why" onchange={(e) => go(e, device?.id ?? '', (to) => (to ? plug(id, to) : unplug(id)))}>
        <option value="">Nulle part</option>
        {#each choices as c (c.id)}<option value={c.id} disabled={!!c.why} title={c.why}>{c.name}{c.why ? ` (${c.why.replace(/\.$/, '')})` : ''}</option>{/each}
      </select>
      <FieldAlerts list={fieldAlerts(mine, id, 'link')} id="{f}-a" />
      <p class="hint" id="{f}-why">{why}</p>
    {/snippet}
  </Field>
  {#if device && cord}
    {#if vlan !== undefined}
      <Field label="VLAN">
        {#snippet children(f)}
          <select id={f} value={String(vlan)} onchange={(e) => go(e, String(vlan), (v) => plug(id, device.id, { vlan: Number(v) }))}>
            {#each [...new Set([...vlans, vlan])] as v (v)}<option value={String(v)}>{vlanLabel(p.vlans.find((x) => x.id === v)!)}</option>{/each}
          </select>
        {/snippet}
      </Field>
    {/if}
    <Field label="Port">
      {#snippet children(f)}
        <select id={f} value={cord.a.port} onchange={(e) => go(e, cord.a.port, (port) => plug(id, device.id, { port, vlan }))}>
          <option value={cord.a.port}>{cord.a.port || 'À choisir'}</option>
          {#each spots.filter((s) => s.port !== cord.a.port) as s (s.port)}<option value={s.port}>{s.port}{s.enters ? ` (entrera dans le VLAN ${s.vlan})` : ''}</option>{/each}
        </select>
      {/snippet}
    </Field>
  {/if}

  <h3>Adresse</h3>
  <div data-host-field="dhcp"><Segmented label="Adresse IP" options={[{ value: 'auto', label: 'Automatique' }, { value: 'fixe', label: 'Fixe' }]} bind:value={() => (host.dhcp ? 'auto' : 'fixe'), (v) => { host.dhcp = v !== 'fixe'; }} /></div>
  <FieldAlerts list={fieldAlerts(mine, id, 'dhcp')} id="host-dhcp-a" />
  {#if host.dhcp}
    {#if net.ranges.length}<p class="hint">Le DHCP lui donnera une adresse libre : {net.ranges.slice(0, 2).map((r) => `${formatIp(r.from)} à ${formatIp(r.to)}`).join(', ou ')}.</p>{/if}
  {:else}
    <Field label="Adresse IP">
      {#snippet children(f)}<input id={f} data-host-field="ip" type="text" spellcheck="false" bind:value={host.ip} aria-describedby="{f}-a"
          onfocus={() => { typing = true; if (!stale.length) was = host.ip; }} onblur={() => (typing = false)} />
        <FieldAlerts list={fieldAlerts(mine, id, 'ip')} id="{f}-a" />
        <!-- Zone d'annonce toujours présente : seul son contenu change. -->
        <div role="status">
          {#if moved}
            <p class="hint">{stale.length > 1 ? `${stale.length} règles utilisent` : 'Une règle utilise'} encore {was.trim()} (ACL ou NAT).</p>
            <button type="button" class="small" onclick={follow}>Mettre à jour {stale.length > 1 ? `les ${stale.length} règles` : 'la règle'}</button>
          {/if}
        </div>{/snippet}
    </Field>
    <Field label="Serveur DNS">
      {#snippet children(f)}<input id={f} data-host-field="dns" type="text" spellcheck="false" bind:value={host.dns} placeholder={net.pool?.pool.dns.trim() ?? ''} aria-describedby="{f}-a" />
        <FieldAlerts list={fieldAlerts(mine, id, 'dns')} id="{f}-a" />{/snippet}
    </Field>
  {/if}

  <h3>À écrire dans Packet Tracer</h3>
  <p class="sub">Desktop, puis IP Configuration</p>
  <dl class="sheet">{#each sheet as [name, value] (name)}<div><dt>{name}</dt><dd class:hole={!value}>{value || 'à compléter'}</dd></div>{/each}</dl>
  <div class="actions">
    <button type="button" class="small" onclick={copy}><CopyLabel done={copied.key === 'fiche'} /> la fiche</button>
    <span role="status">{copied.key ? 'Fiche copiée.' : failed ? 'Copie impossible : sélectionne la fiche et copie-la à la main.' : ''}</span>
  </div>

  <ZonePicker ids={[id]} />

  {#if cord && others.length}
    <h3>Comprendre</h3>
    <Field label="Chemin vers">
      {#snippet children(f)}
        <select id={f} bind:value={schema.pathTo} onchange={() => (tracing.open = false)}>
          <option value={null}>Aucun</option>
          {#each others as x (x.id)}<option value={x.id}>{thingName(x)}</option>{/each}
        </select>
      {/snippet}
    </Field>
    <PathBox />
  {/if}

  <div class="actions foot">
    <button type="button" class="small" onclick={() => duplicateHost(id)}>Dupliquer</button>
    <button type="button" class="small remove" onclick={() => removeDevices([id])}>Supprimer</button>
  </div>
{/if}

<style>
  .sheet { margin: 0.3rem 0 0.6rem; padding: 0 0.7rem; border: 1px solid var(--border); border-radius: 6px; background: var(--bg); font-size: 0.88rem; }
  .sheet div { display: flex; flex-wrap: wrap; justify-content: space-between; gap: 0 0.8rem; padding: 0.4rem 0; }
  .sheet div + div { border-top: 1px solid var(--border); }
  dt { color: var(--muted); }
  dd { margin: 0; font-family: ui-monospace, 'Cascadia Mono', Consolas, monospace; font-weight: 600; user-select: all; }
  .hole { font-family: inherit; font-weight: 400; color: var(--warn); }
</style>
