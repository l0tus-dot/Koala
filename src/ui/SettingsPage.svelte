<script lang="ts">
  import { onMount, tick } from 'svelte';
  import { loadDraft } from '../persistence/draft';
  import { saveText } from './config-export';
  import { askConfirm } from './confirm.svelte';
  import { plural } from './devices';
  import Decor from './Decor.svelte';
  import SearchField from './SearchField.svelte';
  import SettingRow from './SettingRow.svelte';
  import Marked from './Marked.svelte';
  import SettingsPreview from './SettingsPreview.svelte';
  import { CATEGORIES, OPTIONS, OPTION_IDS, defaultSettings, valueText, type OptionId } from './settings-list';
  import { ACTIONS, searchSettings, type ResultId } from './settings-search';
  import { exportSettings, forgetRestore, importSettings, restore, settings, settingsPage, undoRestore, undoable, welcome } from './settings.svelte';
  import { app, eraseAll, previousProject } from './state.svelte';

  let title = $state<HTMLElement>();
  let relaunchButton = $state<HTMLButtonElement>();
  onMount(() => {
    forgetRestore();
    if (!settingsPage.relaunch) return title?.focus();
    settingsPage.relaunch = false;
    relaunchButton?.focus();
  });

  let query = $state('');
  const search = $derived(searchSettings(query));
  const titleOf = (key: string) => CATEGORIES.find((c) => c.key === key)!.title;
  /** Une catégorie à la fois ; une recherche montre ce qu'elle trouve partout, le plus pertinent d'abord. */
  let category = $state<string>(settingsPage.relaunch ? 'data' : CATEGORIES[0].key);
  const current = $derived(CATEGORIES.find((c) => c.key === category)!);
  const ids = $derived<ResultId[]>(search ? search.ids
    : [...OPTION_IDS.filter((id) => OPTIONS[id].category === category), ...(category === 'data' ? ['actions' as const] : [])]);
  /** Catégories dont le nom répond à la recherche : proposées après les réglages. */
  const named = $derived(search ? CATEGORIES.filter((c) => search.covers(c.title)) : []);
  let main = $state<HTMLElement>();
  /** Option survolée ou au focus : l'aperçu montre ce qu'elle change. */
  let aim = $state<OptionId | null>(null);
  function pick(key: string) {
    query = '';
    category = key;
    aim = null;
    forgetRestore();
    message = '';
    top = 0;
    scroller().scrollTop = 0;
  }
  // Les meilleurs résultats restent sous les yeux à chaque lettre ; effacer rend la page là où elle était.
  let top = 0;
  /** Fenêtre étroite : c'est la page entière qui défile. */
  const scroller = () => (main && getComputedStyle(main).overflowY !== 'visible' ? main : document.documentElement);
  let searched = false;
  $effect.pre(() => { if (search && !searched) top = scroller().scrollTop; });
  $effect(() => {
    if (search || searched) scroller().scrollTop = search ? 0 : top;
    searched = !!search;
  });
  /** ↓ ou Entrée depuis la recherche : sur le premier résultat, « / » ramène au champ. */
  function onSearchKey(e: KeyboardEvent) {
    if (!search || e.altKey || (e.key !== 'ArrowDown' && e.key !== 'Enter')) return;
    const first = main?.querySelector('[data-option], .block, .named');
    (first?.querySelector<HTMLElement>('input:checked') ?? first?.querySelector<HTMLElement>('input, button'))?.focus();
    e.preventDefault();
  }
  const found = $derived(ids.filter((id) => id !== 'actions').length);
  const answer = $derived(!search ? '' : found ? plural(found, 'paramètre') : ids.length ? `Trouvé dans « ${titleOf('data')} ».` : 'Aucun paramètre trouvé.');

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

  /** Options qui ne sont plus à leur valeur d'origine, dans l'ordre de la page. */
  const origin = defaultSettings();
  const changed = $derived(OPTION_IDS.filter((id) => settings[id] !== origin[id]));
  const said = $derived(undoable());
  const count = (key: string) => changed.filter((id) => OPTIONS[id].category === key).length;
  let changes = $state<HTMLElement>();

  /** Le bouton cliqué disparaît : le focus va au titre de la liste, juste avant « Annuler ». */
  async function putBack(id?: OptionId) {
    if (!id && !(await askConfirm({
      title: 'Rétablir tous les paramètres ?', detail: `${plural(changed.length, 'réglage')} ${changed.length > 1 ? 'reviennent' : 'revient'} à l’origine : ${changed.map((x) => OPTIONS[x].label).join(', ')}. Tes projets ne changent pas.`,
      confirm: 'Tout rétablir', cancel: 'Annuler',
    }))) return;
    restore(id);
    if (!id) renewed++;
    await tick();
    changes?.focus();
  }
  function undo() {
    undoRestore();
    renewed++;
    changes?.focus();
  }

  async function erase() {
    const names = [app.project ?? loadDraft(), previousProject()].flatMap((p) => (p ? [`« ${p.name} »`] : []));
    const ok = await askConfirm({
      title: 'Effacer tout ce que Koala garde dans ce navigateur ?',
      detail: `${names.length > 1 ? `Les projets ${names.join(' et ')}, et tes réglages, seront perdus` : names.length ? `Le projet ${names[0]} et tes réglages seront perdus` : 'Tes réglages seront perdus'}, sans retour possible. Les fichiers déjà téléchargés restent sur ton ordinateur.`,
      confirm: 'Tout effacer', cancel: 'Garder', danger: true,
    });
    if (ok) eraseAll();
  }
  let rail = $state<HTMLElement>();
  let cats = $state<HTMLElement>();
