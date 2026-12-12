<script lang="ts">
  import { generateDevice } from '../generators/cisco-ios';
  import { canDetailVlans, withVlanDetails } from '../generators/cisco-ios/vlan-details';
  import { renderConfig } from '../generators/render';
  import type { Block } from '../generators/types';
  import { toIosWord } from '../generators/sanitize';
  import type { Device, Project } from '../model/types';
  import { projectFileName } from '../persistence/file';
  import { askConfirm } from './confirm.svelte';
  import { countLevels, deviceName, deviceStatus, plural } from './devices';
  import { highlightLine } from './highlight';
  import { fiberOf, lineVlans } from './fibres';
  import { excludedBlocks, optionsPanel, outputPrefs, saveOutputPrefs } from './output-prefs.svelte';
  import { alerts, app, flushAlerts, projectSnapshot, selectedDevice } from './state.svelte';

  const FAILED = 'Impossible de générer la configuration : vérifie les champs signalés.';

  /** Blocs générés ; null si la génération plante (projet incohérent), au lieu de casser l'interface. */
  function safeGenerate(project: Project, d: Device): Block[] | null {
    try {
      const b = generateDevice(project, d);
      return outputPrefs.vlanDetails ? withVlanDetails(b, project.vlans) : b;
    } catch (e) {
      console.error('Génération impossible', e);
      return null;
    }
  }

  const device = $derived(selectedDevice());
  /** Erreurs de l'équipement affiché : rappelées à côté des boutons, confirmées avant de copier ou télécharger. */
  const errorCount = $derived(device ? deviceStatus(alerts(), device.id).errors : 0);

  /**
   * Avec des erreurs (sur l'équipement, ou dans le projet pour « Tout télécharger ») : confirmation avant d'agir.
   * Les alertes en attente (frappe en cours) sont calculées d'abord.
   */
  async function confirmDespiteErrors(verb: 'Copier' | 'Télécharger', all = false): Promise<boolean> {
    flushAlerts();
    const list = alerts();
    const n = all ? countLevels(list).errors : device ? deviceStatus(list, device.id).errors : 0;
    if (n === 0) return true;
    const who = all ? 'Le projet' : deviceName(device!);
    return askConfirm({
      title: `${who} a ${plural(n, 'erreur')}. ${verb} quand même ?`,
      detail: "Packet Tracer ou l'équipement risquent de refuser une partie des commandes : corrige d'abord les champs signalés si tu peux.",
      confirm: `${verb} quand même`,
      cancel: 'Annuler',
    });
  }
  const blocks = $derived.by((): Block[] | null => {
    const project = projectSnapshot();
    if (!project || !device) return [];
    const snap = project.devices.find((d) => d.id === device.id);
    return snap ? (safeGenerate(project, snap)?.filter((b) => b.lines.length > 0) ?? null) : [];
  });

  const vlanDetailable = $derived(canDetailVlans(blocks ?? [], app.project?.vlans ?? []));
  /** Options actives, rappelées sur la ligne « Options » quand le panneau est fermé. */
  const activeOptions = $derived([
    app.comments && 'Commentaires',
    vlanDetailable && outputPrefs.vlanDetails && 'Détails des VLAN',
    outputPrefs.colors && 'Couleurs',
    outputPrefs.lineNumbers && 'Numéros de ligne',
  ].filter(Boolean));

  // Réglages d'affichage retenus d'une visite à l'autre.
  $effect(() => saveOutputPrefs({ ...outputPrefs }));

  /** Blocs de l'équipement affiché exclus de la copie et du téléchargement. */
  const excluded = $derived(device ? (excludedBlocks[device.id] ?? []) : []);
  /** Blocs affichés et exclus (un bloc exclu devenu vide n'est plus compté). */
  const excludedShown = $derived((blocks ?? []).filter((b) => excluded.includes(b.id)));
  /** SSH gardé sans le bloc de base : crypto key generate rsa exige un nom d'équipement. */
  const sshWithoutBase = $derived(excluded.includes('base') && (blocks ?? []).some((b) => b.id === 'ssh' && !excluded.includes('ssh')));
  const NONE = 'Aucun bloc inclus : rien à copier ni à télécharger.';
  function setIncluded(id: Block['id'], include: boolean) {
    if (!device) return;
    const rest = excluded.filter((x) => x !== id);
    if (include && rest.length === 0) delete excludedBlocks[device.id];
    else excludedBlocks[device.id] = include ? rest : [...rest, id];
  }

  /** Explications ouvertes, par identifiant de bloc : toutes repliées par défaut. */
  let opened = $state<Record<string, boolean>>({});
  const allOpen = $derived((blocks ?? []).length > 0 && (blocks ?? []).every((b) => opened[b.id]));
  function toggleAll() {
    const next = !allOpen;
    opened = Object.fromEntries((blocks ?? []).map((b) => [b.id, next]));
  }

  let message = $state('');
  /** Change à chaque modification de la configuration : une copie encore en cours ne doit plus annoncer l'ancien texte. */
  let version = 0;
  /** Configuration à copier à la main quand le presse-papiers refuse ; null sinon. */
  let manual = $state<string | null>(null);
  let manualArea = $state<HTMLTextAreaElement>();
  // Autre équipement, commentaires ou toute modification : message et zone de copie deviennent périmés.
  $effect(() => {
    void app.selectedDeviceId;
    void app.comments;
    void blocks;
    void excluded;
    version++;
    message = '';
    manual = null;
  });
  $effect(() => {
    if (manual === null || !manualArea) return;
    manualArea.focus();
    manualArea.select();
  });

  const word = (d: Device) => toIosWord(d.hostname, 63) || 'equipement';
  const configOf = (project: Project, d: Device, noteExcluded = false): string | null => {
    const b = safeGenerate(project, d);
    if (!b) return null;
    const out = excludedBlocks[d.id] ?? [];
    const kept = b.filter((x) => !out.includes(x.id));
    if (noteExcluded && b.some((x) => x.lines.length > 0) && !kept.some((x) => x.lines.length > 0)) return '! Aucun bloc inclus.\n';
    // « Tout télécharger » : les blocs retirés sont nommés en commentaire (ignoré par IOS), l'écran ne montrant qu'un équipement.
    const gone = noteExcluded ? b.filter((x) => out.includes(x.id) && x.lines.length > 0).map((x) => x.title) : [];
    const note = gone.length ? `! Blocs exclus : ${gone.join(', ')}\n` : '';
    return note + renderConfig(kept, { comments: app.comments });
  };

  function save(text: string, name: string) {
    const url = URL.createObjectURL(new Blob([text], { type: 'text/plain' }));
    const a = document.createElement('a');
    a.href = url;
    a.download = name;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  /** Configuration de l'équipement sélectionné, générée depuis la copie partagée du projet. */
  function currentConfig(): { text: string; name: string } | null {
    const project = projectSnapshot();
    if (!project || !device) return null;
    if (blocks && blocks.length > 0 && excludedShown.length === blocks.length) {
      message = NONE;
      return null;
    }
    const d = project.devices.find((x) => x.id === device.id);
    const text = d ? configOf(project, d) : null;
    if (d && text === null) message = FAILED;
    return d && text !== null ? { text, name: word(d) } : null;
  }

  async function writeClipboard(text: string, done: string) {
    const started = version;
    try {
      await navigator.clipboard.writeText(text);
      if (started !== version) return;
      manual = null;
      message = done;
    } catch {
      // Refus, ou presse-papiers absent (page non sécurisée) : texte complet sélectionné, prêt pour Ctrl+C.
      manual = text;
      message = 'Copie impossible : la configuration est sélectionnée ci-dessous, copie-la avec Ctrl+C.';
    }
  }

  async function copy() {
    if (!(await confirmDespiteErrors('Copier'))) return;
    const cur = currentConfig();
    if (cur) await writeClipboard(cur.text, 'Configuration copiée.');
  }

  /** Un bloc seul, prêt à coller : même rendu que la configuration entière (enable, puis configure terminal … end s'il le faut). */
  async function copyBlock(b: Block) {
    if (!(await confirmDespiteErrors('Copier'))) return;
    // SSH seul : la clé RSA exige le nom d'équipement, qui est dans le bloc de base.
    const after = b.id === 'ssh' ? ' À coller après le bloc de base (nom de l’équipement).' : '';
    await writeClipboard(renderConfig([b], { comments: app.comments }), `Bloc « ${b.title} » copié.${after}`);
  }

  async function downloadOne() {
    if (!(await confirmDespiteErrors('Télécharger'))) return;
    const cur = currentConfig();
    if (cur) save(cur.text, `${cur.name}.txt`);
  }

  async function downloadAll() {
    if (!(await confirmDespiteErrors('Télécharger', true))) return;
    const project = projectSnapshot();
    if (!project) return;
    const text = project.devices
      .map((d) => `! ==================== ${word(d)} ====================\n${configOf(project, d, true) ?? `! ${FAILED}
`}`)
      .join('\n');
    save(text, `${projectFileName(project).replace(/\.json$/, '')}-configs.txt`);
  }
</script>

<div class="output" class:numbered={outputPrefs.lineNumbers} data-size={outputPrefs.size}>
  {#if !device}
    <p class="hint">Ajoute un équipement pour voir sa configuration.</p>
  {:else}
    <p class="for"><strong>{deviceName(device)}</strong></p>
    <div class="toolbar" role="group" aria-label="Actions sur la configuration">
      <button type="button" class="primary" onclick={copy}>Copier</button>
      <button type="button" onclick={downloadOne}>Télécharger .txt</button>
      <button type="button" onclick={downloadAll}>Tout télécharger</button>
      {#if errorCount}<span class="errors">{plural(errorCount, 'erreur')} sur cet équipement</span>{/if}
    </div>
    <p class="hint secret">Le fichier .txt contient les mots de passe en clair : ne le partage pas.</p>
    <p class="hint paste">À coller sur un équipement vierge (réponds « no » au dialogue initial). Sur un équipement déjà configuré, retire les lignes enable / crypto key.</p>
    <p class="msg" role="status">{message}</p>
    {#if manual !== null}
      <textarea bind:this={manualArea} class="manual" readonly rows="10" aria-label="Configuration à copier" value={manual}></textarea>
    {/if}
    {#if blocks === null}
      <p class="field-err" role="alert">{FAILED}</p>
    {/if}
    <div class="view">
      <details class="options" bind:open={optionsPanel.open}>
        <summary><span class="opt-title">Options</span> <span class="active">{activeOptions.join(', ') || 'aucune activée'}</span></summary>
        <div class="groups">
          <fieldset>
            <legend>Dans le texte copié et les fichiers</legend>
            <span class="check"><label><input type="checkbox" bind:checked={app.comments} /> Commentaires</label></span>
            {#if vlanDetailable}
              <span class="check"><label><input type="checkbox" bind:checked={outputPrefs.vlanDetails} /> Détails des VLAN</label></span>
            {/if}
          </fieldset>
          <fieldset>
            <legend>À l’écran seulement</legend>
            <span class="check"><label><input type="checkbox" bind:checked={outputPrefs.colors} /> Couleurs</label></span>
            <span class="check"><label><input type="checkbox" bind:checked={outputPrefs.lineNumbers} /> Numéros de ligne</label></span>
            <label class="size">Taille du texte
              <select bind:value={outputPrefs.size}>
                <option value="s">Petite</option>
                <option value="m">Moyenne</option>
                <option value="l">Grande</option>
              </select>
            </label>
          </fieldset>
        </div>
      </details>
      {#if (blocks ?? []).length > 0}
        <button type="button" class="small" onclick={toggleAll}>{allOpen ? 'Tout replier' : 'Tout déplier'}</button>
      {/if}
    </div>
    {#if excludedShown.length}
      <p class="excluded-note">{plural(excludedShown.length, 'bloc')} {excludedShown.length > 1 ? 'exclus' : 'exclu'} de la copie et du téléchargement.
        {#if sshWithoutBase}Sans le bloc de base, SSH échouera sur un équipement vierge (il faut le nom de l’équipement).{/if}</p>
    {/if}
    {#each blocks ?? [] as b (b.id)}
      {@const fibers = outputPrefs.colors ? lineVlans(b.lines).map((id) => (id === null ? null : fiberOf(app.project?.vlans ?? [], id))) : []}
      {@const included = !excluded.includes(b.id)}
      <article data-block={b.id} class:excluded={!included}>
        <div class="bhead">
          <h3>{b.title}</h3>
          <label class="incl"><input type="checkbox" checked={included} onchange={(e) => setIncluded(b.id, e.currentTarget.checked)} />
            Inclure{' '}<span class="visually-hidden">le bloc {b.title}</span></label>
          <button type="button" class="small" onclick={() => copyBlock(b)}>Copier{' '}<span class="visually-hidden">le bloc {b.title}</span></button>
        </div>
        <details open={opened[b.id] ?? false} ontoggle={(e) => (opened[b.id] = e.currentTarget.open)}>
          <summary>Explication</summary>
          <p>{b.explanation}</p>
        </details>
        <!-- Une ligne par <span> (numérotées en CSS) ; le texte reste exactement celui de la configuration. -->
        <pre>{#each b.lines as line, i}{#if i > 0}{'\n'}{/if}<span class="line" data-fiber={fibers[i] ?? undefined} style:--strand={fibers[i] ? `var(--fiber-${fibers[i]})` : null}>{#if outputPrefs.colors}{#each highlightLine(line) as t}{#if t.kind === 'plain'}{t.text}{:else}<span class="tok-{t.kind}">{t.text}</span>{/if}{/each}{:else}{line}{/if}</span>{/each}</pre>
      </article>
    {/each}
  {/if}
</div>

<style>
  .for { margin: 0 0 0.6rem; font-size: 1rem; overflow-wrap: anywhere; }
  .toolbar { display: flex; flex-wrap: wrap; gap: 0.5rem; }
  .errors { align-self: center; font-size: 0.85rem; font-weight: 600; color: var(--danger); }
  .secret { margin: 0.5rem 0 0; font-size: 0.8rem; }
  .paste { margin: 0.3rem 0 0; font-size: 0.8rem; }
  /* Options de la configuration, juste au-dessus des blocs : repliées sur une ligne qui rappelle celles qui sont actives. */
  /* Zone étroite : « Tout déplier » passe dessous, le panneau garde toute la largeur. */
  .view { display: flex; flex-wrap: wrap; align-items: flex-start; gap: 0.5rem; margin: 0.4rem 0 0.2rem; }
  .view > button { flex: none; min-height: max(2.4rem, var(--target-size)); }
  .options { flex: 1 1 17rem; min-width: 0; border: 1px solid var(--border); border-radius: 6px; font-size: 0.9rem; color: var(--text); }
  .options summary {
    display: flex; align-items: center; gap: 0.6rem; min-height: max(2.4rem, var(--target-size)); padding: 0.3rem 0.7rem; box-sizing: border-box;
    border-radius: 6px; cursor: pointer; list-style: none;
  }
  .options summary::-webkit-details-marker { display: none; }
  .options summary:hover { background: color-mix(in srgb, var(--text) 4%, transparent); }
  /* Même flèche que les sections du formulaire. */
  .options summary::after {
    content: ''; flex: none; width: 1rem; height: 1rem; background: var(--muted);
    mask: var(--icon-chevron) no-repeat center / contain; transition: transform 0.2s ease-out;
  }
  .options[open] summary::after { transform: rotate(180deg); }
  .opt-title { font-weight: 600; }
  /* Une seule ligne, quel que soit le nombre d'options ; inutile quand le panneau ouvert les montre toutes. */
  .active { flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-size: 0.85rem; color: var(--muted); }
  .options[open] .active { visibility: hidden; }
  .groups { display: grid; grid-template-columns: repeat(auto-fit, minmax(min(14rem, 100%), 1fr)); gap: 0.8rem 1.2rem; padding: 0.7rem; border-top: 1px solid var(--border); }
  .groups fieldset { display: flex; flex-direction: column; align-items: flex-start; gap: 0.5rem; min-width: 0; margin: 0; padding: 0; border: none; }
  .groups legend { margin-bottom: 0.5rem; padding: 0; font-size: 0.8rem; font-weight: 600; color: var(--muted); }
  @media (prefers-reduced-motion: reduce) { .options summary::after { transition: none; } }
  @media (forced-colors: active) { .options summary::after { forced-color-adjust: none; background: CanvasText; } }
  .small { padding: 0.25rem 0.6rem; font-size: 0.85rem; }
  .msg { margin: 0.2rem 0; min-height: 1.2rem; font-size: 0.9rem; }
  .manual { width: 100%; box-sizing: border-box; font-family: ui-monospace, 'Cascadia Mono', Consolas, monospace; font-size: 0.85rem; }
  article { margin: 0.9rem 0; }
  .bhead { display: flex; flex-wrap: wrap; align-items: center; gap: 0.25rem 0.6rem; margin: 0 0 0.2rem; }
  h3 { font-size: 0.95rem; margin: 0; flex: 1 1 8rem; }
  .incl { display: inline-flex; align-items: center; gap: 0.3rem; font-size: 0.85rem; color: var(--muted); }
  .size { display: inline-flex; flex-wrap: wrap; align-items: center; gap: 0.4rem; }
  .size select { flex: none; }
  .excluded-note { margin: 0.4rem 0 0; font-size: 0.85rem; color: var(--warn); }
  /* Bloc exclu : estompé et barré d'un trait à gauche, pas seulement par la couleur. */
  article.excluded pre { opacity: 0.5; border-left: 3px dashed var(--border); }
  article.excluded h3 { text-decoration: line-through; color: var(--muted); }
  details { font-size: 0.85rem; color: var(--muted); }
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
