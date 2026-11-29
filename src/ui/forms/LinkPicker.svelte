<script lang="ts">
  import { getModel } from '../../catalog/models';
  import type { LinkRef, Project } from '../../model/types';

  /** what complète les libellés : « à l'interface 1 » donne « Équipement relié à l'interface 1 ». */
  let { link = $bindable(), project, selfId, what }:
    { link: LinkRef | undefined; project: Project; selfId: string; what: string } = $props();

  const others = $derived(project.devices.filter((d) => d.id !== selfId));
  const target = $derived(link ? project.devices.find((d) => d.id === link!.deviceId) : undefined);
  const targetIfaces = $derived(target ? (getModel(target.model)?.interfaces ?? []) : []);

  function pickDevice(id: string) {
    if (!id) {
      link = undefined;
      return;
    }
    const d = project.devices.find((x) => x.id === id);
    link = { deviceId: id, iface: (d && getModel(d.model)?.interfaces[0]) ?? '' };
  }
</script>

<label>Relié à
  <select aria-label="Équipement relié {what}" value={link?.deviceId ?? ''} onchange={(e) => pickDevice(e.currentTarget.value)}>
    <option value="">aucun</option>
    {#if link && !target}
      <option value={link.deviceId}>(équipement supprimé)</option>
    {/if}
    {#each others as d (d.id)}
      <option value={d.id}>{d.hostname || '(sans nom)'}</option>
    {/each}
  </select>
</label>
{#if link}
  <label>Sur l'interface
    <select aria-label="Interface reliée {what}" bind:value={link.iface}>
      {#if !targetIfaces.includes(link.iface)}
        <option value={link.iface}>{link.iface || '(choisir)'}</option>
      {/if}
      {#each targetIfaces as name (name)}
        <option value={name}>{name}</option>
      {/each}
    </select>
  </label>
{/if}
