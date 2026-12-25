<script lang="ts">
  import type { Snippet } from 'svelte';
  import type { Device } from '../../model/types';
  import type { Alert } from '../../validation/types';
  import HelpTip from '../HelpTip.svelte';
  import { fieldAlerts } from '../state.svelte';
  import Field from './Field.svelte';
  import FieldAlerts from './FieldAlerts.svelte';
  import { describedBy } from './helpers';
  import PasswordField from './PasswordField.svelte';
  import Section from './Section.svelte';
  import Segmented from './Segmented.svelte';

  /** children : rendu en fin de section Général (avertissement d'une partie L3 ignorée). */
  let { device, all, children }: { device: Device; all: Alert[]; children?: Snippet } = $props();
  const at = (field: string) => fieldAlerts(all, device.id, field);
  const s = $derived(device.security);
  const uid = $props.id();
  const hostList = $derived(at('hostname'));
  const motdList = $derived(at('motd'));
  const sshList = $derived(at('security.ssh'));
  const pwList = $derived(at('security.passwordsEnabled'));
</script>

<Section key="general">
<fieldset>
  <legend class="visually-hidden">Général</legend>
  <div class="entry">
    <Field label="Nom (hostname)">
      {#snippet children(id)}
        <input class="w-name" {id} type="text" spellcheck="false" autocapitalize="off" aria-describedby={describedBy(hostList, `${uid}-host`)} bind:value={device.hostname} />
      {/snippet}
    </Field>
    <Field label="Bannière (MOTD)">
      {#snippet children(id)}
        <input class="w-text" {id} type="text" aria-describedby={describedBy(motdList, `${uid}-motd`)} bind:value={device.motd} placeholder="Acces reserve" />
      {/snippet}
    </Field>
    <FieldAlerts list={hostList} id="{uid}-host" />
    <FieldAlerts list={motdList} id="{uid}-motd" />
  </div>
  <div class="checks">
    <span class="check"><label><input type="checkbox" bind:checked={device.noDomainLookup} /> Désactiver la résolution DNS des commandes</label>
      <HelpTip help="noDomainLookup" label="Désactiver la résolution DNS des commandes" /></span>
    <span class="check"><label><input type="checkbox" bind:checked={device.loggingSync} /> Messages de console synchronisés</label>
      <HelpTip help="loggingSync" label="Messages de console synchronisés" /></span>
    <span class="check"><label><input type="checkbox" bind:checked={device.save} /> Enregistrer la configuration (write memory)</label>
      <HelpTip help="save" label="Enregistrer la configuration (write memory)" /></span>
  </div>
  {@render children?.()}
</fieldset>
</Section>

<Section key="passwords">
<fieldset>
  <legend class="visually-hidden">Mots de passe</legend>
  <div class="checks">
    <span class="check"><label><input type="checkbox" bind:checked={s.passwordsEnabled}
      aria-controls="{uid}-pw"
      aria-describedby={describedBy(pwList, `${uid}-pwa`)} /> Activer les mots de passe</label></span>
    <FieldAlerts list={pwList} id="{uid}-pwa" />
  </div>
  <div id="{uid}-pw">
  {#if s.passwordsEnabled}
  <div class="entry" style:--cell="10rem">
    <PasswordField bind:value={s.enableSecret} what="enable" alerts={at('security.enableSecret')} />
    <PasswordField bind:value={s.consolePassword} what="console" alerts={at('security.consolePassword')} />
    {#if !s.ssh.enabled}
      <PasswordField bind:value={s.vtyPassword} what="VTY" help="vtyPassword" alerts={at('security.vtyPassword')} />
    {/if}
  </div>
  <div class="checks">
    <span class="check"><label><input type="checkbox" bind:checked={s.encryptPasswords} /> Chiffrer les mots de passe (service password-encryption)</label></span>
  </div>
  {/if}
  </div>
</fieldset>
</Section>

<Section key="ssh">
<fieldset>
  <legend class="visually-hidden">SSH</legend>
  <div class="checks">
    <span class="check"><label><input type="checkbox" bind:checked={s.ssh.enabled} /> Activer SSH (remplace le mot de passe VTY)</label>
      <HelpTip help="sshEnable" label="Activer SSH" /></span>
  </div>
  {#if s.ssh.enabled}
    <div class="entry" style:--cell="10rem">
      <Field label="Nom de domaine">
        {#snippet children(id)}
          <input class="w-name" {id} type="text" spellcheck="false" autocapitalize="off" aria-describedby={describedBy(sshList, `${uid}-ssh`)} bind:value={s.ssh.domainName} />
        {/snippet}
      </Field>
      <Field label="Utilisateur SSH">
        {#snippet children(id)}
          <input class="w-name" {id} type="text" spellcheck="false" autocapitalize="off" aria-describedby={describedBy(sshList, `${uid}-ssh`)} bind:value={s.ssh.username} />
        {/snippet}
      </Field>
      <PasswordField bind:value={s.ssh.userSecret} what="de l'utilisateur SSH" alerts={at('security.ssh.userSecret')} />
      <div class="stack" style:grid-column="1 / -1">
        <span class="field-label">Taille de la clé RSA <HelpTip help="sshModulus" label="Taille de la clé RSA" /></span>
        <Segmented label="Taille de la clé RSA" options={[{ value: 1024, label: '1024 bits' }, { value: 2048, label: '2048 bits' }]}
          bind:value={() => s.ssh.modulus, (v) => (s.ssh.modulus = v === 1024 ? 1024 : 2048)} />
      </div>
      <FieldAlerts list={sshList} id="{uid}-ssh" />
    </div>
  {/if}
</fieldset>
</Section>
