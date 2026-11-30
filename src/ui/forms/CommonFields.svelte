<script lang="ts">
  import Section from './Section.svelte';
  import type { Device } from '../../model/types';
  import type { Alert } from '../../validation/types';
  import { fieldAlerts } from '../state.svelte';
  import FieldAlerts from './FieldAlerts.svelte';
  import { describedBy } from './helpers';
  import PasswordField from './PasswordField.svelte';

  let { device, all }: { device: Device; all: Alert[] } = $props();
  const at = (field: string) => fieldAlerts(all, device.id, field);
  const s = $derived(device.security);
  const uid = $props.id();
  const hostList = $derived(at('hostname'));
  const motdList = $derived(at('motd'));
  const sshList = $derived(at('security.ssh'));
</script>

<Section key="general" title="Général">
<fieldset>
  <legend>Général</legend>
  <div class="entry">
    <label>Nom (hostname) <input type="text" aria-describedby={describedBy(hostList, `${uid}-host`)} bind:value={device.hostname} /></label>
    <label>Bannière (MOTD) <input type="text" aria-describedby={describedBy(motdList, `${uid}-motd`)} bind:value={device.motd} placeholder="Acces reserve" /></label>
    <FieldAlerts list={hostList} id="{uid}-host" />
    <FieldAlerts list={motdList} id="{uid}-motd" />
  </div>
  <div class="checks">
    <label><input type="checkbox" bind:checked={device.noDomainLookup} /> Désactiver la résolution DNS des commandes</label>
    <label><input type="checkbox" bind:checked={device.loggingSync} /> Messages de console synchronisés</label>
    <label><input type="checkbox" bind:checked={device.save} /> Enregistrer la configuration (write memory)</label>
  </div>
</fieldset>
</Section>

<Section key="passwords" title="Mots de passe">
<fieldset>
  <legend>Mots de passe</legend>
  <div class="entry">
    <PasswordField bind:value={s.enableSecret} what="enable" alerts={at('security.enableSecret')} />
    <PasswordField bind:value={s.consolePassword} what="console" alerts={at('security.consolePassword')} />
    {#if !s.ssh.enabled}
      <PasswordField bind:value={s.vtyPassword} what="VTY (accès à distance)" alerts={at('security.vtyPassword')} />
    {/if}
  </div>
  <div class="checks">
    <label><input type="checkbox" bind:checked={s.encryptPasswords} /> Chiffrer les mots de passe (service password-encryption)</label>
  </div>
</fieldset>
</Section>

<Section key="ssh" title="SSH">
<fieldset>
  <legend>SSH</legend>
  <div class="checks">
    <label><input type="checkbox" bind:checked={s.ssh.enabled} /> Activer SSH (remplace le mot de passe VTY)</label>
  </div>
  {#if s.ssh.enabled}
    <div class="entry">
      <label>Nom de domaine <input type="text" aria-describedby={describedBy(sshList, `${uid}-ssh`)} bind:value={s.ssh.domainName} /></label>
      <label>Utilisateur SSH <input type="text" aria-describedby={describedBy(sshList, `${uid}-ssh`)} bind:value={s.ssh.username} /></label>
      <PasswordField bind:value={s.ssh.userSecret} what="de l'utilisateur SSH" alerts={at('security.ssh.userSecret')} />
      <label>Taille de la clé RSA
        <select bind:value={s.ssh.modulus}>
          <option value={1024}>1024 bits</option>
          <option value={2048}>2048 bits</option>
        </select>
      </label>
      <FieldAlerts list={sshList} id="{uid}-ssh" />
    </div>
  {/if}
</fieldset>
</Section>
