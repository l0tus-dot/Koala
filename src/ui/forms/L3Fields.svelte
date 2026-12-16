<script lang="ts">
  import HelpTip from '../HelpTip.svelte';
  import Field from './Field.svelte';
  import Section from './Section.svelte';
  import { newSwitchL3 } from '../../model/factories';
  import type { Project, SwitchDevice, SwitchL3 } from '../../model/types';
  import type { Alert } from '../../validation/types';
  import { fieldAlerts, forgetIfaces, giveBack, takeForgotten } from '../state.svelte';
  import FieldAlerts from './FieldAlerts.svelte';
  import { describedBy, joinIds, vlanLabel } from './helpers';
  import RoutedPorts from './RoutedPorts.svelte';

  /** Section « Routage IP » d'un 3560 : ip routing, SVI de routage (VLANs créés sur le switch) et ports routés. */
  let { sw, project, all }: { sw: SwitchDevice; project: Project; all: Alert[] } = $props();
  const uid = $props.id();
  const routingList = $derived(fieldAlerts(all, sw.id, 'l3.ipRouting'));

  /** VLANs proposés : ceux créés sur le switch, puis ceux d'une SVI hors du switch (pour pouvoir la décocher). */
  const rows = $derived.by(() => {
    const ids = sw.vlanIds.filter((x) => !Number.isNaN(x));
    for (const s of sw.l3?.svis ?? []) if (!ids.includes(s.vlanId)) ids.push(s.vlanId);
    return ids.map((id) => ({ id, text: sviText(id) }));
  });

  function sviText(id: number): string {
    if (Number.isNaN(id)) return 'SVI au numéro illisible (décoche-la)';
    const v = project.vlans.find((x) => x.id === id);
    const where = sw.vlanIds.includes(id) ? '' : ', absent du switch';
    if (!v) return `${id} (absent du plan${where})`;
    return `${vlanLabel(v)} (${v.gateway ? `passerelle ${v.gateway}` : 'pas de passerelle au plan'}${where})`;
  }

  function toggleRouting(on: boolean) {
    if (!sw.l3) sw.l3 = newSwitchL3();
    sw.l3.ipRouting = on;
  }

  /** Coche : SVI ajoutée puis SVI triées par VLAN ; décoche : SVI retirée. Recochée, elle revient telle qu'elle était. */
  function toggleSvi(l3: SwitchL3, id: number, on: boolean) {
    const i = l3.svis.findIndex((s) => Object.is(s.vlanId, id));
    if (!on) {
      const [svi] = i >= 0 ? l3.svis.splice(i, 1) : [];
      // La SVI disparaît : ses ACL et son choix RIP aussi, mis de côté avec elle.
      forgetIfaces(sw, (iface) => iface.toLowerCase() === `vlan${id}`, `vlan${id}`, svi);
      return;
    }
    if (i >= 0) return;
    const f = takeForgotten(sw, `vlan${id}`);
    l3.svis.push((f?.extra as SwitchL3['svis'][number] | undefined) ?? { vlanId: id, helperAddress: '' });
    l3.svis.sort((a, b) => a.vlanId - b.vlanId);
    if (f) giveBack(sw, f);
  }
</script>

<Section key="routing">
<fieldset>
  <legend class="visually-hidden">Routage IP</legend>
  <div class="checks">
    <span class="check"><label><input type="checkbox" checked={sw.l3?.ipRouting ?? false} aria-describedby={describedBy(routingList, `${uid}-routing`)}
      onchange={(e) => toggleRouting(e.currentTarget.checked)} /> Activer le routage IP (ip routing)</label>
      <HelpTip help="ipRouting" label="Activer le routage IP (ip routing)" /></span>
  </div>
  <FieldAlerts list={routingList} id="{uid}-routing" />
  {#if sw.l3}
    {@const l3 = sw.l3}
    <div role="group" aria-labelledby="{uid}-svis">
      <p class="sub-title" id="{uid}-svis">SVI de routage</p>
      {#each rows as row (String(row.id))}
        {@const i = l3.svis.findIndex((s) => Object.is(s.vlanId, row.id))}
        {@const svi = l3.svis[i]}
        {@const list = svi ? fieldAlerts(all, sw.id, `l3.svis[${i}]`, true) : []}
        {@const desc = describedBy(list, `${uid}-svi-${row.id}`)}
        <div class="entry svi">
          <label class="check" data-vlan={row.id}><input type="checkbox" checked={!!svi} aria-describedby={desc}
            onchange={(e) => toggleSvi(l3, row.id, e.currentTarget.checked)} /> {row.text}</label>
          {#if svi}
            <Field label="Serveur DHCP (helper)">
              {#snippet children(id)}<input class="w-ip" {id} type="text" spellcheck="false" autocapitalize="off" aria-label="Serveur DHCP (helper) de la SVI du VLAN {row.id}"
                aria-describedby={joinIds(`${uid}-svihint-${row.id}`, desc)} bind:value={svi.helperAddress} placeholder="192.168.99.10" />
                <p class="hint" id="{uid}-svihint-{row.id}">Laisse vide si le switch distribue lui-même les adresses.</p>{/snippet}
            </Field>
          {/if}
          <FieldAlerts {list} id="{uid}-svi-{row.id}" />
        </div>
      {:else}
        <p class="hint">Crée d'abord des VLANs sur ce switch (catégorie VLANs).</p>
      {/each}
    </div>
    <RoutedPorts {sw} {l3} {project} {all} />
  {/if}
</fieldset>
</Section>

<style>
  .svi { grid-template-columns: minmax(12rem, 1fr) minmax(10rem, 1fr); align-items: center; }
  /* Le nom du VLAN reste à côté de son interrupteur, même sur deux lignes. */
  .svi > label:first-child { flex-direction: row; align-items: center; gap: 0.5rem; }
  /* Formulaire étroit (conteneur « device-form ») : une colonne sur téléphone ; trois gardées à 1024 px, barre de défilement comprise. */
  @container device-form (width < 25rem) { .svi { grid-template-columns: 1fr; } }
</style>
