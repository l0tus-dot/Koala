<script lang="ts">
  import HelpTip from '../HelpTip.svelte';
  import { strandOf } from '../fibres';
  import Field from './Field.svelte';
  import Section from './Section.svelte';
  import type { Project, RouterDevice } from '../../model/types';
  import type { Alert } from '../../validation/types';
  import { fieldAlerts, forgetIfaces, giveBack, takeForgotten } from '../state.svelte';
  import { modelPorts, normalizePortSpec } from '../../catalog/ports';
  import { moveRoas } from '../ports';
  import FieldAlerts from './FieldAlerts.svelte';
  import { addSorted, describedBy, firstFreeIface, joinIds } from './helpers';
  import IfaceSelect from './IfaceSelect.svelte';
  import LinkPicker from './LinkPicker.svelte';
  import VlanChecks from './VlanChecks.svelte';
  import VlanQuickAdd from './VlanQuickAdd.svelte';

  let { r, project, all }: { r: RouterDevice; project: Project; all: Alert[] } = $props();
  const uid = $props.id();
  const list = $derived(fieldAlerts(all, r.id, 'roas', true));

  /** Décoché puis recoché : le router-on-a-stick revient tel qu'il était, avec ses ACL et ses choix RIP, si son port est encore libre. */
  function toggle(on: boolean) {
    if (on) {
      const f = takeForgotten(r, 'roas');
      const old = f?.extra as RouterDevice['roas'];
      // Port pris par une interface ou absent du modèle (changé entre-temps) : ROAS neuf.
      if (f && old && modelPorts(r.model, old.iface)?.length === 1
        && !r.interfaces.some((x) => normalizePortSpec(x.iface) === normalizePortSpec(old.iface))) {
        r.roas = old;
        giveBack(r, f);
      } else r.roas = { iface: firstFreeIface(r.model, r.interfaces.map((x) => x.iface)), vlanIds: [], helperAddress: '' };
    } else if (r.roas) {
      forgetIfaces(r, subOf(r.roas.iface), 'roas', r.roas);
      delete r.roas;
    }
  }

  /** Sous-interfaces du port (« Gi0/0.10 ») : celles d'un VLAN précis, ou toutes. */
  const subOf = (port: string, id?: number) => (iface: string) =>
    normalizePortSpec(iface).startsWith(`${normalizePortSpec(port)}.`) && (id === undefined || iface.endsWith(`.${id}`));

  /** Décocher un VLAN retire sa sous-interface : ses ACL et son choix RIP aussi ; s'il était natif, il ne l'est plus. */
  function unchecked(id: number) {
    if (!r.roas) return;
    forgetIfaces(r, subOf(r.roas.iface, id), `roas ${id}`, r.roas.nativeVlan === id);
    if (r.roas.nativeVlan === id) delete r.roas.nativeVlan;
  }

  /** Recoché : ce que le décochage avait retiré revient, sur le port actuel du router-on-a-stick. */
  function checked(id: number) {
    const f = takeForgotten(r, `roas ${id}`);
    if (!f || !r.roas) return;
    const port = r.roas.iface;
    giveBack(r, f, () => `${port}.${id}`);
    if (f.extra === true && r.roas.nativeVlan === undefined) r.roas.nativeVlan = id;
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

<Section key="roas">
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
        {#snippet children(id)}<IfaceSelect {id} bind:value={() => roas.iface, (port) => moveRoas(r, port)} model={r.model} label="Interface ROAS" describedby={desc} />{/snippet}
      </Field>
      <Field label="VLAN natif" help="roasNative">
        {#snippet children(id)}
        <select class="w-name" {id} data-vlan={roas.nativeVlan} style:--strand={strandOf(project.vlans, roas.nativeVlan)} aria-label="VLAN natif du ROAS" aria-describedby={desc} value={roas.nativeVlan ?? ''}
          onchange={(e) => pickNative(e.currentTarget.value)}>
          <option value="">aucun</option>
          {#each roas.vlanIds.filter((x) => !Number.isNaN(x)) as vid (vid)}
            <option value={vid} style:--strand={strandOf(project.vlans, vid)}>{vid}</option>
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
        {#snippet children(id)}<input class="w-ip" {id} type="text" spellcheck="false" autocapitalize="off" aria-label="Serveur DHCP (helper) du ROAS" aria-describedby={joinIds(`${uid}-helperhint`, desc)}
          bind:value={roas.helperAddress} placeholder="192.168.99.10" />{/snippet}
      </Field>
      <LinkPicker owner={roas} {project} selfId={r.id} what="au ROAS" />
      <p class="hint" id="{uid}-helperhint">Serveur DHCP : laisse vide si le routeur distribue lui-même les adresses.</p>
      <div class="checks">
        <label><input type="checkbox" checked={roas.natInside === true} onchange={(e) => setNatInside(e.currentTarget.checked)} />
          Sous-interfaces côté LAN (NAT inside)</label>
      </div>
      <VlanChecks ids={roas.vlanIds} vlans={project.vlans} legend="VLANs du ROAS" onremove={unchecked} onadd={checked} />
      <FieldAlerts {list} id="{uid}-roas" />
    </div>
    {#if project.mode === 'single'}
      <VlanQuickAdd {project} legend="Ajouter un VLAN au ROAS" onadded={(id) => addSorted(roas.vlanIds, id)} />
    {/if}
  {/if}
</fieldset>
</Section>
