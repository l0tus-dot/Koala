<script lang="ts">
  import type { NatRole, Project, RouterIface } from '../../model/types';
  import HelpTip from '../HelpTip.svelte';
  import Field from './Field.svelte';
  import LinkPicker from './LinkPicker.svelte';
  import Segmented from './Segmented.svelte';

  /**
   * Réglages d'une interface à adresse IP (routeur ou port routé) : adresse, description, équipement relié et, sur
   * un routeur (nat), rôle NAT. of et to complètent les libellés : « de l'interface 1 », « à l'interface 1 ».
   */
  let { x, of, to, project, selfId, describedby, nat = false, example }:
    { x: RouterIface; of: string; to: string; project: Project; selfId: string; describedby?: string; nat?: boolean; example: string } = $props();

  const ROLES: { value: NatRole | ''; label: string }[] = [
    { value: '', label: 'aucun' }, { value: 'inside', label: 'inside (LAN)' }, { value: 'outside', label: 'outside (FAI)' },
  ];
  /** « aucun » retire la clé nat de l'interface. */
  function pickNat(role: NatRole | '' | undefined) {
    if (role) x.nat = role;
    else delete x.nat;
  }
</script>

<Field label="IP/CIDR">
  {#snippet children(id)}<input class="w-cidr" {id} type="text" spellcheck="false" autocapitalize="off" aria-label="IP/CIDR {of}" aria-describedby={describedby} bind:value={x.ip} placeholder={example} />{/snippet}
</Field>
<Field label="Description">
  {#snippet children(id)}<input class="w-text" {id} type="text" aria-label="Description {of}" aria-describedby={describedby} bind:value={x.description} />{/snippet}
</Field>
<LinkPicker owner={x} {project} {selfId} what={to} />
{#if nat}
  <div class="stack nat">
    <span class="field-label">NAT <HelpTip help="natRole" label="NAT" helpLabel="NAT ({to.replace(/^à (l')?/, '')})" /></span>
    <Segmented label="Rôle NAT {of}" {describedby} options={ROLES} bind:value={() => x.nat ?? '', pickNat} />
  </div>
{/if}

<style>
  .nat { grid-column: 1 / -1; }
</style>
