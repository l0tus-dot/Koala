<script lang="ts">
  import { generateDevice } from '../generators/cisco-ios';
  import { renderConfig } from '../generators/render';
  import type { Block } from '../generators/types';
  import { toIosWord } from '../generators/sanitize';
  import type { Device, Project } from '../model/types';
  import { projectFileName } from '../persistence/file';
  import { askConfirm } from './confirm.svelte';
  import { countLevels, deviceName, deviceStatus, plural } from './devices';
  import { alerts, app, flushAlerts, projectSnapshot, selectedDevice } from './state.svelte';

  const FAILED = 'Impossible de générer la configuration : vérifie les champs signalés.';

  /** Blocs générés ; null si la génération plante (projet incohérent), au lieu de casser l'interface. */
  function safeGenerate(project: Project, d: Device): Block[] | null {
    try {
      return generateDevice(project, d);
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

  /** Explications ouvertes, par identifiant de bloc : toutes repliées par défaut. */
  let opened = $state<Record<string, boolean>>({});
  const allOpen = $derived((blocks ?? []).length > 0 && (blocks ?? []).every((b) => opened[b.id]));
  function toggleAll() {
    const next = !allOpen;
    opened = Object.fromEntries((blocks ?? []).map((b) => [b.id, next]));
  }

  let message = $state('');
  /** Configuration à copier à la main quand le presse-papiers refuse ; null sinon. */
  let manual = $state<string | null>(null);
  let manualArea = $state<HTMLTextAreaElement>();
  // Autre équipement, commentaires ou toute modification : message et zone de copie deviennent périmés.
  $effect(() => {
    void app.selectedDeviceId;
    void app.comments;
    void blocks;
    message = '';
    manual = null;
  });
  $effect(() => {
    if (manual === null || !manualArea) return;
    manualArea.focus();
    manualArea.select();
  });

  const word = (d: Device) => toIosWord(d.hostname, 63) || 'equipement';
  const configOf = (project: Project, d: Device): string | null => {
    const b = safeGenerate(project, d);
    return b ? renderConfig(b, { comments: app.comments }) : null;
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
    const d = project.devices.find((x) => x.id === device.id);
    const text = d ? configOf(project, d) : null;
    if (d && text === null) message = FAILED;
    return d && text !== null ? { text, name: word(d) } : null;
  }

  async function copy() {
    if (!(await confirmDespiteErrors('Copier'))) return;
    const cur = currentConfig();
    if (!cur) return;
    try {
      await navigator.clipboard.writeText(cur.text);
      manual = null;
      message = 'Configuration copiée.';
    } catch {
      // Refus, ou presse-papiers absent (page non sécurisée) : texte complet sélectionné, prêt pour Ctrl+C.
      manual = cur.text;
      message = 'Copie impossible : la configuration est sélectionnée ci-dessous, copie-la avec Ctrl+C.';
    }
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
      .map((d) => `! ==================== ${word(d)} ====================\n${configOf(project, d) ?? `! ${FAILED}
`}`)
      .join('\n');
    save(text, `${projectFileName(project).replace(/\.json$/, '')}-configs.txt`);
  }
</script>

<div class="output">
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
      <span class="check"><label><input type="checkbox" bind:checked={app.comments} /> Commentaires</label></span>
      {#if (blocks ?? []).length > 0}
        <button type="button" class="small" onclick={toggleAll}>{allOpen ? 'Tout replier' : 'Tout déplier'}</button>
      {/if}
    </div>
    {#each blocks ?? [] as b (b.id)}
      <article>
        <h3>{b.title}</h3>
        <details open={opened[b.id] ?? false} ontoggle={(e) => (opened[b.id] = e.currentTarget.open)}>
          <summary>Explication</summary>
          <p>{b.explanation}</p>
        </details>
        <pre>{b.lines.join('\n')}</pre>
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
  /* Réglages d'affichage des blocs, juste au-dessus d'eux. */
  .view {
    display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 0.5rem;
    margin: 0.4rem 0 0.2rem; padding-top: 0.6rem; border-top: 1px solid var(--border); font-size: 0.9rem;
  }
  .small { padding: 0.25rem 0.6rem; font-size: 0.85rem; }
  .msg { margin: 0.2rem 0; min-height: 1.2rem; font-size: 0.9rem; }
  .manual { width: 100%; box-sizing: border-box; font-family: ui-monospace, 'Cascadia Mono', Consolas, monospace; font-size: 0.85rem; }
  article { margin: 0.9rem 0; }
  h3 { font-size: 0.95rem; margin: 0 0 0.2rem; }
  details { font-size: 0.85rem; color: var(--muted); }
  details p { margin: 0.2rem 0; }
  pre {
    margin: 0.3rem 0 0; padding: 0.5rem 0.7rem; overflow-x: auto; background: var(--bg);
    border: 1px solid var(--border); border-radius: 6px; font-family: ui-monospace, 'Cascadia Mono', Consolas, monospace; font-size: 0.85rem;
  }
</style>
