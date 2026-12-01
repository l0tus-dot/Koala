<script lang="ts">
  import Field from './Field.svelte';
  import Section from './Section.svelte';
  import { natAclWritten } from '../../generators/cisco-ios/router-ifaces';
  import { newAcl } from '../../model/factories';
  import type { Project, RouterDevice, SwitchDevice } from '../../model/types';
  import type { Alert } from '../../validation/types';
  import { fieldAlerts } from '../state.svelte';
  import AclBindings from './AclBindings.svelte';
  import AclEditor from './AclEditor.svelte';
  import FieldAlerts from './FieldAlerts.svelte';
  import { aclShortRef, describedBy, focusRow } from './helpers';

  /** Section ACL : routeur (standard et étendues, application sur interfaces) ou 2960 (standard pour les VTY). */
  let { d, project, all }: { d: RouterDevice | SwitchDevice; project: Project; all: Alert[] } = $props();
  const uid = $props.id();
  const router = $derived(d.kind === 'router' ? d : null);
  const vtyList = $derived(fieldAlerts(all, d.id, 'vtyAcl'));
  /** Numéros déjà pris hors des ACL : celui de l'ACL écrite par le NAT. */
  const reserved = $derived.by(() => {
    const nat = router ? natAclWritten(router) : null;
    return nat === null ? [] : [nat];
  });
  let editors = $state<HTMLElement>();
  let firstAdd = $state<HTMLButtonElement>();

  function add(type: 'standard' | 'extended') {
    if (!d.acls) d.acls = [];
    d.acls.push(newAcl(type, d.acls, reserved));
    focusRow(editors, d.acls.length - 1, undefined, 'input, select');
  }

  /** Supprime l'ACL, ses applications et le vtyAcl qui la désigne. */
  function remove(i: number) {
    const acls = d.acls;
    if (!acls) return;
    const [gone] = acls.splice(i, 1);
    if (acls.length === 0) delete d.acls;
    if (router?.aclBindings) {
      for (let j = router.aclBindings.length - 1; j >= 0; j--) {
        if (router.aclBindings[j].aclId === gone.id) router.aclBindings.splice(j, 1);
      }
      if (router.aclBindings.length === 0) delete router.aclBindings;
    }
    if (d.vtyAcl === gone.id) delete d.vtyAcl;
    focusRow(editors, i, firstAdd, 'input, select');
  }

  function pickVty(id: string) {
    if (id) d.vtyAcl = id;
    else delete d.vtyAcl;
  }
</script>

<Section key="acl" title="ACL">
<fieldset>
  <legend class="visually-hidden">ACL</legend>
  <p class="hint">Une ACL se lit de haut en bas ; tout ce qui n'est pas autorisé est refusé à la fin (deny implicite).</p>
  <div bind:this={editors}>
    {#each d.acls ?? [] as acl, i (acl)}
      <AclEditor {acl} {i} deviceId={d.id} siblings={d.acls ?? []} {reserved} {project} {all} typed={!!router} onremove={() => remove(i)} />
    {/each}
  </div>
  <div class="actions">
    {#if router}
      <button type="button" bind:this={firstAdd} onclick={() => add('standard')}>+ ACL standard</button>
      <button type="button" onclick={() => add('extended')}>+ ACL étendue</button>
    {:else}
      <button type="button" bind:this={firstAdd} onclick={() => add('standard')}>+ ACL standard (administration)</button>
    {/if}
  </div>
  {#if router}<AclBindings r={router} {project} {all} />{/if}
  <div class="entry">
    <Field label="ACL sur les lignes VTY" help="aclVty">
      {#snippet children(id)}
      <select {id} aria-describedby={describedBy(vtyList, `${uid}-vty`)} value={d.vtyAcl ?? ''} onchange={(e) => pickVty(e.currentTarget.value)}>
        <option value="">aucune</option>
        {#if d.vtyAcl && !(d.acls ?? []).some((a) => a.id === d.vtyAcl)}<option value={d.vtyAcl}>(ACL supprimée)</option>{/if}
        {#each d.acls ?? [] as a (a.id)}<option value={a.id}>ACL {aclShortRef(a)}</option>{/each}
      </select>
      {/snippet}
    </Field>
    <FieldAlerts list={vtyList} id="{uid}-vty" />
  </div>
</fieldset>
</Section>
