<script lang="ts">
  import { spotlight } from './motion/motion';
  import { onMount, tick } from 'svelte';
  import { newProject } from '../model/factories';
  import { loadDraft } from '../persistence/draft';
  import { APP_VERSION, BUILD_DATE } from '../version';
  import Decor from './Decor.svelte';
  import Hero from './Hero.svelte';
  import ExampleList from './ExampleList.svelte';
  import { EXAMPLES, type Example } from './examples';
  import OpenFile from './OpenFile.svelte';
  import SettingsButton from './SettingsButton.svelte';
  import { confirmReplace, createDevice, hasPasswords, keptCopy, openProject, previousProject, resumePrevious, startFocus } from './state.svelte';
  import { plural } from './devices';

  let draft = $state.raw(loadDraft());
  let previous = $state.raw(previousProject());
  /** Quitté dans cet onglet : repris tel quel, mots de passe compris. */
  const copy = $derived(draft && keptCopy());
  let opener = $state<ReturnType<typeof OpenFile>>();
  let title = $state<HTMLElement>();

  // Retour par « Accueil » : le focus va sur le titre, le lecteur d'écran annonce le changement d'écran.
  onMount(() => {
    if (!startFocus.pending) return;
    startFocus.pending = false;
    title?.focus();
  });

  async function startProject() {
    if (await confirmReplace()) openProject(newProject('Mon projet', 'project'));
  }
  async function startExample(e: Example) {
    if (!(await confirmReplace())) return;
    openProject(e.open());
    // La liste dépasse un petit écran : le projet s'ouvre en haut, pas là où l'on avait défilé.
    await tick();
    document.documentElement.scrollTop = 0;
  }
  let examples = $state(false);
  let ask = $state<HTMLElement>();
  /** Hauteur du titre avant d'ouvrir la liste : la colonne n'est pas recentrée, le bouton reste sous la souris. */
  let hold = $state(0);

  function toggleExamples() {
    if (!examples) hold = ask?.offsetTop ?? 0;
    examples = !examples;
  }
  let singleChoice = $state(false);

  async function startSingle(kind: 'switch' | 'router') {
    if (!(await confirmReplace())) return;
    const p = newProject('Équipement seul', 'single');
    p.devices.push(createDevice(kind));
    openProject(p);
  }
</script>

<!-- Un autre onglet a gardé son travail : « Reprendre » propose celui-là, pas une ancienne copie. -->
<svelte:window onstorage={() => { draft = loadDraft(); previous = previousProject(); }} onresize={() => (hold = 0)} />

