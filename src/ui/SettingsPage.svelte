<script lang="ts">
  import { onMount } from 'svelte';
  import { loadDraft } from '../persistence/draft';
  import { saveText } from './config-export';
  import { askConfirm } from './confirm.svelte';
  import { plural } from './devices';
  import { plain } from './setting-index';
  import Decor from './Decor.svelte';
  import SettingRow from './SettingRow.svelte';
  import { CATEGORIES, OPTIONS, OPTION_IDS, type Option } from './settings-list';
  import { exportSettings, importSettings, resetSettings, settingsPage, welcome } from './settings.svelte';
  import { app, eraseAll } from './state.svelte';

  let title = $state<HTMLElement>();
  let relaunchButton = $state<HTMLButtonElement>();
  onMount(() => {
    if (!settingsPage.relaunch) return title?.focus();
    settingsPage.relaunch = false;
    relaunchButton?.focus();
  });

  let query = $state('');
  const words = $derived(plain(query).split(/\s+/).filter(Boolean));
  const matches = (...texts: (string | undefined)[]) => {
    const all = plain(texts.join(' '));
    return words.every((w) => all.includes(w));
  };
  /** Catégories et leurs options, réduites à celles que la recherche trouve. */
  const groups = $derived(CATEGORIES.map((c) => ({
    ...c,
    intro: 'intro' in c ? c.intro : '',
    ids: OPTION_IDS.filter((id) => {
      const o: Option = OPTIONS[id];
      return o.category === c.key && matches(c.title, o.label, o.help, o.type === 'choice' ? o.options.map((x) => x.label).join(' ') : '');
    }),
    actions: c.key === 'data' && matches('Exporter, importer, rétablir et effacer mes réglages, projet gardé, relancer la préconfiguration'),
  })).filter((g) => g.ids.length || g.actions));
  /** Une catégorie à la fois ; une recherche montre tout ce qu'elle trouve. */
  let category = $state<string>(settingsPage.relaunch ? 'data' : CATEGORIES[0].key);
  const shown = $derived(words.length ? groups : groups.filter((g) => g.key === category));
  let main = $state<HTMLElement>();
  function pick(key: string) {
    query = '';
    category = key;
    if (main) main.scrollTop = 0;
  }
  const found = $derived(groups.reduce((n, g) => n + g.ids.length, 0));

  const said = $derived(!query.trim() ? '' : found ? plural(found, 'paramètre') : groups.length ? `Trouvé dans « ${groups[0].title} ».` : 'Aucun paramètre trouvé.');

  function back() {
    settingsPage.back = true;
    settingsPage.open = false;
  }

  let message = $state('');
  /** Tous les réglages remplacés d'un coup : lignes neuves, une saisie refusée ne reste pas affichée. */
  let renewed = $state(0);
  let file = $state<HTMLInputElement>();

  async function onFile() {
    const chosen = file?.files?.[0];
    if (!chosen || !file) return;
    file.value = '';
    let text = '';
    try {
      text = await chosen.text();
    } catch {
      // Fichier illisible : refusé ci-dessous comme un fichier étranger.
    }
    const r = importSettings(text);
    if (r.ok) renewed++;
    message = !r.ok ? 'Ce fichier ne contient pas de paramètres Koala : rien n’a changé.'
      : r.ignored ? `Paramètres importés, sauf ${plural(r.ignored, 'valeur')} que cette version ne reconnaît pas.` : 'Paramètres importés.';
  }

  async function resetAll() {
    const ok = await askConfirm({
      title: 'Rétablir tous les paramètres ?', detail: 'Toutes les options reviennent à leur valeur d’origine. Tes projets ne changent pas.',
      confirm: 'Tout rétablir', cancel: 'Annuler',
    });
    if (!ok) return;
    resetSettings();
    renewed++;
    message = 'Paramètres d’origine rétablis.';
    resetButton?.focus();
  }
  let resetButton = $state<HTMLButtonElement>();

  async function erase() {
    const name = (app.project ?? loadDraft())?.name;
    const ok = await askConfirm({
      title: 'Effacer tout ce que Koala garde dans ce navigateur ?',
      detail: `${name ? `Le projet « ${name} » et tes réglages seront perdus` : 'Tes réglages seront perdus'}, sans retour possible. Les fichiers déjà téléchargés restent sur ton ordinateur.`,
      confirm: 'Tout effacer', cancel: 'Garder', danger: true,
    });
    if (ok) eraseAll();
  }
  let rail = $state<HTMLElement>();
  let cats = $state<HTMLElement>();
</script>

