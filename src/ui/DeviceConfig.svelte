<script lang="ts">
  import { onDestroy, type Snippet } from 'svelte';
  import { copiedState } from './motion/copied.svelte';
  import CopyLabel from './motion/CopyLabel.svelte';
  import { unfold } from './motion/motion';
  import { renderConfig } from '../generators/render';
  import type { Block } from '../generators/types';
  import type { Device } from '../model/types';
  import { FAILED, configText, confirmDespiteErrors, fileWord, saveText } from './config-export';
  import { deviceName, deviceStatus, plural } from './devices';
  import { hasSecret, highlightLine, maskSecret } from './highlight';
  import { fiberOf, lineVlans } from './fibres';
  import { dismiss } from './dismiss';
  import PasteNotes from './PasteNotes.svelte';
  import { excludedBlocks, setBlockIncluded } from './output-prefs.svelte';
  import { settings } from './settings.svelte';
  import { alerts, app, projectSnapshot } from './state.svelte';

  /**
   * Configuration d'un équipement : actions, puis blocs (null si la génération a échoué). options : panneau placé
   * au-dessus des blocs. nested : sur la page « Configurations », où les actions portent le nom de l'équipement ;
   * folded : seulement ses actions, sans les blocs (zone bodyId) ; head, tail : avant et après ses actions, sur la même ligne.
   */
  let { device, blocks, nested = false, folded = false, bodyId, options, head, tail }:
    { device: Device; blocks: Block[] | null; nested?: boolean; folded?: boolean; bodyId?: string; options?: Snippet; head?: Snippet; tail?: Snippet } = $props();

  /** Erreurs de l'équipement : rappelées à côté des boutons, confirmées avant de copier ou télécharger. */
  const errorCount = $derived(deviceStatus(alerts(), device.id).errors);
  const confirmErrors = (verb: 'Copier' | 'Télécharger') =>
    confirmDespiteErrors(verb, deviceName(device), (list) => deviceStatus(list, device.id).errors);

  /** Blocs de l'équipement exclus de la copie et du téléchargement. */
  const excluded = $derived(excludedBlocks[device.id] ?? []);
  /** Blocs affichés et exclus (un bloc exclu devenu vide n'est plus compté). */
  const excludedShown = $derived((blocks ?? []).filter((b) => excluded.includes(b.id)));
  /** SSH gardé sans le bloc de base : crypto key generate rsa exige un nom d'équipement. */
  const sshWithoutBase = $derived(excluded.includes('base') && (blocks ?? []).some((b) => b.id === 'ssh' && !excluded.includes('ssh')));
  const NONE = 'Aucun bloc inclus : rien à copier ni à télécharger.';

  /** Explications ouvertes ou repliées à la main, par identifiant de bloc ; sinon, le réglage des paramètres. */
  let opened = $state<Record<string, boolean>>({});
  const isOpen = (id: string) => opened[id] ?? settings.explanations;
  const allOpen = $derived((blocks ?? []).length > 0 && (blocks ?? []).every((b) => isOpen(b.id)));
  function toggleAll() {
    const next = !allOpen;
    opened = Object.fromEntries((blocks ?? []).map((b) => [b.id, next]));
  }

  /** Panneau à côté du formulaire : consignes, options et explications rangées dans un menu. */
  let more = $state(false);
  let moreButton = $state<HTMLButtonElement>();
  function closeMore(back: boolean) {
    if (!more) return;
    more = false;
    if (back) moreButton?.focus();
  }

  let message = $state('');
  const copied = copiedState();
  onDestroy(copied.clear);
  /** Change à chaque modification de la configuration : une copie encore en cours ne doit plus annoncer l'ancien texte. */
  let version = 0;
  /** Configuration à copier à la main quand le presse-papiers refuse ; null sinon. */
  let manual = $state<string | null>(null);
  let manualArea = $state<HTMLTextAreaElement>();
  // Autre équipement, commentaires ou toute modification : message et zone de copie deviennent périmés.
  $effect(() => {
    void device.id;
    void settings.comments;
    void blocks;
    void excluded;
    version++;
    copied.clear();
    message = '';
    manual = null;
  });
  $effect(() => {
    if (manual === null || !manualArea) return;
    manualArea.focus();
    manualArea.select();
  });

  /** Configuration à copier ou télécharger, générée depuis la copie partagée du projet. */
  function currentConfig(): string | null {
    const project = projectSnapshot();
    const d = project?.devices.find((x) => x.id === device.id);
    if (!project || !d) return null;
    if (blocks && blocks.length > 0 && excludedShown.length === blocks.length) {
      message = NONE;
      return null;
    }
    const text = configText(project, d);
    if (text === null) message = FAILED;
    return text;
  }

  async function writeClipboard(text: string, done: string, key: string) {
    const started = version;
    try {
      await navigator.clipboard.writeText(text);
      if (started !== version) return;
      manual = null;
      message = hasSecret(text) ? `${done} Mots de passe en clair dans le presse-papiers.` : done;
      copied.show(key);
    } catch {
      // Refus, ou presse-papiers absent (page non sécurisée) : texte complet sélectionné, prêt pour Ctrl+C.
      manual = text;
      message = `Copie impossible : la configuration est sélectionnée ci-dessous${settings.hideSecrets && hasSecret(text) ? ' (invisible, elle contient les mots de passe)' : ''}, copie-la avec Ctrl+C.${!settings.hideSecrets && hasSecret(text) ? ' Elle contient des mots de passe en clair.' : ''}`;
    }
  }

  async function copy() {
    if (!(await confirmErrors('Copier'))) return;
    const text = currentConfig();
    if (text !== null) await writeClipboard(text, 'Configuration copiée : colle-la sur un équipement vierge.', 'all');
  }

  /** Un bloc seul, prêt à coller : même rendu que la configuration entière (enable, puis configure terminal … end s'il le faut). */
  async function copyBlock(b: Block) {
    if (!(await confirmErrors('Copier'))) return;
    // SSH seul : la clé RSA exige le nom d'équipement, qui est dans le bloc de base.
    const after = b.id === 'ssh' ? ' À coller après le bloc de base (nom de l’équipement).' : '';
    await writeClipboard(renderConfig([b], { comments: settings.comments }), `Bloc « ${b.title} » copié.${after}`, b.id);
  }

  async function download() {
    if (!(await confirmErrors('Télécharger'))) return;
    const text = currentConfig();
    if (text === null) return;
    saveText(text, `${fileWord(device)}.txt`);
    message = `${fileWord(device)}.txt téléchargé${hasSecret(text) ? ', mots de passe en clair : ne le partage pas' : ''}.`;
  }