<!-- Deux zones : à gauche ce que fait Koala (marque, phrase, schéma décoratif), à droite les actions. -->
<div class="start">
  <Hero id="start-title" title="Koala" bind:heading={title} />

  <Decor zone="page" area="1 / 2 / 2 / 3" />
  <main class="side" class:held={examples && hold > 0} style:--hold="{hold}px">
    <h2 bind:this={ask}>Que veux-tu faire ?<Decor zone="title" /></h2>
    {#if draft}
      <button class="act main" title={hasPasswords(copy) ? 'Les mots de passe restent tant que cet onglet est ouvert.' : 'Gardé dans ce navigateur, sauf les mots de passe.'} aria-labelledby="start-resume" aria-describedby="start-resume-desc" onclick={() => draft && openProject(copy ?? draft, true)}>
        <svg class="ic" viewBox="0 0 28 28" aria-hidden="true" focusable="false"><g fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M5 14a9 9 0 1 0 3-6.7" /><path d="M5 5v4h4" /></g></svg>
        <span class="txt"><strong id="start-resume">Reprendre « {draft.name} »</strong>
          <span class="desc" id="start-resume-desc">{plural(draft.vlans.length, 'VLAN')} · {plural(draft.devices.length, 'équipement')}{draft.hosts?.length ? ` · ${plural(draft.hosts.length, 'machine')}` : ''} · {hasPasswords(copy) ? 'mots de passe compris jusqu’à la fermeture de l’onglet' : 'sans les mots de passe'}</span></span>
        {@render chevron()}
      </button>
    {/if}
    {#if previous}
      {@const p = previous}
      <button class="quiet previous" title="Projet remplacé en dernier, gardé dans ce navigateur sans ses mots de passe" onclick={() => resumePrevious(p)}>Revenir à « {p.name} »</button>
    {/if}
    <button class="act spot" {@attach spotlight} class:main={!draft} aria-labelledby="start-project" aria-describedby="start-project-desc" onclick={startProject}>
      <svg class="ic" viewBox="0 0 28 28" aria-hidden="true" focusable="false"><g fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><rect x="3" y="4" width="22" height="7" rx="2" /><rect x="3" y="17" width="9" height="7" rx="2" /><rect x="16" y="17" width="9" height="7" rx="2" /><path d="M8 11v6M20 11v6" /></g></svg>
      <span class="txt"><strong id="start-project">Nouveau projet</strong>
        <span class="desc" id="start-project-desc">Des VLANs, des switchs et des routeurs reliés entre eux</span></span>
      {@render chevron()}
    </button>
    <button class="act spot" {@attach spotlight} aria-labelledby="start-single" aria-describedby="start-single-desc" aria-expanded={singleChoice}
      aria-controls={singleChoice ? 'single-choice' : undefined} onclick={() => (singleChoice = !singleChoice)}>
      <svg class="ic" viewBox="0 0 28 28" aria-hidden="true" focusable="false"><g fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><rect x="3" y="9" width="22" height="10" rx="2" /><path d="M7 14h2M11 14h2M15 14h2M19 14h2" /></g></svg>
      <span class="txt"><strong id="start-single">Un seul équipement</strong>
        <span class="desc" id="start-single-desc">Un switch ou un routeur, pour un exercice rapide</span></span>
      {@render chevron(singleChoice)}
    </button>
    {#if singleChoice}
      <div class="kinds" id="single-choice" role="group" aria-label="Type d'équipement">
        <button onclick={() => startSingle('switch')}>Un switch</button>
        <button onclick={() => startSingle('router')}>Un routeur</button>
      </div>
    {/if}
    <button class="act spot" {@attach spotlight} aria-labelledby="start-example" aria-describedby="start-example-desc" aria-expanded={examples}
      aria-controls={examples ? 'example-list' : undefined} onclick={toggleExamples}>
      <svg class="ic" viewBox="0 0 28 28" aria-hidden="true" focusable="false"><g fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M3 14s4-7 11-7 11 7 11 7-4 7-11 7S3 14 3 14z" /><circle cx="14" cy="14" r="3" /></g></svg>
      <span class="txt"><strong id="start-example">Voir un exemple</strong>
        <span class="desc" id="start-example-desc">{EXAMPLES.length} réseaux déjà configurés, du plus simple au plus complexe</span></span>
      {@render chevron(examples)}
    </button>
    {#if examples}<div class="examples" id="example-list"><ExampleList onpick={startExample} /></div>{/if}
    <button class="act spot" {@attach spotlight} aria-labelledby="start-open" aria-describedby="start-open-desc" onclick={(e) => opener?.open(e.currentTarget)}>
      <svg class="ic" viewBox="0 0 28 28" aria-hidden="true" focusable="false"><path d="M4 7h7l2 2h11v12H4z" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round" /></svg>
      <span class="txt"><strong id="start-open">Ouvrir un projet</strong>
        <span class="desc" id="start-open-desc">Un fichier .json, à choisir ou à glisser dans la fenêtre</span></span>
      {@render chevron()}
    </button>
    <OpenFile bind:this={opener} />
    <div class="foot"><SettingsButton /><p class="version" title="Construite le {BUILD_DATE}">Version {APP_VERSION}<span class="visually-hidden">, construite le {BUILD_DATE}</span></p></div>
  </main>
</div>

{#snippet chevron(open = false)}
  <svg class="chev" class:open viewBox="0 0 16 16" aria-hidden="true" focusable="false"><path d="M6 4l4 4-4 4" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" /></svg>
{/snippet}

<style>
  /* Accueil en deux zones : panneau vert sapin (le rail élargi) et actions sur le fond neutre. */
  .start { position: relative; min-height: 100dvh; display: grid; grid-template-columns: minmax(0, 5fr) minmax(0, 6fr); }
  .side {
    position: relative; padding: clamp(2rem, 6vh, 4rem) clamp(1.5rem, 4vw, 4rem); display: flex; flex-direction: column; justify-content: center;
    gap: 0.85rem; max-width: 44rem;
  }
  h2 { font-size: 1.6rem; letter-spacing: -0.01em; margin-bottom: 0.4rem; }
  .act {
    display: grid; grid-template-columns: 2.5rem 1fr 1rem; align-items: center; gap: 0.9rem; width: 100%; text-align: left;
    padding: 0.85rem 1rem; border: 1px solid var(--border); border-radius: 8px; background: var(--surface);
    transition: border-color var(--motion-fast), transform var(--motion-fast);
  }
  .act:hover { border-color: var(--accent); }
  .txt { display: flex; flex-direction: column; gap: 0.1rem; min-width: 0; }
  .txt strong { font-size: 1.05rem; }
  .desc { color: var(--muted); font-size: 0.9rem; }
  .ic { width: 1.75rem; height: 1.75rem; color: var(--accent); }
  .chev { width: 1rem; height: 1rem; color: var(--muted); transition: transform var(--motion-fast); }
  .chev.open { transform: rotate(90deg); }
  .act.main { background: var(--accent); border-color: var(--accent); color: var(--accent-text); }
  .act.main .ic, .act.main .desc, .act.main .chev { color: var(--accent-text); }
  .act.main:hover { border-color: var(--text); }
  .previous { align-self: start; justify-self: start; }
  .kinds { display: flex; flex-wrap: wrap; gap: 0.6rem; padding-left: 3.4rem; }
  .side.held { justify-content: flex-start; padding-top: var(--hold); }
  .examples { padding-left: 3.4rem; }
  .foot { display: flex; flex-wrap: wrap; align-items: center; gap: 0.6rem 1rem; margin-top: 1.5rem; }
  .version { margin: 0; color: var(--muted); font-size: 0.8rem; }
  /* Écran étroit : le panneau passe au-dessus, plus compact. */
  @media (max-width: 56.25rem) {
    .start { grid-template-columns: 1fr; }
    .side { justify-content: flex-start; }
  }
  @media (max-width: 600px) {
    .examples { padding-left: 0; }
  }
</style>
