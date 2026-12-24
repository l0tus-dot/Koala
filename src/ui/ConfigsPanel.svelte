<script lang="ts">
  import { onMount, untrack } from 'svelte';
  import { canDetailVlans } from '../generators/cisco-ios/vlan-details';
  import type { Block, BlockId } from '../generators/types';
  import type { Device, Project } from '../model/types';
  import { projectFileName } from '../persistence/file';
  import type { Alert } from '../validation/types';
  import CablePlan from './CablePlan.svelte';
  import HostTable from './HostTable.svelte';
  import ConfigOptions from './ConfigOptions.svelte';
  import { hasSecret } from './highlight';
  import { FAILED, configText, confirmDespiteErrors, deviceBlocks, fileWord, saveText } from './config-export';
  import Decor from './Decor.svelte';
  import DeviceConfig from './DeviceConfig.svelte';
  import DeviceIcon from './DeviceIcon.svelte';
  import { configsMemory, openDevice, shared } from './motion/shared.svelte';
  import PasteNotes from './PasteNotes.svelte';
  import { countLevels, deviceName, plural } from './devices';
  import { configsOptionsPanel, excludedBlocks, excludedDevices, setBlockIncluded } from './output-prefs.svelte';
  import { settings } from './settings.svelte';
  import StatusBadge from './StatusBadge.svelte';
  import { formFocus, orderedDevices, projectSnapshot } from './state.svelte';

  /** Page « Configurations » : celles de tous les équipements, avec ce qui part dans les fichiers. */
  let { project }: { project: Project } = $props();
  const uid = $props.id();
  let title = $state<HTMLElement>();
  // Projet ouvert directement sur cette page (paramètres) : le focus y va, comme sur le plan ou un équipement.
  // Retour sur la page : même défilement, mêmes équipements dépliés. Le volet défile ; sur écran étroit, c'est la page.
  untrack(() => { if (configsMemory.project !== project) Object.assign(configsMemory, { project, top: 0, folded: {}, plan: false, hosts: false, cabled: {} }); });
  onMount(() => {
    const pane = title?.closest('.pane') ?? document.documentElement;
    if (configsMemory.top) {
      pane.scrollTop = configsMemory.top;
      if (!pane.scrollTop) document.documentElement.scrollTop = configsMemory.top;
    }
    const save = () => (configsMemory.top = pane.scrollTop || document.documentElement.scrollTop);
    addEventListener('scroll', save, { capture: true, passive: true });
    return () => removeEventListener('scroll', save, { capture: true });
  });
  onMount(() => {
    if (!formFocus.pending) return;
    formFocus.pending = false;
    title?.focus();
  });

  const configs = $derived.by((): Map<string, Block[] | null> => {
    const snap = projectSnapshot();
    return new Map((snap?.devices ?? []).map((d) => [d.id, deviceBlocks(snap!, d)]));
  });
  const chosen = $derived(project.devices.filter((d) => !excludedDevices[d.id]));

  /** Blocs présents sur au moins un équipement ; on : équipements qui les ont, gone : combien les ont exclus. */
  const kinds = $derived.by(() => {
    const out = new Map<BlockId, { title: string; on: string[] }>();
    for (const [id, blocks] of configs) {
      for (const b of blocks ?? []) {
        const kind = out.get(b.id);
        if (kind) kind.on.push(id);
        else out.set(b.id, { title: b.title, on: [id] });
      }
    }
    // Dans l'ordre des configurations ; un bloc du routeur ne passe pas après la sauvegarde du switch.
    return [...out].sort(([a], [b]) => Number(a === 'save') - Number(b === 'save')).map(([id, k]) => ({ id, ...k, gone: k.on.filter((d) => excludedBlocks[d]?.includes(id)).length }));
  });

  /** Équipements dépliés ou repliés à la main ; sinon, seul un équipement unique montre sa configuration d'emblée. */
  const changed = $derived(configsMemory.folded);
  const folded = $derived(Object.fromEntries(project.devices.map((d) => [d.id, changed[d.id] ?? project.devices.length > 1])));
  const allFolded = $derived(project.devices.every((d) => folded[d.id]));
  function foldAll() {
    const next = !allFolded;
    configsMemory.folded = Object.fromEntries(project.devices.map((d) => [d.id, next]));
  }

  function include(id: string, on: boolean) {
    if (on) delete excludedDevices[id];
    else excludedDevices[id] = true;
  }

  let message = $state('');
  // Tout changement rend l'annonce périmée.
  $effect(() => {
    void configs;
    void chosen;
    void kinds;
    void settings.comments;
    void settings.split;
    message = '';
  });

  /** Erreurs entre équipements, signalées sur un seul d'entre eux : toujours comptées, même s'il est écarté. */
  const SHARED = ['ip-duplicate', 'gateway-served-twice'];

  /** Un nom de fichier par équipement, tous différents (Windows ignore les majuscules) : R1, R1-2… */
  function fileNames(devices: Device[]): string[] {
    const taken = new Set<string>();
    return devices.map((d) => {
      const word = fileWord(d);
      let name = word;
      for (let n = 2; taken.has(name.toLowerCase()); n++) name = `${word}-${n}`;
      taken.add(name.toLowerCase());
      return name;
    });
  }

  const secret = (texts: string[]) => (texts.some(hasSecret) ? ' Les mots de passe y sont en clair : ne les partage pas.' : '');
  /** Envoi en plusieurs fichiers en cours : un second clic est ignoré. */
  let sending = false;
  async function downloadAll() {
    if (sending) return;
    if (!chosen.length) {
      message = 'Aucun équipement inclus : rien à télécharger.';
      return;
    }
    const ids = new Set(chosen.map((d) => d.id));
    // Erreurs du plan et des équipements inclus : celles d'un équipement écarté ne concernent pas les fichiers.
    const errors = (list: Alert[]) => countLevels(list.filter((a) => !a.deviceId || ids.has(a.deviceId) || SHARED.includes(a.code))).errors;
    if (!(await confirmDespiteErrors('Télécharger', chosen.length < project.devices.length ? 'La sélection' : 'Le projet', errors))) return;
    const snap = projectSnapshot();
    if (!snap) return;
    const kept = orderedDevices(snap).filter((d) => ids.has(d.id));
    const texts = kept.map((d) => configText(snap, d, true) ?? `! ${FAILED}\n`);
    if (!settings.split) {
      saveText(kept.map((d, i) => `! ==================== ${fileWord(d)} ====================\n${texts[i]}`).join('\n'),
        `${projectFileName(snap).replace(/\.json$/, '')}-configs.txt`);
      message = `Fichier téléchargé.${secret(texts)}`;
      return;
    }
    sending = true;
    message = 'Téléchargement en cours…';
    for (const [i, name] of fileNames(kept).entries()) {
      // Espacés : lancés d'un coup, le navigateur peut en ignorer.
      if (i > 0) await new Promise((r) => setTimeout(r, 200));
      saveText(texts[i], `${name}.txt`);
    }
    sending = false;
    message = `${kept.length > 1
      ? `${kept.length} fichiers téléchargés. S’il en manque, autorise plusieurs téléchargements dans le navigateur.` : 'Fichier téléchargé.'}${secret(texts)}`;
  }
