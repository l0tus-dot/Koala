<script lang="ts" generics="T extends string | number">
  /** Choix court à voir d'un coup d'œil : boutons radio accolés. value absente des options (undefined) : rien n'est coché. */
  let { value = $bindable(), options, label, describedby }:
    { value: T | undefined; options: { value: T; label: string }[]; label: string; describedby?: string } = $props();
  const name = $props.id();
</script>

<div class="segmented" role="radiogroup" aria-label={label} aria-describedby={describedby}>
  {#each options as o (o.value)}
    <label><input type="radio" {name} value={o.value} checked={value === o.value} onchange={() => (value = o.value)} />{o.label}</label>
  {/each}
</div>

<style>
  .segmented {
    display: inline-flex; flex-wrap: wrap; gap: 2px; padding: 2px; max-width: 100%; align-self: start;
    border: 1px solid var(--field-border); border-radius: 8px; background: var(--bg);
  }
  label {
    position: relative; flex: 1 0 auto; justify-content: center; padding: 0.2rem 0.7rem; border-radius: 6px; font-size: 0.9rem;
    min-block-size: var(--target-size); cursor: pointer;
  }
  label:hover { background: color-mix(in srgb, var(--accent) 10%, transparent); }
  /* Choisi : surligné et en gras, comme les choix des paramètres ; la plaque pleine est réservée à l'action principale. */
  label:has(:checked) { background: var(--marker-2); color: var(--marker-ink); font-weight: 700; }
  label:has(:focus-visible) { outline: 3px solid var(--accent); outline-offset: 2px; }
  input { position: absolute; inset: 0; width: 100%; height: 100%; margin: 0; opacity: 0; cursor: pointer; }
  @media (forced-colors: active) { label:has(:checked) { outline: 2px solid Highlight; } }
</style>
