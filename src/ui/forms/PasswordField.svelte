<script lang="ts">
  import type { Alert } from '../../validation/types';
  import type { HelpKey } from '../help';
  import HelpTip from '../HelpTip.svelte';
  import FieldAlerts from './FieldAlerts.svelte';
  import { describedBy } from './helpers';

  /** what : fin du libellé, par exemple « enable » pour « Mot de passe enable ». */
  let { value = $bindable(), what, help, alerts = [] }: { value: string; what: string; help?: HelpKey; alerts?: Alert[] } = $props();
  let shown = $state(false);
  const id = $props.id();
</script>

<div class="stack">
  <span class="field-label"><label for={id}>Mot de passe {what}</label>{#if help}<HelpTip {help} label="Mot de passe {what}" />{/if}</span>
  <span class="pw-row">
    <input class="w-name" {id} type={shown ? 'text' : 'password'} autocomplete="off" spellcheck="false" autocapitalize="off"
      aria-describedby={describedBy(alerts, `${id}-alerts`)} bind:value />
    <!-- Nom accessible = texte affiché + précision (WCAG 2.5.3) : il change avec lui, sans aria-pressed. -->
    <button type="button" class="small" aria-label="{shown ? 'Masquer' : 'Afficher'} le mot de passe {what}"
      onclick={() => (shown = !shown)}>{shown ? 'Masquer' : 'Afficher'}</button>
  </span>
</div>
<!-- Hors de la colonne du champ : un message ne décale pas les cases voisines. -->
<FieldAlerts list={alerts} id="{id}-alerts" />

<style>
  .pw-row { display: flex; gap: 0.4rem; }
  .pw-row input { flex: 1; min-width: 0; }
  /* Tailles fixes : il garde sa largeur au lieu de remplir la ligne (theme.css, .w-name). */
  :global([data-fit='fixed']) .pw-row input { flex: 0 1 var(--w); }
</style>
