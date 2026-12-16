<script lang="ts">
  import Field from './Field.svelte';
  import { getModel } from '../../catalog/models';
  import type { LinkRef, Project } from '../../model/types';
  import { deviceName } from '../devices';

  /**
   * owner : l'élément qui porte le lien (trunk, interface, ROAS) ; « aucun » supprime owner.link.
   * what complète les libellés : « à l'interface 1 » donne « Équipement relié à l'interface 1 ».
   */
  let { owner, project, selfId, what }:
    { owner: { link?: LinkRef }; project: Project; selfId: string; what: string } = $props();

  const others = $derived(project.devices.filter((d) => d.id !== selfId));
  const target = $derived(owner.link ? project.devices.find((d) => d.id === owner.link!.deviceId) : undefined);
  const targetIfaces = $derived(target ? (getModel(target.model)?.interfaces ?? []) : []);

  function pickDevice(id: string) {
    if (!id) {
      delete owner.link;
      return;
    }
    const d = project.devices.find((x) => x.id === id);
    owner.link = { deviceId: id, iface: (d && getModel(d.model)?.interfaces[0]) ?? '' };
  }
</script>

<Field label="Équipement relié" help="link" helpLabel="Équipement relié {what}">
  {#snippet children(id)}
  <select class="w-name" {id} aria-label="Équipement relié {what}" value={owner.link?.deviceId ?? ''} onchange={(e) => pickDevice(e.currentTarget.value)}>
    <option value="">aucun</option>
    {#if owner.link && !target}
      <option value={owner.link.deviceId}>(équipement supprimé)</option>
    {/if}
    {#each others as d (d.id)}
      <option value={d.id}>{deviceName(d)}</option>
    {/each}
  </select>
  {/snippet}
</Field>
{#if owner.link}
  <label>Interface reliée
    <select class="w-short" aria-label="Interface reliée {what}" bind:value={owner.link.iface}>
      {#if !targetIfaces.includes(owner.link.iface)}
        <option value={owner.link.iface}>{owner.link.iface || '(choisir)'}</option>
      {/if}
      {#each targetIfaces as name (name)}
        <option value={name}>{name}</option>
      {/each}
    </select>
  </label>
{/if}