<div class="page">
  <header>
    <button type="button" onclick={back}>{app.project ? 'Revenir au projet' : "Revenir à l'accueil"}</button>
    <h1 tabindex="-1" bind:this={title}>Paramètres</h1>
    <input type="search" aria-label="Rechercher un paramètre" placeholder="Rechercher" autocomplete="off" spellcheck="false" bind:value={query} />
    <p role="status" class:visually-hidden={!query.trim() || groups.length > 0}>{said}</p>
  </header>

  <nav aria-label="Catégories de paramètres" bind:this={rail}>
    <div class="cats" bind:this={cats}>
      {#each CATEGORIES as c (c.key)}
        <button type="button" aria-current={!words.length && c.key === category ? 'true' : undefined} onclick={() => pick(c.key)}>{c.title}</button>
      {/each}
    </div>
  </nav>
  <Decor zone="rail" area="2 / 1 / 3 / 2" host={rail} after={cats} />
  <Decor zone="page" area="2 / 2 / 3 / 3" />

  <main bind:this={main}>
    {#each shown as g, i (g.key)}
      <section aria-labelledby="param-{g.key}">
        <h2 id="param-{g.key}">{g.title}{#if i === 0}<Decor zone="title" />{/if}</h2>
        {#if g.intro}<p class="hint">{g.intro}</p>{/if}
        {#if g.ids.length}<div class="group">{#key renewed}{#each g.ids as id (id)}<SettingRow {id} />{/each}{/key}</div>{/if}
        {#if g.actions}
          <p class="hint">Tes réglages restent dans ce navigateur. Exporte-les pour les retrouver sur un autre ordinateur.</p>
          <div class="actions">
            <button type="button" onclick={() => saveText(exportSettings(), 'koala-parametres.json', 'application/json')}>Exporter mes paramètres</button>
            <button type="button" onclick={() => file?.click()}>Importer des paramètres</button>
            <button type="button" bind:this={resetButton} onclick={resetAll}>Tout rétablir</button>
            <button type="button" bind:this={relaunchButton} onclick={() => (settingsPage.relaunch = welcome.open = true)}>Relancer la préconfiguration</button>
            <input bind:this={file} type="file" accept=".json" hidden onchange={onFile} aria-label="Fichier de paramètres" />
          </div>
          <p class="msg" role="status">{message}</p>
          <div class="erase">
            <p><strong>Effacer mes données</strong><br />Le projet gardé dans ce navigateur et tous tes réglages. À faire en quittant un ordinateur partagé.</p>
            <button type="button" class="danger" onclick={erase}>Tout effacer</button>
          </div>
        {/if}
      </section>
    {/each}
  </main>
</div>

<style>
  /* Même découpe que l'écran de travail : barre en haut, rail vert à gauche, contenu qui défile. */
  .page { position: relative; height: 100dvh; display: grid; grid-template: auto minmax(0, 1fr) / minmax(13rem, 16rem) 1fr; }
  header {
    grid-column: 1 / -1; display: flex; flex-wrap: wrap; align-items: center; gap: 0.5rem 1.25rem; padding: 0.5rem 1rem;
    background: var(--surface); border-bottom: 1px solid var(--border);
  }
  header p { margin: 0; font-size: 0.9rem; color: var(--muted); }
  h1 { font-size: 1.15rem; }
  h1:focus:not(:focus-visible) { outline: none; }
  input[type='search'] {
    width: 16rem; max-width: 100%; margin-left: auto; padding: 0.4rem 0.6rem; border: 1px solid var(--field-border); border-radius: 6px; background: var(--bg);
  }
  nav { overflow: auto; padding: 1rem 0.75rem; background: var(--rail); color: var(--rail-ink); }
  .cats { display: flex; flex-direction: column; gap: 0.25rem; }
  nav button { padding: 0.5rem 0.6rem; border: 1px solid transparent; background: transparent; color: inherit; text-align: left; }
  nav button[aria-current] { border-color: var(--rail-on-ink); background: var(--rail-on); color: var(--rail-on-ink); font-weight: 600; }
  nav button:not([aria-current]):hover { border-color: color-mix(in srgb, var(--rail-ink) 45%, transparent); background: color-mix(in srgb, var(--rail-ink) 10%, transparent); }
  nav button:focus-visible { outline-color: var(--rail-ink); outline-offset: -2px; }
  /* position : les textes réservés aux lecteurs d'écran (absolus) n'allongent pas la page. */
  main { position: relative; overflow: auto; padding: 1.25rem 2rem 3rem; }
  section { max-width: 52rem; margin-bottom: 2rem; }
  h2 { margin-bottom: 0.5rem; font-size: 1.1rem; }
  .group { border: 1px solid var(--border); border-radius: 8px; background: var(--surface); }
  .group + .hint { margin-top: 1rem; }
  .msg { margin: 0.3rem 0; min-height: 1.3rem; font-size: 0.9rem; }
  .erase {
    display: flex; flex-wrap: wrap; align-items: center; gap: 0.6rem 1.5rem; padding: 0.75rem 1rem; border: 1px solid var(--danger); border-radius: 8px;
  }
  .erase p { flex: 1 1 16rem; margin: 0; font-size: 0.9rem; }
  /* Écran étroit : tout s'empile et la page défile ; les catégories passent en ligne. */
  @media (max-width: 56.25rem) {
    .page { height: auto; grid-template: none / minmax(0, 1fr); }
    nav { padding: 0.5rem; }
    .cats { flex-flow: row wrap; }
    nav button { padding: 0.35rem 0.6rem; border-color: color-mix(in srgb, var(--rail-ink) 32%, transparent); font-size: 0.9rem; }
    main { overflow: visible; padding: 1rem; }
    input[type='search'] { margin-left: 0; flex: 1 1 10rem; }
  }
</style>
