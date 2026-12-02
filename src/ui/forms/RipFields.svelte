<script lang="ts">
  import HelpTip from '../HelpTip.svelte';
  import Section from './Section.svelte';
  import { hasDefaultRoute, newRipConfig, ripIfaces, ripNetworks } from '../../generators/cisco-ios/rip';
  import type { Device, Project, RipConfig, SwitchL3 } from '../../model/types';
  import type { Alert } from '../../validation/types';
  import { fieldAlerts } from '../state.svelte';
  import FieldAlerts from './FieldAlerts.svelte';
  import { describedBy } from './helpers';

  /** holder : routeur ou partie L3 du 3560 d ; prefix : chemin des champs (« » ou « l3. »). */
  let { holder, d, project, prefix = '', all }:
    { holder: Pick<SwitchL3, 'rip'>; d: Device; project: Project; prefix?: string; all: Alert[] } = $props();
  const uid = $props.id();
  let enable = $state<HTMLInputElement>();
  const ifaces = $derived(ripIfaces(project, d));
  const networks = $derived(ripNetworks(project, d).map((n) => ({
    ...n, names: [...new Set(ifaces.filter((i) => i.network === n.network).map((i) => i.iface))].join(', '),
  })));
  /** Une case par interface annoncée ; saisie deux fois, elle est passive si l'une de ses entrées l'est (comme à la génération). */
  const announced = $derived.by(() => {
    const list = ifaces.filter((i) => i.announced);
    return [...new Set(list.map((i) => i.iface))].map((iface) => {
      const entries = list.filter((i) => i.iface === iface);
      return { iface, passive: entries.some((i) => i.passive), byDefault: entries.some((i) => i.defaultPassive) };
    });
  });
  const ripList = $derived(fieldAlerts(all, d.id, `${prefix}rip`));
  const netList = $derived(fieldAlerts(all, d.id, `${prefix}rip.excluded`));
  const passiveList = $derived(fieldAlerts(all, d.id, `${prefix}rip.passive`));
  const defList = $derived(fieldAlerts(all, d.id, `${prefix}rip.defaultOriginate`));
  const showDefault = $derived(hasDefaultRoute(d) || holder.rip?.defaultOriginate === true);

  function toggle(on: boolean) {
    if (on) holder.rip = newRipConfig(project, d);
    else delete holder.rip;
  }

  function toggleNetwork(rip: RipConfig, network: string, on: boolean) {
    const others = rip.excluded.filter((n) => n !== network);
    rip.excluded = on ? others : [...others, network];
  }

  /** Seul un choix différent de la valeur par défaut est enregistré. */
  function togglePassive(rip: RipConfig, iface: string, byDefault: boolean, on: boolean) {
    const others = rip.passive.filter((x) => x.iface !== iface);
    rip.passive = on === byDefault ? others : [...others, { iface, passive: on }];
  }

  /** Décochée sans route par défaut, la case disparaît : focus sur la case d'activation. */
  function toggleDefault(rip: RipConfig, on: boolean) {
    rip.defaultOriginate = on;
    if (!on && !hasDefaultRoute(d)) enable?.focus();
  }
</script>

<Section key="rip" title="RIPv2">
<fieldset>
  <legend class="visually-hidden">RIPv2</legend>
  <div class="checks">
    <label><input type="checkbox" bind:this={enable} checked={!!holder.rip} aria-describedby={describedBy(ripList, `${uid}-rip`)}
      onchange={(e) => toggle(e.currentTarget.checked)} /> Activer RIPv2</label>
  </div>
  <FieldAlerts list={ripList} id="{uid}-rip" />
  {#if holder.rip}
    {@const rip = holder.rip}
    <div role="group" aria-labelledby="{uid}-nets" aria-describedby={describedBy(netList, `${uid}-net-alerts`)}>
      <p class="sub-title"><span id="{uid}-nets">Réseaux annoncés</span> <HelpTip help="ripNetworks" label="Réseaux annoncés" /></p>
      <div class="checks">
        {#each networks as n (n.network)}
          <label><input type="checkbox" checked={n.announced}
            onchange={(e) => toggleNetwork(rip, n.network, e.currentTarget.checked)} /> {n.network} ({n.names})</label>
        {:else}
          <span class="hint">Donne d'abord une adresse IP à une interface.</span>
        {/each}
      </div>
      <FieldAlerts list={netList} id="{uid}-net-alerts" />
    </div>
    {#if announced.length}
      <div role="group" aria-labelledby="{uid}-passives" aria-describedby={describedBy(passiveList, `${uid}-passive-alerts`)}>
        <p class="sub-title"><span id="{uid}-passives">Interfaces passives</span> <HelpTip help="ripPassive" label="Interfaces passives" /></p>
        <div class="checks">
          {#each announced as i (i.iface)}
            <label><input type="checkbox" checked={i.passive}
              onchange={(e) => togglePassive(rip, i.iface, i.byDefault, e.currentTarget.checked)} /> {i.iface}</label>
          {/each}
        </div>
        <FieldAlerts list={passiveList} id="{uid}-passive-alerts" />
      </div>
    {/if}
    {#if showDefault}
      <div class="checks spaced">
        <label><input type="checkbox" checked={rip.defaultOriginate} aria-describedby={describedBy(defList, `${uid}-def`)}
          onchange={(e) => toggleDefault(rip, e.currentTarget.checked)} /> Annoncer la route par défaut</label>
      </div>
      <FieldAlerts list={defList} id="{uid}-def" />
    {/if}
  {/if}
</fieldset>
</Section>

<style>
  .spaced { margin-top: 0.6rem; }
</style>
