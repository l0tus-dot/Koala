<script lang="ts">
  import HelpTip from '../HelpTip.svelte';
  import Field from './Field.svelte';
  import Section from './Section.svelte';
  import { isPrivateIp, parseCidr } from '../../addressing/ip';
  import { natSourceCandidates } from '../../generators/cisco-ios/router';
  import { newNatConfig } from '../../model/factories';
  import type { Project, RouterDevice } from '../../model/types';
  import type { Alert } from '../../validation/types';
  import { fieldAlerts } from '../state.svelte';
  import FieldAlerts from './FieldAlerts.svelte';
  import { describedBy } from './helpers';
  import NatSources from './NatSources.svelte';
  import NatStatics from './NatStatics.svelte';

  let { r, project, all }: { r: RouterDevice; project: Project; all: Alert[] } = $props();
  const uid = $props.id();
  const candidates = $derived(natSourceCandidates(project, r));
  const hasRole = $derived(r.interfaces.some((x) => x.nat) || r.roas?.natInside === true);
  const natList = $derived(fieldAlerts(all, r.id, 'nat'));
  const aclList = $derived(fieldAlerts(all, r.id, 'nat.aclNumber'));

  /** À l'activation, les sources sont préremplies avec les réseaux candidats privés. */
  function toggle(on: boolean) {
    if (!on) {
      delete r.nat;
      return;
    }
    const nat = newNatConfig();
    nat.sources = candidates.filter((c) => {
      const cidr = parseCidr(c);
      return cidr !== null && isPrivateIp(cidr.ip);
    });
    r.nat = nat;
  }
</script>

<Section key="nat" title="NAT / PAT">
<fieldset>
  <legend class="visually-hidden">NAT / PAT</legend>
  {#if r.nat && !hasRole}
    <p class="hint">Indique le rôle NAT des interfaces (inside côté LAN, outside côté FAI).</p>
  {/if}
  <div class="checks">
    <label><input type="checkbox" checked={!!r.nat} aria-describedby={describedBy(natList, `${uid}-nat`)}
      onchange={(e) => toggle(e.currentTarget.checked)} /> Activer le NAT</label>
  </div>
  <FieldAlerts list={natList} id="{uid}-nat" />
  {#if r.nat}
    {@const nat = r.nat}
    <div class="checks">
      <span class="check"><label><input type="checkbox" bind:checked={nat.pat} /> PAT : partager l'adresse de l'interface outside</label>
        <HelpTip help="natPat" label="PAT : partager l'adresse de l'interface outside" /></span>
    </div>
    {#if nat.pat}
      <div class="entry" style:--cell="15rem">
        <!-- Champ vidé : bind:value donne null, signalé par la règle nat-acl-number. -->
        <Field label="Numéro de l'ACL de NAT">
          {#snippet children(id)}<input {id} type="number" min="1" max="99" aria-describedby={describedBy(aclList, `${uid}-acl`)}
            bind:value={nat.aclNumber} />{/snippet}
        </Field>
        <FieldAlerts list={aclList} id="{uid}-acl" />
      </div>
      <NatSources {nat} {candidates} {all} deviceId={r.id} />
    {/if}
    <NatStatics {r} {nat} {all} />
  {/if}
</fieldset>
</Section>
