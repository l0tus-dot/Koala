<script lang="ts">
  import { isVlanId } from '../../model/vlan';

  /**
   * Saisie d'un numéro de VLAN : n'écrit dans value qu'un entier de 1 à 4094,
   * sinon affiche une erreur en ligne et garde la dernière valeur correcte.
   */
  let { value = $bindable(), text, label, describedby }:
    { value: number; text: string; label?: string; describedby?: string } = $props();
  let error = $state(false);
  const errId = $props.id();

  function onInput(e: Event & { currentTarget: HTMLInputElement }) {
    const raw = e.currentTarget.value.trim();
    const n = Number(raw);
    error = raw === '' || !isVlanId(n);
    if (!error) value = n;
  }

  const ids = $derived([error ? errId : undefined, describedby].filter(Boolean).join(' ') || undefined);
</script>

<label>{text}
  <input type="number" min="1" max="4094" aria-label={label} aria-invalid={error} aria-describedby={ids}
    value={value} oninput={onInput} />
</label>
{#if error}<p class="field-err" id={errId}>Numéro de VLAN entre 1 et 4094.</p>{/if}