</script>

{#snippet words(text: string, label = false)}<Marked {text} query={(label ? search?.inLabel : search?.inText) ?? ''} />{/snippet}

{#snippet actions()}
  <div class="block">
    <p class="hint">{@render words(ACTIONS.note)}</p>
    <div class="actions">
      <button type="button" onclick={() => saveText(exportSettings(), 'koala-parametres.json', 'application/json')}>{@render words(ACTIONS.export, true)}</button>
      <button type="button" onclick={() => file?.click()}>{@render words(ACTIONS.import, true)}</button>
      <button type="button" class="go" bind:this={relaunchButton} onclick={() => (settingsPage.relaunch = welcome.open = true)}>{@render words(ACTIONS.relaunch, true)}</button>
      <input bind:this={file} type="file" accept=".json" hidden onchange={onFile} aria-label="Fichier de paramètres" />
    </div>
    <p class="msg" role="status">{message}</p>
    <div class="erase">
      <p><strong>{@render words(ACTIONS.erase, true)}</strong><br />{@render words(ACTIONS.eraseNote)}</p>
      <button type="button" class="remove" onclick={erase}>{@render words(ACTIONS.eraseAll, true)}</button>
    </div>
  </div>
{/snippet}

<div class="page">
  <header>
    <button type="button" class="go back" onclick={back}>{app.project ? 'Revenir au projet' : "Revenir à l'accueil"}</button>
    <h1 tabindex="-1" bind:this={title}>Paramètres</h1>
    <div class="search"><SearchField type="search" aria-label="Rechercher un paramètre" placeholder="Thème, taille du texte…" bind:value={query} onkeydown={onSearchKey} /></div>
    <p role="status" class="visually-hidden">{answer}</p>
  </header>

  <nav aria-label="Catégories de paramètres" bind:this={rail}>
    <div class="cats" bind:this={cats}>
      {#each CATEGORIES as c (c.key)}
        <button type="button" aria-current={!search && c.key === category ? 'true' : undefined} onclick={() => pick(c.key)}>{c.title}{#if count(c.key)}<span class="count" aria-hidden="true" title="Réglages changés">{count(c.key)}</span>{/if}</button>
      {/each}
    </div>
  </nav>
  <Decor zone="rail" area="2 / 1 / 3 / 2" host={rail} after={cats} />
  <Decor zone="page" area="2 / 2 / 3 / 3" />

  <main bind:this={main}>
    {#if ids.length}
      <section aria-labelledby="param-title">
        <h2 id="param-title">{search ? 'Résultats' : current.title}<Decor zone="title" /></h2>
        {#if !search && 'intro' in current}<p class="hint">{current.intro}</p>{/if}
        <!-- Après un import, les réglages sont des lignes neuves ; les actions restent, avec leur message à annoncer. -->
        <div>{#each ids as id (id === 'actions' ? id : `${id} ${renewed}`)}
          {#if id === 'actions'}{@render actions()}
          {:else}<SettingRow {id} {search} where={search ? titleOf(OPTIONS[id].category) : undefined} onaim={(x) => (aim = x)} />{/if}
        {/each}</div>
      </section>
    {:else}
      <div class="none">
        <h2>Rien pour « {query.trim()} »</h2>
        <p class="hint">{named.length ? 'Aucun réglage ne porte ce nom, mais une catégorie, oui.' : 'La recherche regarde le début des mots. Essaie un autre mot, ou choisis une catégorie dans le menu.'}</p>
      </div>
    {/if}
    {#if named.length}
      <p class="named">{#each named as c (c.key)}<button type="button" class="go" onclick={() => pick(c.key)}>Catégorie « {c.title} »</button>{/each}</p>
    {/if}
  </main>

  <aside aria-label="Aperçu et changements">
    <SettingsPreview {aim} />
    <div class="changes">
      <h2 id="param-changes" tabindex="-1" bind:this={changes}>Ce que tu as changé{#if changed.length}{' '}({changed.length}){/if}</h2>
      <!-- Toujours là : seul son contenu est annoncé. -->
      <div role="status">{#if said !== null}<p class="undo"><span>Remis à l’origine. {said}</span> <button type="button" class="quiet" onclick={undo}>Annuler</button></p>{/if}</div>
      {#if changed.length}
        <ul aria-labelledby="param-changes">
          {#each changed as id (id)}
            <li>
              <span><strong>{OPTIONS[id].label}</strong><span class="visually-hidden">{' : '}</span> <span class="now">{valueText(id, settings[id])}</span> <span class="visually-hidden">(à l’origine :</span> <s>{valueText(id, origin[id])}</s><span class="visually-hidden">)</span></span>
              <button type="button" class="quiet" onclick={() => putBack(id)}>Remettre{' '}<span class="visually-hidden">« {valueText(id, origin[id])} » {OPTIONS[id].label}</span></button>
            </li>
          {/each}
        </ul>
        <button type="button" class="remove" onclick={() => putBack()}>Tout rétablir</button>
      {:else}
        <p class="hint">Rien : Koala est réglé comme au premier jour.</p>
      {/if}
    </div>
  </aside>
</div>

<style>
  /* Même découpe que l'écran de travail : barre en haut, rail vert à gauche, contenu qui défile. */
  .page { position: relative; height: 100dvh; display: grid; grid-template: auto minmax(0, 1fr) / minmax(12rem, 15rem) clamp(32rem, 46vw - 4rem, 50rem) minmax(0, 1fr); }
  header {
    grid-column: 1 / -1; display: flex; flex-wrap: wrap; align-items: center; gap: 0.5rem 1.25rem; padding: 0.5rem 1rem;
    background: var(--surface); border-bottom: 1px solid var(--border);
  }
  header p { margin: 0; font-size: 0.9rem; color: var(--muted); }
  h1 { font-size: 1.15rem; }
  h1:focus:not(:focus-visible) { outline: none; }
  .search { width: 18rem; max-width: 100%; margin-left: auto; }
  nav { overflow: auto; padding: 1rem 0.75rem; background: var(--rail); color: var(--rail-ink); }
  .cats { display: flex; flex-direction: column; gap: 0.25rem; }
  nav button { display: flex; justify-content: space-between; align-items: center; gap: 0.5rem; padding: 0.5rem 0.6rem; border: 1px solid transparent; background: transparent; color: inherit; text-align: left; }
  nav button[aria-current] { border-color: var(--rail-on-ink); background: var(--rail-on); color: var(--rail-on-ink); font-weight: 600; }
  nav button:not([aria-current]):hover { border-color: color-mix(in srgb, var(--rail-ink) 45%, transparent); background: color-mix(in srgb, var(--rail-ink) 10%, transparent); }
  nav button:focus-visible { outline-color: var(--rail-ink); outline-offset: -2px; }
  .count { padding: 0 0.45rem; border-radius: 9px; background: var(--marker-2); color: var(--marker-ink); font-size: 0.8rem; font-weight: 700; }
  /* position : les textes réservés aux lecteurs d'écran (absolus) n'allongent pas la page. */
  main { position: relative; overflow: auto; padding: 1.75rem 2rem 3rem 2.5rem; }
  section { margin-bottom: 2rem; }
  .none h2 { overflow-wrap: anywhere; }
  .named { display: flex; flex-wrap: wrap; gap: 0.6rem; }
  .block :global(mark) { font-weight: inherit; }
  h2 { margin-bottom: 0.35rem; font-size: 1.65rem; letter-spacing: -0.02em; }
  /* À droite des réglages : ce qu'ils donnent, puis ce qui a changé. Très large : côte à côte. */
  aside {
    container-type: inline-size; min-width: 0; overflow: auto; padding: 1.75rem clamp(1rem, 2vw, 2.5rem) 2rem; border-left: 1px solid var(--border); background: var(--surface);
    display: grid; align-content: start; gap: 1.5rem;
  }
  .changes { min-width: 0; }
  .changes h2 { font-size: 1.05rem; letter-spacing: 0; }
  .changes h2:focus:not(:focus-visible) { outline: none; }
  ul { list-style: none; margin: 0 0 0.75rem; padding: 0; }
  li { display: flex; align-items: center; justify-content: space-between; gap: 0.25rem 1rem; padding: 0.55rem 0; border-top: 1px solid var(--border); }
  li strong { display: block; }
  li s { margin-left: 0.4rem; color: var(--muted); }
  .undo { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 0.25rem 1rem; margin: 0 0 0.6rem; padding: 0.5rem 0.75rem; border-radius: 4px; background: var(--ok-bg); }
  .msg { margin: 0.3rem 0; min-height: 1.3rem; font-size: 0.9rem; }
  .erase { display: flex; flex-wrap: wrap; align-items: center; gap: 0.6rem 1.5rem; padding: 1.1rem 0; border-top: 1px solid var(--border); }
  .erase p { flex: 1 1 16rem; margin: 0; font-size: 0.9rem; }
  /* Très grand écran : l'aperçu et les changements côte à côte, sans étirer l'un ni l'autre. */
  @media (min-width: 137rem) { aside { grid-template-columns: minmax(0, 60rem) minmax(20rem, 1fr); gap: 2.5rem; } }
  /* Écran étroit : tout s'empile et la page défile. Les catégories passent en ligne, l'aperçu reste collé en haut, les changements vont à la fin. */
  @media (max-width: 68rem) {
    .page { display: flex; flex-direction: column; height: auto; min-height: 100dvh; }
    nav { padding: 0.5rem; }
    .cats { flex-flow: row wrap; }
    nav button { padding: 0.35rem 0.6rem; border-color: color-mix(in srgb, var(--rail-ink) 32%, transparent); font-size: 0.9rem; }
    aside { display: contents; }
    aside > :global(.preview) { position: sticky; top: 0; z-index: 2; padding: 0.6rem 1rem; display: grid; grid-template-columns: repeat(auto-fit, minmax(min(20rem, 100%), 1fr)); gap: 0 1rem; border-bottom: 1px solid var(--border); background: var(--surface); }
    aside :global(.preview > h2) { display: none; }
    /* Aperçu collé : un réglage atteint au clavier ne se cache pas dessous. */
    main :global(:is(input, button)), .changes :is(h2, button) { scroll-margin-top: 20rem; }
    main { order: 1; overflow: visible; padding: 1.25rem 1rem; }
    .changes { order: 2; padding: 1.25rem 1rem 2.5rem; border-top: 1px solid var(--border); background: var(--surface); }
    .search { margin-left: 0; flex: 1 1 10rem; }
  }
</style>
