<script lang="ts">
  import type { HelpKey } from '../help';
  import HelpTip from '../HelpTip.svelte';
  import { untrack } from 'svelte';
  import { isUsableVlanId } from '../../model/vlan';

  /**
   * Saisie d'un numéro de VLAN : n'écrit dans value qu'un entier de 1 à 4094 hors 1002 à 1005 (réservés),
   * sinon affiche une erreur en ligne et garde la dernière valeur correcte.
   */
  /** hideLabel : libellé lu par les lecteurs d'écran mais masqué (tableau à en-têtes de colonnes). */
  let { value = $bindable(), text, label, describedby, help, helpLabel, hideLabel = false }:
    { value: number; text: string; label?: string; describedby?: string; help?: HelpKey; helpLabel?: string; hideLabel?: boolean } = $props();
  let error = $state(false);
  let input = $state<HTMLInputElement>();
  const errId = $props.id();

  // Valeur changée de l'extérieur (VLSM, autre champ…) : l'erreur disparaît et le champ affiche la valeur.
  $effect(() => {
    const v = value;
    untrack(() => {
      error = false;
      if (input && Number(input.value) !== v) input.value = v === null || v === undefined ? '' : String(v);
    });
  });

  function onInput(e: Event & { currentTarget: HTMLInputElement }) {
    const raw = e.currentTarget.value.trim();
    const n = Number(raw);
    error = raw === '' || !isUsableVlanId(n);
    if (!error) value = n;
  }

  const ids = $derived([error ? errId : undefined, describedby].filter(Boolean).join(' ') || undefined);
</script>

<div class="field">
  <span class="field-label" class:visually-hidden={hideLabel}><label for="{errId}-input">{text}</label>{#if help}<HelpTip {help} label={text} {helpLabel} />{/if}</span>
  <input id="{errId}-input" type="number" min="1" max="4094" aria-label={label} aria-invalid={error} aria-describedby={ids}
    bind:this={input} value={value} oninput={onInput} />
</div>
{#if error}<p class="field-err" id={errId}>Numéro de VLAN entre 1 et 4094, hors 1002 à 1005.</p>{/if}
