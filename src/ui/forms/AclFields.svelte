<script lang="ts">
  import Field from './Field.svelte';
  import Section from './Section.svelte';
  import { isLayer3 } from '../../catalog/models';
  import { deviceAcls } from '../../generators/cisco-ios/acl';
  import { natAclWritten } from '../../generators/cisco-ios/router-ifaces';
  import { newAcl } from '../../model/factories';
  import type { Project, RouterDevice, SwitchDevice } from '../../model/types';
  import type { Alert } from '../../validation/types';
  import { askConfirm } from '../confirm.svelte';
  import { fieldAlerts } from '../state.svelte';
  import AclBindings from './AclBindings.svelte';
  import AclEditor from './AclEditor.svelte';
  import FieldAlerts from './FieldAlerts.svelte';
  import { aclShortRef, describedBy, focusRow } from './helpers';

  /** Section ACL : routeur ou 3560 (standard et étendues, application sur interfaces) ou 2960 (standard pour les VTY). */
  let { d, project, all }: { d: RouterDevice | SwitchDevice; project: Project; all: Alert[] } = $props();
  const uid = $props.id();
  const router = $derived(d.kind === 'router' ? d : null);
  const typed = $derived(d.kind === 'router' || isLayer3(d.model));
  /** ACL présentes dans la configuration générée : seules celles-là se testent. */
  const written = $derived(new Set(deviceAcls(d).map((w) => w.acl)));
  const vtyList = $derived(fieldAlerts(all, d.id, 'vtyAcl'));
  /** 2960 avec des applications sur interface (ignorées) : avertissement acl-bindings-ignored. */
  const ignoredList = $derived(typed ? [] : fieldAlerts(all, d.id, 'aclBindings'));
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

  /** Après confirmation, supprime l'ACL, ses applications et le vtyAcl qui la désigne. */
  async function remove(i: number) {
    const target = d.acls?.[i];
    if (!target) return;
    const ref = aclShortRef(target);
    const ok = await askConfirm({
      title: `Supprimer l'ACL ${ref} ?`,
      detail: 'Ses règles, ses applications aux interfaces et son usage sur les lignes VTY seront retirés.',
      confirm: `Supprimer l'ACL ${ref}`,
      cancel: 'Garder',
      danger: true,
    });
    const acls = d.acls;
    const at = acls?.indexOf(target) ?? -1;
    if (!ok || !acls || at < 0) return;
    i = at;
    const [gone] = acls.splice(i, 1);
    if (acls.length === 0) delete d.acls;
    if (d.aclBindings) {
      for (let j = d.aclBindings.length - 1; j >= 0; j--) {
        if (d.aclBindings[j].aclId === gone.id) d.aclBindings.splice(j, 1);
      }
      if (d.aclBindings.length === 0) delete d.aclBindings;
    }
    if (d.vtyAcl === gone.id) delete d.vtyAcl;
    focusRow(editors, i, firstAdd, 'input, select');
  }

  /** 2960 : retire les applications ignorées ; le focus passe au bouton d'ajout (celui-ci disparaît). */
  function removeBindings() {
    delete d.aclBindings;
    firstAdd?.focus();
  }

  function pickVty(id: string) {
    if (id) d.vtyAcl = id;
    else delete d.vtyAcl;
  }
</script>

<Section key="acl">
<fieldset>
  <legend class="visually-hidden">ACL</legend>
  <p class="hint">Une ACL se lit de haut en bas ; tout ce qui n'est pas autorisé est refusé à la fin (deny implicite).</p>
  <div bind:this={editors}>
    {#each d.acls ?? [] as acl, i (acl)}
      <AclEditor {acl} {i} deviceId={d.id} siblings={d.acls ?? []} {reserved} {project} {all} {typed} written={written.has(acl)} onremove={() => remove(i)} />
    {/each}
  </div>
  <div class="actions">
    {#if typed}
      <button type="button" class="add" bind:this={firstAdd} onclick={() => add('standard')}><span class="plus">+</span> ACL standard</button>
      <button type="button" class="add" onclick={() => add('extended')}><span class="plus">+</span> ACL étendue</button>
    {:else}
      <button type="button" class="add" bind:this={firstAdd} onclick={() => add('standard')}><span class="plus">+</span> ACL standard (administration)</button>
    {/if}
  </div>
  {#if typed}<AclBindings {d} {project} {all} />
  {:else if d.aclBindings}
    <FieldAlerts list={ignoredList} />
    <div class="actions"><button type="button" class="small remove" onclick={removeBindings}>Retirer les applications d'ACL</button></div>
  {/if}
  <div class="entry">
    <Field label="ACL sur les lignes VTY" help="aclVty">
      {#snippet children(id)}
      <select class="w-name" {id} aria-describedby={describedBy(vtyList, `${uid}-vty`)} value={d.vtyAcl ?? ''} onchange={(e) => pickVty(e.currentTarget.value)}>
        <option value="">aucune</option>
        {#if d.vtyAcl && !(d.acls ?? []).some((a) => a.id === d.vtyAcl)}<option value={d.vtyAcl}>(ACL introuvable)</option>{/if}
        {#each d.acls ?? [] as a (a.id)}<option value={a.id}>ACL {aclShortRef(a)}</option>{/each}
      </select>
      {/snippet}
    </Field>
    <FieldAlerts list={vtyList} id="{uid}-vty" />
  </div>
</fieldset>
</Section>
