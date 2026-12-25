<script lang="ts">
  import { onMount, tick } from 'svelte';
  import Hero from './Hero.svelte';
  import SettingRow from './SettingRow.svelte';
  import { PROFILES, type OptionId } from './settings-list';
  import { closeWelcome, settings, settingsPage } from './settings.svelte';
  import { startFocus } from './state.svelte';

  /**
   * Préconfiguration (première visite, ou relancée depuis les paramètres) : un profil d'usage, puis deux
   * réglages qui se voient sur cet écran. Chaque choix s'applique tout de suite ; « Passer » rend les réglages d'avant l'ouverture.
   */
  const before = $state.snapshot(settings);
  const SCREEN: OptionId[] = ['theme', 'textSize'];
  let step = $state(1);
  let profile = $state<string>();
  let title = $state<HTMLElement>();
  /** Titre de l'étape : le focus y va en changeant d'étape, le lecteur d'écran l'annonce. */
  let stepTitle = $state<HTMLElement>();
  // Première visite : la page se lit du haut, sans cadre de focus autour du titre.
  onMount(() => { if (settingsPage.open) title?.focus(); });

  function choose(key: string) {
    const values = (k?: string) => PROFILES.find((p) => p.key === k)?.values ?? {};
    // Le profil précédent est défait ; un réglage choisi à la deuxième étape reste.
    const undone = Object.entries(values(profile)).filter(([id, v]) => settings[id as OptionId] === v).map(([id]) => [id, before[id as OptionId]]);
    Object.assign(settings, Object.fromEntries(undone), values(key));
    profile = key;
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
  <Hero id="welcome-title" title="Bienvenue dans Koala" bind:heading={title} />

  <main class="side">
    {#if step === 1}
      <fieldset>
        <legend><h2 tabindex="-1" bind:this={stepTitle}>Comment vas-tu utiliser Koala ?</h2></legend>
        <p class="hint">Koala s’adapte à ta réponse. Tout se change ensuite dans les paramètres.</p>
        {#each PROFILES as p (p.key)}
          <label class="profile">
            <input type="radio" name="profile" value={p.key} checked={profile === p.key} onchange={() => choose(p.key)} />
            <span class="txt"><strong>{p.label}</strong><span class="desc">{p.help}</span></span>
          </label>
        {/each}
      </fieldset>
    {:else}
      <h2 tabindex="-1" bind:this={stepTitle}>Quel affichage te convient ?</h2>
      <p class="hint">Le résultat se voit tout de suite.</p>
      <div class="group">{#each SCREEN as id (id)}<SettingRow {id} />{/each}</div>
    {/if}
    <div class="actions">
      {#if step === 2}<button type="button" class="go back" onclick={() => go(1)}>Retour</button>{/if}
      {#if step === 1}<button type="button" class="cancel" onclick={() => close(false)}>Passer</button>{/if}
      <p class="step">Étape {step} sur 2</p>
      {#if step === 1}
        <button type="button" class="primary" onclick={() => go(2)}>Suivant</button>
      {:else}
        <button type="button" class="primary" onclick={() => close(true)}>Commencer</button>
      {/if}
    </div>
  </main>
</div>

<style>
  /* Même découpe que l'accueil : panneau vert sapin à gauche, contenu sur le fond neutre. */
  .welcome { min-height: 100dvh; display: grid; grid-template-columns: minmax(0, 5fr) minmax(0, 6fr); }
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
  /* Même écart sous le titre et avant la suite aux deux étapes. */
  fieldset .hint { margin-bottom: 0.25rem; }
  h2 + .hint { margin-top: -0.85rem; }
  .group { padding-inline: 1.25rem; border: 1px solid var(--border); border-radius: 8px; background: var(--surface); }
  /* Collés au bas de l'écran : visibles même quand le texte agrandi fait défiler l'étape. */
  .actions { position: sticky; bottom: 0; display: flex; flex-wrap: wrap; align-items: center; gap: 0.6rem; margin-top: 0.75rem; padding-block: 0.6rem; background: var(--bg); }
  .step { margin: 0 0.4rem 0 auto; color: var(--muted); font-size: 0.9rem; }
  @media (forced-colors: active) {
    .profile:has(input:checked) { outline: 2px solid Highlight; }
  }
  @media (max-width: 56.25rem) {
    .welcome { grid-template-columns: 1fr; }
    .side { justify-content: flex-start; }
  }
</style>
