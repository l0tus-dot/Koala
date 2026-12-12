<script lang="ts">
  import HelpTip from '../HelpTip.svelte';
  import Field from './Field.svelte';
  import Section from './Section.svelte';
  import type { Project, RouterDevice } from '../../model/types';
  import type { Alert } from '../../validation/types';
  import { fieldAlerts, removeVlanUsages } from '../state.svelte';
  import FieldAlerts from './FieldAlerts.svelte';
  import { addSorted, describedBy, firstFreeIface, joinIds } from './helpers';
  import IfaceSelect from './IfaceSelect.svelte';
  import LinkPicker from './LinkPicker.svelte';
  import VlanChecks from './VlanChecks.svelte';
  import VlanQuickAdd from './VlanQuickAdd.svelte';

  let { r, project, all }: { r: RouterDevice; project: Project; all: Alert[] } = $props();
  const uid = $props.id();
  const list = $derived(fieldAlerts(all, r.id, 'roas', true));

  function toggle(on: boolean) {
    if (on) r.roas = { iface: firstFreeIface(r.model, r.interfaces.map((x) => x.iface)), vlanIds: [], helperAddress: '' };
    else delete r.roas;
  }

  /** Décocher le VLAN natif le retire aussi comme natif. */
  function unchecked(id: number) {
    if (r.roas?.nativeVlan === id) delete r.roas.nativeVlan;
  }

  /** VLAN supprimé du plan : retiré du ROAS, et comme natif (même nettoyage que le plan du projet). */
  function removeVlan(id: number) {
    removeVlanUsages(project, id);
  }

  function setNatInside(on: boolean) {
    if (!r.roas) return;
    if (on) r.roas.natInside = true;
    else delete r.roas.natInside;
  }

  function pickNative(value: string) {
    if (!r.roas) return;
    if (value) r.roas.nativeVlan = Number(value);
    else delete r.roas.nativeVlan;
  }
</script>

<Section key="roas" title="Router-on-a-stick">
<fieldset>
  <legend class="visually-hidden">Router-on-a-stick (sous-interfaces par VLAN)</legend>
  <div class="checks">
    <span class="check"><label><input type="checkbox" checked={!!r.roas} onchange={(e) => toggle(e.currentTarget.checked)} /> Activer le router-on-a-stick</label>
      <HelpTip help="roasEnable" label="Activer le router-on-a-stick" /></span>
  </div>
  {#if r.roas}
    {@const roas = r.roas}
    {@const desc = describedBy(list, `${uid}-roas`)}
    <div class="entry">
      <Field label="Interface">
        {#snippet children(id)}<IfaceSelect {id} bind:value={roas.iface} model={r.model} label="Interface ROAS" describedby={desc} />{/snippet}
      </Field>
      <Field label="VLAN natif" help="roasNative">
        {#snippet children(id)}
        <select {id} data-vlan={roas.nativeVlan} aria-label="VLAN natif du ROAS" aria-describedby={desc} value={roas.nativeVlan ?? ''}
          onchange={(e) => pickNative(e.currentTarget.value)}>
          <option value="">aucun</option>
          {#each roas.vlanIds.filter((x) => !Number.isNaN(x)) as vid (vid)}
            <option value={vid}>{vid}</option>
          {/each}
          {#if roas.nativeVlan !== undefined && (Number.isNaN(roas.nativeVlan) || !roas.vlanIds.includes(roas.nativeVlan))}
            <!-- Natif venu d'un fichier sans être coché, ou illisible (includes trouve NaN, la liste ci-dessus l'écarte) :
                 montré tel quel plutôt que « aucun ». -->
            <option value={roas.nativeVlan}>{Number.isNaN(roas.nativeVlan) ? 'numéro illisible' : `${roas.nativeVlan} (non coché)`}</option>
          {/if}
        </select>
        {/snippet}
      </Field>
      <Field label="Serveur DHCP (helper)" help="roasHelper">
        {#snippet children(id)}<input {id} type="text" spellcheck="false" autocapitalize="off" aria-label="Serveur DHCP (helper) du ROAS" aria-describedby={joinIds(`${uid}-helperhint`, desc)}
          bind:value={roas.helperAddress} placeholder="192.168.99.10" />{/snippet}
      </Field>
      <LinkPicker owner={roas} {project} selfId={r.id} what="au ROAS" />
      <p class="hint" id="{uid}-helperhint">Serveur DHCP : laisse vide si le routeur distribue lui-même les adresses.</p>
      <div class="checks">
        <label><input type="checkbox" checked={roas.natInside === true} onchange={(e) => setNatInside(e.currentTarget.checked)} />
          Sous-interfaces côté LAN (NAT inside)</label>
      </div>
      <VlanChecks ids={roas.vlanIds} vlans={project.vlans} legend="VLANs du ROAS" onremove={unchecked} />
      <FieldAlerts {list} id="{uid}-roas" />
    </div>
    {#if project.mode === 'single'}
      <VlanQuickAdd {project} legend="Ajouter un VLAN au ROAS" onadded={(id) => addSorted(roas.vlanIds, id)} onremoved={removeVlan} />
    {/if}
  {/if}
</fieldset>
</Section>
