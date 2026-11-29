<script lang="ts">
  import { getModel } from '../../catalog/models';
  import type { Project, RouterDevice } from '../../model/types';
  import type { Alert } from '../../validation/types';
  import { fieldAlerts } from '../state.svelte';
  import FieldAlerts from './FieldAlerts.svelte';
  import IfaceSelect from './IfaceSelect.svelte';
  import LinkPicker from './LinkPicker.svelte';
  import VlanChecks from './VlanChecks.svelte';
  import VlanQuickAdd from './VlanQuickAdd.svelte';

  let { r, project, all }: { r: RouterDevice; project: Project; all: Alert[] } = $props();

  function toggle(on: boolean) {
    if (!on) {
      delete r.roas;
      return;
    }
    const used = new Set(r.interfaces.map((x) => x.iface));
    const iface = getModel(r.model)?.interfaces.find((n) => !used.has(n)) ?? '';
    r.roas = { iface, vlanIds: [], helperAddress: '' };
  }

  function addVlan(id: number) {
    if (r.roas && !r.roas.vlanIds.includes(id)) {
      r.roas.vlanIds.push(id);
      r.roas.vlanIds.sort((a, b) => a - b);
    }
  }
</script>

<fieldset>
  <legend>Router-on-a-stick (sous-interfaces par VLAN)</legend>
  <div class="checks">
    <label><input type="checkbox" checked={!!r.roas} onchange={(e) => toggle(e.currentTarget.checked)} /> Activer le router-on-a-stick</label>
  </div>
  {#if r.roas}
    {@const roas = r.roas}
    <div class="entry">
      <label>Interface <IfaceSelect bind:value={roas.iface} model={r.model} label="Interface ROAS" /></label>
      <label>VLAN natif
        <select aria-label="VLAN natif du ROAS" value={roas.nativeVlan ?? ''}
          onchange={(e) => { const v = e.currentTarget.value; if (v) roas.nativeVlan = Number(v); else delete roas.nativeVlan; }}>
          <option value="">aucun</option>
          {#each roas.vlanIds as id (id)}
            <option value={id}>{id}</option>
          {/each}
        </select>
      </label>
      <label>Serveur DHCP (helper) <input type="text" aria-label="Adresse du serveur DHCP (helper)" bind:value={roas.helperAddress} placeholder="laisser vide si le routeur distribue" /></label>
      <LinkPicker bind:link={roas.link} {project} selfId={r.id} what="au ROAS" />
      <VlanChecks ids={roas.vlanIds} vlans={project.vlans} legend="VLANs du ROAS" />
      <FieldAlerts list={fieldAlerts(all, r.id, 'roas', true)} />
    </div>
    {#if project.mode === 'single'}
      <VlanQuickAdd {project} legend="Ajouter un VLAN au ROAS" onadded={addVlan} />
    {/if}
  {/if}
</fieldset>