</script>

<div class="head">
  <h2 tabindex="-1" bind:this={title}>Configurations<Decor zone="title" /></h2>
  {#if project.devices.length}
    <button type="button" class="quiet" onclick={foldAll}>{allFolded ? 'Tout déplier' : 'Tout replier'}</button>
    <button type="button" class="primary" onclick={downloadAll}>Tout télécharger</button>
  {/if}
</div>

{#if !project.devices.length}
  <p class="hint">Ajoute un switch ou un routeur pour voir sa configuration ici.</p>
{:else}
  {#if !message}<p class="hint">Copie la configuration d'un équipement, ou télécharge tout d'un coup{chosen.length === project.devices.length ? '' : ` (${chosen.length} sur ${plural(project.devices.length, 'équipement')})`}.</p>{/if}
  <!-- À la place du conseil : rien ne descend. -->
  <p class="msg" class:hint={message} role="status">{message}</p>
  <ConfigOptions bind:open={configsOptionsPanel.open} vlanDetailable={[...configs.values()].some((b) => canDetailVlans(b ?? [], project.vlans))}
    active={settings.split ? ['Un fichier par équipement'] : []}>
    <fieldset class="kinds">
      <legend>Blocs à inclure, sur tous les équipements</legend>
      <div class="chips">
        {#each kinds as k (k.id)}
          <label class="chip"><input type="checkbox" checked={k.gone === 0} indeterminate={k.gone > 0 && k.gone < k.on.length}
            onchange={(e) => { for (const d of k.on) setBlockIncluded(d, k.id, e.currentTarget.checked); }} /><span class="dot" aria-hidden="true"></span>{k.title}</label>
        {/each}
      </div>
    </fieldset>
    <fieldset>
      <legend>Fichiers de « Tout télécharger »</legend>
      <span class="check"><label><input type="checkbox" bind:checked={settings.split} /> Un fichier par équipement</label></span>
    </fieldset>
  </ConfigOptions>
  <PasteNotes devices={project.devices} />
  <!-- Copie partagée du projet : ses calculs sont déjà faits. -->
  <CablePlan project={projectSnapshot() ?? project} />
  <HostTable project={projectSnapshot() ?? project} />

  <div class="devices">
    {#each orderedDevices(project) as d (d.id)}
      {@const out = !!excludedDevices[d.id]}
      <section class="device" class:out class:folded={folded[d.id]} aria-labelledby="{uid}-{d.id}">
        <div class="dhead">
          <h3 id="{uid}-{d.id}"><button type="button" class="fold" aria-expanded={!folded[d.id]} aria-controls={folded[d.id] ? undefined : `${uid}-${d.id}-body`} onclick={() => (changed[d.id] = !folded[d.id])}>
            <DeviceIcon kind={d.kind} /><span class="name" style:view-transition-name={shared.id === d.id ? 'koala-device' : null}>{deviceName(d)}</span></button></h3>
          <StatusBadge deviceId={d.id} />
          <span class="check"><label><input type="checkbox" checked={!out} onchange={(e) => include(d.id, e.currentTarget.checked)} />
            Inclure{' '}<span class="visually-hidden">{deviceName(d)} dans « Tout télécharger »</span></label></span>
          <button type="button" class="small go" onclick={() => openDevice(d.id)}>Modifier{' '}<span class="visually-hidden">{deviceName(d)}</span></button>
        </div>
        <DeviceConfig device={d} blocks={configs.get(d.id) ?? null} nested folded={folded[d.id]} bodyId="{uid}-{d.id}-body" />
      </section>
    {/each}
  </div>
{/if}

<style>
  .head { display: flex; flex-wrap: wrap; align-items: center; gap: 0.5rem 0.75rem; margin-bottom: 0.75rem; }
  /* Coupe la décoration du titre avant les boutons. */
  h2 { position: relative; overflow-x: clip; flex: 1; margin: 0; font-size: 1.25rem; }
  .hint { margin: 0 0 0.75rem; }
  .msg:empty { margin: 0; }
  .kinds { grid-column: 1 / -1; }
  .chips { display: flex; flex-wrap: wrap; gap: 0.35rem; }
  /* Bloc gardé sur une partie des équipements : pastille à moitié pleine. */
  .chip:has(input:indeterminate) .dot { background: linear-gradient(90deg, var(--accent) 50%, transparent 50%); border-color: var(--accent); }
  /* Écran large : équipements côte à côte, pour comparer. */
  .devices { display: grid; grid-template-columns: repeat(auto-fill, minmax(min(36rem, 100%), 1fr)); align-items: start; gap: 1rem; margin-top: 1rem; }
  .device { min-width: 0; padding: 0.75rem 1rem 1rem; background: var(--surface); border: 1px solid var(--border); border-radius: 8px; }
  /*
   * Les équipements hors de l'écran ne sont pas recalculés (réglage des largeurs fluide sur un gros projet).
   * Pas les repliés : la hauteur estimée laisserait la page longue et vide.
   */
  .device:not(.folded) { content-visibility: auto; contain-intrinsic-size: auto 40rem; }
  .device.out { border-style: dashed; }
  .dhead { display: flex; flex-wrap: wrap; align-items: center; gap: 0.4rem 0.75rem; margin-bottom: 0.5rem; }
  .out .dhead h3 { text-decoration: line-through; }
  h3 { flex: 1 1 10rem; min-width: 0; margin: 0; font-size: 1rem; }
  .fold {
    display: flex; align-items: center; gap: 0.6rem; width: 100%; padding: 0.2rem 0.4rem;
    border-color: transparent; background: transparent; font-weight: 600; text-align: left;
  }
  .fold span { min-width: 0; overflow-wrap: anywhere; }
  /* Même flèche que les sections du formulaire. */
  .fold::after {
    content: ''; flex: none; width: 1rem; height: 1rem; background: var(--muted);
    mask: var(--icon-chevron) no-repeat center / contain; transition: transform var(--motion-base) var(--ease-out);
  }
  .fold[aria-expanded='true']::after { transform: rotate(180deg); }
  @media (forced-colors: active) { .fold::after { forced-color-adjust: none; background: CanvasText; } }
</style>