</script>

<!-- Précision lue par les lecteurs d'écran quand plusieurs équipements sont à l'écran. -->
{#snippet whose()}{#if nested}{' '}<span class="visually-hidden">({deviceName(device)})</span>{/if}{/snippet}

{#snippet toggle()}
  {#if (blocks ?? []).length > 0}
    <button type="button" class="small" aria-pressed={allOpen} title={allOpen ? 'Replier toutes les explications' : 'Déplier toutes les explications'} onclick={toggleAll}>Explications{@render whose()}</button>
  {/if}
{/snippet}

{#snippet status()}<p class="msg" role="status">{message}</p>{/snippet}

<div class="output" class:slim={!nested} class:numbered={settings.lineNumbers} data-size={settings.codeSize}>
  <div class="bar">
  {@render head?.()}
  <div class="toolbar" role="group" aria-label={nested ? `Actions sur ${deviceName(device)}` : 'Actions sur la configuration'}>
    <button type="button" class:small={nested} class:primary={!nested} onclick={copy}><CopyLabel done={copied.key === 'all'} />{@render whose()}</button>
    <button type="button" class="small" onclick={download}>Télécharger .txt{@render whose()}</button>
    {#if nested}{#if !folded}{@render toggle()}{/if}{:else}
      <div class="more" {@attach dismiss(closeMore)}>
        <button bind:this={moreButton} type="button" class="small" aria-label="Réglages de la configuration" title="Avant de coller, options, explications" aria-expanded={more} aria-controls="config-more" onclick={() => (more = !more)}>
          <svg viewBox="0 0 16 16" aria-hidden="true" focusable="false"><circle cx="3" cy="8" r="1.4" /><circle cx="8" cy="8" r="1.4" /><circle cx="13" cy="8" r="1.4" /></svg></button>
        <div id="config-more" hidden={!more}>
          {@render toggle()}
          <PasteNotes devices={[device]} />
          {@render options?.()}
        </div>
      </div>
      {#if errorCount}<span class="errors">{plural(errorCount, 'erreur')} sur cet équipement</span>{/if}{/if}
  </div>
  {@render tail?.()}
  </div>
  {@render status()}
  {#if manual !== null}
    <textarea bind:this={manualArea} class="manual" class:concealed={settings.hideSecrets && hasSecret(manual)} readonly rows="10" aria-label={nested ? `Configuration de ${deviceName(device)} à copier` : 'Configuration à copier'} value={manual}></textarea>
  {/if}
  {#if blocks === null}
    <p class="field-err" role="alert">{FAILED}</p>
  {/if}
  {#if excludedShown.length}
    <p class="excluded-note">{plural(excludedShown.length, 'bloc')} {excludedShown.length > 1 ? 'exclus' : 'exclu'} de la copie et du téléchargement.
      {#if sshWithoutBase}Sans le bloc de base, SSH échouera sur un équipement vierge (il faut le nom de l’équipement).{/if}</p>
  {/if}
  {#if !settings.hideSecrets && (hasSecret(manual ?? '') || (!folded && (blocks ?? []).some((b) => hasSecret(b.lines.join('\n')))))}
    <p class="print-secret">Cette page contient des mots de passe en clair : ne la partage pas.</p>
  {/if}
  {#if !folded}<div class="blocks" id={bodyId} transition:unfold>
  {#each blocks ?? [] as b (b.id)}
    {@const fibers = settings.colors ? lineVlans(b.lines).map((id) => (id === null ? null : fiberOf(app.project?.vlans ?? [], id))) : []}
    {@const included = !excluded.includes(b.id)}
    <article data-block={b.id} class:excluded={!included}>
      <div class="bhead">
        <label class="incl" title="Inclure ce bloc dans la copie et le fichier"><input type="checkbox" checked={included} onchange={(e) => setBlockIncluded(device.id, b.id, e.currentTarget.checked)} />
          <span class="visually-hidden">Inclure le bloc {b.title}</span>{@render whose()}</label>
        <svelte:element this={nested ? 'h4' : 'h3'} class="btitle">{b.title}</svelte:element>
        <button type="button" class="quiet" onclick={() => copyBlock(b)}><CopyLabel done={copied.key === b.id} />{' '}<span class="visually-hidden">le bloc {b.title}</span>{@render whose()}</button>
        <details open={isOpen(b.id)} ontoggle={(e) => (opened[b.id] = e.currentTarget.open)}>
          <summary title={nested ? undefined : 'Explication'}><span class:visually-hidden={!nested}>Explication</span></summary>
          <p>{b.explanation}</p>
        </details>
      </div>
      <!-- Une ligne par <span> (numérotées en CSS) ; le texte reste exactement celui de la configuration. -->
      <pre>{#each settings.hideSecrets ? b.lines.map(maskSecret) : b.lines as line, i}{#if i > 0}{'\n'}{/if}<span class="line" data-fiber={fibers[i] ?? undefined} style:--strand={fibers[i] ? `var(--fiber-${fibers[i]})` : null}>{#if settings.colors}{#each highlightLine(line) as t}{#if t.kind === 'plain'}{t.text}{:else}<span class="tok-{t.kind}">{t.text}</span>{/if}{/each}{:else}{line}{/if}</span>{/each}</pre>
    </article>
  {/each}
  </div>{/if}
</div>

<style>
  /* À l'impression seulement : à l'écran, les messages de copie et de téléchargement le disent. */
  .print-secret { display: none; font-weight: 700; }
  @media print { .print-secret { display: block; } }
  .toolbar { display: flex; flex-wrap: wrap; gap: 0.5rem; }
  .errors { align-self: center; font-size: 0.85rem; font-weight: 600; color: var(--danger); }
  /* Menu « ⋯ » : sous les boutons, sur toute la largeur du panneau. */
  .slim .toolbar { position: relative; gap: 0.35rem; }
  .more > button { display: grid; place-items: center; height: 100%; min-width: 40px; }
  .more svg { width: 1.1rem; height: 1.1rem; fill: currentColor; }
  #config-more:not([hidden]) {
    position: absolute; z-index: 5; top: calc(100% + 0.35rem); left: 0; right: 0; display: grid; justify-items: start; gap: 0.7rem; padding: 0.8rem;
    background: var(--surface); border: 1px solid var(--field-border); border-radius: 8px; box-shadow: 0 8px 24px rgb(0 0 0 / 0.16);
  }
  #config-more > :global(*) { max-width: 100%; }
  #config-more > :global(.options) { justify-self: stretch; }
  /* Place toujours réservée : rien ne saute après « Copier ». Page « Configurations » : la ligne ne s'ajoute qu'avec un message. */
  .msg { margin: 0.3rem 0 0; min-height: 1.25rem; font-size: 0.85rem; }
  .output:not(.slim) .bar { display: flex; flex-wrap: wrap; align-items: center; gap: 0.4rem 0.75rem; }
  .output:not(.slim) .msg:empty { margin: 0; min-height: 0; }
  .manual { margin-top: 0.5rem; width: 100%; box-sizing: border-box; font-family: ui-monospace, 'Cascadia Mono', Consolas, monospace; font-size: 0.85rem; }
  /* Mots de passe masqués (paramètres) : le vrai texte est là pour Ctrl+C, mais invisible à l'écran, même sélectionné. */
  .concealed, .concealed::selection { color: transparent; forced-color-adjust: none; }
  /* Marges des blocs comptées dans sa hauteur : sinon elles sautent à la fin du dépliage. */
  .blocks { display: flow-root; }
  article { margin: 1.4rem 0; }
  .bhead { display: flex; flex-wrap: wrap; align-items: center; gap: 0.25rem 0.6rem; margin: 0 0 0.2rem; }
  .btitle { font-size: 0.95rem; margin: 0; flex: 1 1 8rem; }
  .incl { display: inline-flex; align-items: center; gap: 0.3rem; font-size: 0.85rem; color: var(--muted); }
  .excluded-note { margin: 0.4rem 0 0; font-size: 0.85rem; color: var(--warn); }
  /* Bloc exclu : estompé et barré d'un trait à gauche, pas seulement par la couleur. */
  article.excluded pre { opacity: 0.5; border-left: 3px dashed var(--border); }
  article.excluded .btitle { text-decoration: line-through; color: var(--muted); }
  details { flex: 1 0 100%; order: 1; font-size: 0.85rem; color: var(--muted); }
  /* Panneau allégé : case, « ? » et « Copier » d'un bloc au survol ou au clavier ; un bloc exclu garde sa case, une explication ouverte son « ? ». */
  .slim .bhead { position: relative; flex-wrap: nowrap; gap: 0.25rem; }
  .slim .bhead:has(details[open]) { flex-wrap: wrap; }
  .slim .btitle { order: -1; flex: 1 1 0; }
  .slim details { flex: none; order: 0; }
  .slim details[open] { flex: 1 0 100%; order: 1; }
  /* Ouvert, le « ? » reste sous le pointeur. */
  .slim details[open] summary { position: absolute; top: 0; right: 0; }
  .slim .bhead:has(details[open]) > button { margin-right: 2.1rem; }
  .slim summary { display: inline-grid; place-items: center; width: 1.5rem; height: 1.5rem; border: 1.5px solid var(--field-border); border-radius: 50%; font-weight: 700; cursor: pointer; list-style: none; }
  .slim summary::-webkit-details-marker { display: none; }
  .slim summary::after { content: '?' / ''; }
  @media (hover: hover) {
    .slim article:not(:hover, :focus-within) :is(.bhead > button, details:not([open])), .slim article:not(:hover, :focus-within, .excluded) .incl { opacity: 0; }
  }
  details p { margin: 0.2rem 0; }
  pre {
    margin: 0.3rem 0 0; padding: 0.5rem 0.7rem; overflow-x: auto; background: var(--bg);
    border: 1px solid var(--border); border-radius: 6px; font-family: ui-monospace, 'Cascadia Mono', Consolas, monospace;
    font-size: var(--code-size, 0.85rem);
  }
  [data-size='s'] { --code-size: 0.78rem; }
  [data-size='l'] { --code-size: 1rem; }
  /* Numéros de ligne en CSS : ils ne font pas partie du texte copié à la souris. */
  pre { counter-reset: line; }
  .numbered .line { counter-increment: line; }
  .numbered .line::before {
    content: counter(line); display: inline-block; width: 2.5ch; margin-right: 1ch; text-align: right;
    color: var(--muted); user-select: none;
  }
  /* Couleurs des commandes (theme.css) : contraste suffisant en clair comme en sombre. */
  .tok-keyword { color: var(--code-keyword); font-weight: 600; }
  .tok-iface { color: var(--code-iface); }
  .tok-addr { color: var(--code-addr); }
  .tok-comment { color: var(--code-comment); font-style: italic; }
  /* Brin du VLAN en marge de la ligne : on suit la couleur du plan jusqu'à la commande. */
  pre { padding-left: 0; }
  /* inline-block pleine largeur : le brin est continu d'une ligne à l'autre (le texte copié ne change pas). */
  .line { display: inline-block; min-width: 100%; padding-left: 0.7rem; box-shadow: inset 4px 0 0 var(--strand, transparent); }
</style>
