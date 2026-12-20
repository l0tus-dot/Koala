<script lang="ts">
  import { onMount, tick } from 'svelte';
  import { KOALA } from './logo';
  import SettingRow from './SettingRow.svelte';
  import { PROFILES, type OptionId } from './settings-list';
  import { closeWelcome, settings, settingsPage } from './settings.svelte';
  import { startFocus } from './state.svelte';

  /**
   * Préconfiguration (première visite, ou relancée depuis les paramètres) : un profil d'usage, puis quelques
   * réglages d'écran. Chaque choix s'applique tout de suite ; « Passer » rend les réglages d'avant l'ouverture.
   */
  const before = $state.snapshot(settings);
  const SCREEN: OptionId[] = ['theme', 'textSize', 'outputPosition', 'fitSpace'];
  let step = $state(1);
  let profile = $state<string>();
  let title = $state<HTMLElement>();
  /** Titre de l'étape : le focus y va en changeant d'étape, le lecteur d'écran l'annonce. */
  let stepTitle = $state<HTMLElement>();
  onMount(() => title?.focus());

  function choose(key: string) {
    profile = key;
    // Depuis les réglages d'avant : changer de profil défait le précédent.
    Object.assign(settings, before, PROFILES.find((p) => p.key === key)?.values);
  }
  async function go(n: number) {
    step = n;
    await tick();
    stepTitle?.focus();
  }
  function close(keep: boolean) {
    if (!keep) Object.assign(settings, before);
    // Accueil (première visite) : le focus va sur son titre ; page « Paramètres » : elle le fait elle-même.
    if (!settingsPage.open) startFocus.pending = true;
    closeWelcome();
  }
</script>

<div class="welcome">
  <section class="hero" aria-labelledby="welcome-title">
    <div class="brand">
      <svg class="logo" viewBox="0 0 256 256" aria-hidden="true" focusable="false"><path fill="currentColor" fill-rule="evenodd" transform="translate(-5.25 -1.09) scale(1.041)" d={KOALA} /></svg>
      <h1 id="welcome-title" tabindex="-1" bind:this={title}>Bienvenue dans Koala</h1>
    </div>
    <p class="lead">Deux questions pour régler Koala à ta façon. Tout se change ensuite dans les paramètres.</p>
    <p class="pill">Étape {step} sur 2</p>
  </section>

  <main class="side">
    {#if step === 1}
      <fieldset>
        <legend><h2 tabindex="-1" bind:this={stepTitle}>Comment vas-tu utiliser Koala ?</h2></legend>
        {#each PROFILES as p (p.key)}
          <label class="profile">
            <input type="radio" name="profile" value={p.key} checked={profile === p.key} onchange={() => choose(p.key)} />
            <span class="txt"><strong>{p.label}</strong><span class="desc">{p.help}</span></span>
          </label>
        {/each}
      </fieldset>
      <p class="hint">Sans choix, les réglages d’origine restent.</p>
    {:else}
      <h2 tabindex="-1" bind:this={stepTitle}>Ton écran</h2>
      <p class="hint">Chaque changement se voit tout de suite.</p>
      <div class="group">{#each SCREEN as id (id)}<SettingRow {id} />{/each}</div>
    {/if}
    <div class="actions">
      {#if step === 2}<button type="button" class="go back" onclick={() => go(1)}>Retour</button>{/if}
      <button type="button" class="cancel" onclick={() => close(false)}>Passer</button>
      {#if step === 1}
        <button type="button" class="primary" onclick={() => go(2)}>Suivant</button>
      {:else}
        <button type="button" class="primary" onclick={() => close(true)}>Terminer</button>
      {/if}
    </div>
  </main>
</div>

<style>
  /* Même découpe que l'accueil : panneau vert sapin à gauche, contenu sur le fond neutre. */
  .welcome { min-height: 100dvh; display: grid; grid-template-columns: minmax(0, 5fr) minmax(0, 6fr); }
  .hero {
    background: var(--rail); color: var(--rail-ink); padding: clamp(2rem, 6vh, 4rem) clamp(1.5rem, 4vw, 3.5rem) 2rem;
    display: flex; flex-direction: column; gap: 1.4rem;
  }
  .brand { display: flex; align-items: center; gap: 0.9rem; }
  .logo { width: 3.5rem; height: 3.5rem; flex: none; }
  h1 { font-size: 2.2rem; letter-spacing: -0.02em; line-height: 1.1; }
  h1:focus { outline: none; }
  h1:focus-visible { outline: 3px solid var(--rail-ink); outline-offset: 4px; }
  .lead { margin: 0; font-size: 1.25rem; line-height: 1.35; font-weight: 600; max-width: 26ch; }
  .pill {
    margin: auto 0 0; align-self: flex-start; padding: 0.35rem 0.8rem; font-size: 0.85rem; color: var(--rail-muted);
    border: 1px solid color-mix(in srgb, var(--rail-ink) 35%, transparent); border-radius: 999px;
  }
  .side { padding: clamp(2rem, 6vh, 4rem) clamp(1.5rem, 4vw, 4rem); display: flex; flex-direction: column; justify-content: center; gap: 0.85rem; max-width: 44rem; }
  h2 { font-size: 1.6rem; letter-spacing: -0.01em; margin-bottom: 0.4rem; }
  h2:focus:not(:focus-visible) { outline: none; }
  fieldset { display: grid; gap: 0.6rem; border: none; padding: 0; margin: 0; }
  legend { padding: 0; }
  .profile {
    display: grid; grid-template-columns: auto 1fr; align-items: start; gap: 0.8rem; padding: 0.85rem 1rem; cursor: pointer;
    border: 1px solid var(--border); border-radius: 8px; background: var(--surface);
  }
  .profile:hover { border-color: var(--accent); }
  /* Choisi : bordure doublée, pas seulement une couleur. */
  .profile:has(input:checked) { border-color: var(--accent); box-shadow: inset 0 0 0 1px var(--accent); }
  .profile input { margin: 0.25rem 0 0; accent-color: var(--accent); width: 1.1rem; height: 1.1rem; }
  .txt { display: flex; flex-direction: column; gap: 0.15rem; }
  .txt strong { font-size: 1.05rem; }
  .desc { color: var(--muted); font-size: 0.9rem; }
  .hint { margin: 0; color: var(--muted); font-size: 0.9rem; }
  .group { padding-inline: 1.25rem; border: 1px solid var(--border); border-radius: 8px; background: var(--surface); }
  /* Collés au bas de l'écran : visibles même quand le texte agrandi fait défiler l'étape. */
  .actions { position: sticky; bottom: 0; display: flex; flex-wrap: wrap; gap: 0.6rem; margin-top: 0.75rem; padding-block: 0.6rem; background: var(--bg); }
  .actions .primary { margin-left: auto; }
  @media (forced-colors: active) {
    .profile:has(input:checked) { outline: 2px solid Highlight; }
  }
  @media (max-width: 56.25rem) {
    .welcome { grid-template-columns: 1fr; }
    .side { justify-content: flex-start; }
  }
</style>
