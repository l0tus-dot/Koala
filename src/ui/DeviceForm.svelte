<script lang="ts">
  import { onMount, setContext, tick, untrack } from 'svelte';
  import { getModel, MODELS } from '../catalog/models';
  import type { Device, Project } from '../model/types';
  import DeviceIcon from './DeviceIcon.svelte';
  import { alertsBySection, defaultSection, deviceName as nameOf, modelName, plural, renderedSections, sectionOf, type SectionContext, type SectionKey } from './devices';
  import Faceplate from './Faceplate.svelte';
  import CommonFields from './forms/CommonFields.svelte';
  import FieldAlerts from './forms/FieldAlerts.svelte';
  import { describedBy } from './forms/helpers';
  import L3Ignored from './forms/L3Ignored.svelte';
  import PortSettings from './forms/PortSettings.svelte';
  import RouterFields from './forms/RouterFields.svelte';
  import Segmented from './forms/Segmented.svelte';
  import SwitchFields from './forms/SwitchFields.svelte';
  import { shared } from './motion/shared.svelte';
  import { askConfirm } from './confirm.svelte';
  import { act, undo, undoLabel } from './history.svelte';
  import { clearToasts, toast } from './motion/toasts.svelte';
  import { convertModel } from './ports';
  import SectionNav from './SectionNav.svelte';
  import SettingSearch from './SettingSearch.svelte';
  import { focusSetting, type Found } from './setting-index';
  import { alertFocus, alerts, fieldAlerts, formFocus, outputPosition, planFocus, deleteDevice, duplicateDevice, portMemory, sectionMemory } from './state.svelte';

  /** Formulaire d'un équipement ; recréé à chaque changement d'équipement (bloc {#key} de Workspace). */
  let { device, project }: { device: Device; project: Project } = $props();

  const all = $derived(alerts());
  /** Modèles du même type, sans « Switch Cisco » : l'en-tête dit déjà le type. Modèle inconnu d'un fichier : montré tel quel. */
  const models = $derived.by(() => {
    const list = MODELS.filter((m) => m.kind === device.kind).map((m) => ({ value: m.key, label: m.label.replace(/^.* Cisco /, '') }));
    return list.some((m) => m.value === device.model) ? list : [{ value: device.model, label: `${device.model} (inconnu)` }, ...list];
  });
  const uid = $props.id();

  /** Change de modèle en une étape annulable ; dit ce qui a été renommé, puisque d'autres équipements peuvent changer aussi. */
  function switchModel(key: string) {
    if (key === device.model) return;
    const label = `Modèle de ${nameOf(device)}`;
    let done = { renamed: 0, left: 0 };
    picked = [];
    if (!act(label, () => { done = convertModel(project, device, key, portMemory); })) return;
    clearToasts(); // leur « Annuler » viserait la mauvaise étape, ou d'anciens ports
    if (!(done.renamed || done.left)) return;
    const parts = [
      done.renamed && `${plural(done.renamed, 'port')} ${done.renamed > 1 ? 'renommés' : 'renommé'}`,
      done.left && `${plural(done.left, 'ligne')} à revoir`,
    ].filter(Boolean);
    toast(parts.join(' ; '), () => { if (undoLabel() === label) undo(); });
  }
  const modelList = $derived(fieldAlerts(all, device.id, 'model'));

  /** Alertes de l'équipement par catégorie, regroupées une seule fois. */
  const bySection = $derived(alertsBySection(all, device, project));
  const sections = $derived(renderedSections(device, project));
  /** Comptées dans Général sans y avoir de champ (L3Ignored montre déjà « l3 ») : à lire quand même. */
  const loose = $derived((bySection.get('general') ?? []).filter((a) => a.field !== 'l3' && sectionOf(a.field) !== 'general'));
  // Catégorie d'arrivée décidée à l'affichage : elle ne change pas pendant la saisie.
  const first = untrack(() => defaultSection(alerts(), device, project));
  const wanted = $derived(sectionMemory[device.id] ?? first);
  const tab = $derived(sections.includes(wanted) ? wanted : 'general');

  /** Ports choisis sur la façade : leurs réglages prennent la place de la catégorie. */
  let picked = $state.raw<string[]>([]);
  setContext<SectionContext>('device-sections', { tab: () => (picked.length ? null : tab) });

  let settings = $state<HTMLElement>();
  function openSection(key: SectionKey) {
    picked = [];
    sectionMemory[device.id] = key;
  }
  // Panneau ouvert hors de l'écran (formulaire étroit, où tout s'empile) : son début vient à l'écran.
  let mounted = false;
  $effect(() => {
    const moved = [picked, tab];
    if (mounted && moved) settings?.querySelector('.section h3')?.scrollIntoView?.({ block: 'nearest' });
    mounted = true;
  });

  /** Ferme les réglages d'un port : le focus revient sur lui. */
  function closePorts() {
    const [port] = picked;
    picked = [];
    root?.querySelector<HTMLElement>(`[data-port="${port}"]`)?.focus();
  }

  // Équipement seul : une alerte du plan mène à une catégorie du formulaire, pas à un port.
  $effect(() => { if (planFocus.index !== null) picked = []; });

  /** Lien d'un port vers une catégorie : le bouton cliqué disparaît, le focus va sur l'onglet. */
  async function goToTab(key: SectionKey) {
    openSection(key);
    await tick();
    root?.querySelector<HTMLElement>(`[data-cat="${key}"]`)?.focus();
  }

  let panelBox = $state<HTMLElement>();
  /** Réglage trouvé par la recherche : on y va, focus compris. */
  async function goTo(f: Found) {
    if ('ports' in f) picked = f.ports;
    else openSection(f.key);
    await tick();
    if ('ports' in f) root?.querySelector<HTMLElement>(`[data-port="${f.ports[0]}"]`)?.focus();
    else if (panelBox) focusSetting(panelBox, f.label);
  }

  // Alerte choisie dans la liste : sa catégorie est ouverte (goToAlert), le focus va sur le champ qui la porte.
  $effect(() => {
    const message = alertFocus.message;
    if (message === null) return;
    alertFocus.message = null;
    picked = [];
    tick().then(() => {
      const found = [...(root?.querySelectorAll('.field-err, .field-warn') ?? [])].find((x) => x.textContent === message);
      const id = found?.closest('[id]')?.id;
      const field = id ? root?.querySelector<HTMLElement>(`[aria-describedby~="${id}"]`) : null;
      (field?.matches('[role="radiogroup"], fieldset') ? field.querySelector<HTMLElement>('input[type="radio"]:checked, input:not([type="radio"])') ?? field.querySelector<HTMLElement>('input') : field ?? titleEl)?.focus();
    });
  });

  let root = $state<HTMLElement>();
  let head = $state<HTMLElement>();
  let titleEl = $state<HTMLElement>();
  let modelBox = $state<HTMLElement>();

  onMount(() => {
    if (!formFocus.pending) return;
    formFocus.pending = false;
    root?.scrollIntoView?.({ block: 'start' });
    titleEl?.focus({ preventScroll: true });
  });

  // Hauteur réelle de l'en-tête collant, pour la marge de défilement (scroll-padding de Workspace) :
  // un champ qui reçoit le focus ne passe pas dessous, même quand l'en-tête tient sur deux lignes.
  $effect(() => {
    if (!head || typeof ResizeObserver === 'undefined') return;
    const el = head;
    const set = () => document.documentElement.style.setProperty('--device-head-h', `${el.offsetHeight}px`);
    const observer = new ResizeObserver(set);
    observer.observe(el);
    set();
    return () => observer.disconnect();
  });

  async function remove() {
    const name = nameOf(device);
    const id = device.id;
    const ok = await askConfirm({ title: `Supprimer ${name} ?`, confirm: `Supprimer ${name}`, cancel: 'Garder', danger: true });
    if (!ok) return;
    deleteDevice(id);
    await tick();
    document.querySelector<HTMLElement>('.card[aria-current="true"], .add-switch')?.focus();
  }
</script>

<section class="device-form" aria-labelledby="{uid}-title" bind:this={root}>
  <div class="device-head {device.kind}" bind:this={head}>
    <DeviceIcon kind={device.kind} />
    <h2 id="device-title" tabindex="-1" bind:this={titleEl}><span id="{uid}-title"><span class="shared" style:view-transition-name={shared.id === device.id ? 'koala-device' : null}>{nameOf(device)}</span><span class="model-part">{` ${modelName(device.model)}`}</span></span></h2>
    <SettingSearch {device} {sections} onfound={goTo} />
    <!-- Écran étroit : la configuration est tout en bas de la page ; ce lien y mène directement. -->
    {#if outputPosition() !== 'hidden'}<a class="to-config" href="#col-output" title="Voir la configuration">
      <svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true" focusable="false">
        <path d="M5 4L1.5 8 5 12M11 4l3.5 4-3.5 4" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" />
      </svg>
      <span class="link-text">Voir la configuration</span>
    </a>{/if}
    {#if project.mode === 'project'}<button type="button" class="small duplicate" title="Dupliquer {nameOf(device)} : mêmes réglages, sans ses adresses ni ses câbles" onclick={() => duplicateDevice(device.id)}>
      <svg viewBox="0 0 16 16" width="14" height="14" aria-hidden="true" focusable="false">
        <path d="M3 10.5V2.5h8M5.5 5h8v8.5h-8zM9.5 7.2v4.1M7.45 9.25h4.1" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linejoin="round" />
      </svg>
      <span class="duplicate-text">Dupliquer{' '}<span class="visually-hidden">{nameOf(device)}</span></span>
    </button>{/if}
    <button type="button" class="small remove" title="Supprimer {nameOf(device)}" onclick={remove}>
      <svg viewBox="0 0 16 16" width="14" height="14" aria-hidden="true" focusable="false">
        <path d="M2.5 4h11M6 4V2.5h4V4M4 4l.7 9.5h6.6L12 4" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linejoin="round" />
      </svg>
      <span class="remove-text">Supprimer{' '}<span class="visually-hidden">{nameOf(device)}</span></span>
    </button>
  </div>
  <div class="chassis">
    <Faceplate {device} {project} alerts={all} bind:picked />
  </div>
  <div class="settings" bind:this={settings}>
    <!-- Juste après la façade : sur écran étroit, les réglages d'un port restent près de lui. -->
    {#if picked.length}
      <div class="panel-box">
        <PortSettings {device} {project} ports={picked} {all} onclose={closePorts} ongoto={goToTab} />
      </div>
    {/if}
    <SectionNav {device} {project} {sections} last={tab} current={picked.length ? null : tab} alerts={bySection} onpick={openSection} />
    <div class="panel-box" bind:this={panelBox}>
      <CommonFields {device} {all}>
        <div class="model stack" bind:this={modelBox}>
          <span class="field-label">Modèle</span>
          <Segmented label="Modèle" options={models} describedby={describedBy(modelList, `${uid}-model`)}
            bind:value={() => device.model, (key) => key && switchModel(key)} />
          <FieldAlerts list={modelList} id="{uid}-model" />
          {#if getModel(device.model)?.packetTracer}<p class="hint">{getModel(device.model)?.packetTracer}</p>{/if}
        </div>
        <FieldAlerts list={loose} id="{uid}-loose" />
        {#if device.kind === 'switch'}<L3Ignored sw={device} {all} onremoved={() => modelBox?.querySelector<HTMLElement>('input:checked')?.focus()} />{/if}
      </CommonFields>
      {#if device.kind === 'switch'}
        <SwitchFields sw={device} {project} {all} />
      {:else}
        <RouterFields r={device} {project} {all} />
      {/if}
    </div>
  </div>
</section>

<style>
  /* Conteneur nommé : l'en-tête et certaines lignes s'adaptent à la largeur du formulaire, pas de la fenêtre. */
  .device-form { container: device-form / inline-size; scroll-margin-top: 0.5rem; max-width: var(--pane-max, var(--form-max, 52rem)); }
  /*
   * En-tête collant en haut de la zone du formulaire : on sait toujours quel équipement on modifie.
   * top et marges négatifs : ils annulent la marge intérieure de la zone (.editor de Workspace), bord à bord.
   */
  .device-head {
    position: static; top: -0.75rem; z-index: 2; display: flex; flex-wrap: wrap; align-items: center; gap: 0.5rem 0.75rem;
    margin: -0.75rem calc(-1 * var(--gutter)) 0.75rem; padding: 0.75rem var(--gutter); background: var(--bg);
    border-bottom: 1px solid var(--border);
  }
  /*
   * Collant seulement si l'écran est assez haut : sur un écran bas (ou un zoom fort), il masquerait le champ
   * qui a le focus (WCAG 2.4.11). La marge de défilement suit sa hauteur réelle (--device-head-h, Workspace).
   */
  @media (min-height: 700px) {
    .device-head { position: sticky; }
  }
  /* Base de 8 rem : le titre se replie sur lui-même plutôt que de renvoyer les boutons à la ligne. */
  h2 { margin: 0 auto 0 0; font-size: 1.25rem; flex: 1 1 8rem; min-width: 0; overflow-wrap: anywhere; }
  .model-part { margin-left: 0.3rem; font-size: 0.85rem; font-weight: 400; color: var(--muted); }
  .shared { display: inline-block; }
  .remove, .duplicate { display: inline-flex; align-items: center; gap: 0.35rem; }
  /* Lien vers la configuration : seulement quand elle est sous le formulaire (écran étroit). */
  .to-config { display: none; align-items: center; gap: 0.35rem; font-size: 0.85rem; color: var(--accent); }
  /* Châssis : le cadre de la façade. */
  .chassis { margin-bottom: 1rem; padding: 0.7rem 0.8rem; border: 1px solid var(--field-border); border-radius: 8px; background: var(--bg); }
  .hint { margin: 0.3rem 0 0; max-width: 65ch; font-size: 0.85rem; color: var(--muted); }
  .model { display: grid; justify-items: start; gap: 0.25rem; margin-top: 0.9rem; }
  .settings { display: grid; gap: 1rem; align-items: start; }
  .panel-box { min-width: 0; }
  .panel-box:empty { display: none; }
  /* 42rem : en dessous, le menu des catégories à gauche écraserait les champs. */
  @container device-form (width >= 42rem) {
    .settings { grid-template-columns: 12.5rem minmax(0, 1fr); gap: 1.25rem; }
    .settings > :global(.nav) { grid-area: 1 / 1; }
    .panel-box { grid-area: 1 / 2; }
  }
  /* Panneau de catégorie (Section) ou réglages d'un port (PortSettings) : le contenu arrive en glissant à peine. */
  .panel-box > :global(.section) {
    padding: 1.1rem 1.25rem 1.25rem; border: 1px solid var(--border); border-radius: 8px; background: var(--surface);
    animation: section-in var(--motion-base) var(--ease-out);
  }
  .panel-box > :global(.section > h3), .panel-box > :global(.section > .head > h3) { margin: 0 0 0.6rem; font-size: 1.05rem; overflow-wrap: anywhere; scroll-margin-bottom: 14rem; }
  /* Le titre visible est celui du panneau ; la légende du fieldset principal reste pour les lecteurs d'écran. */
  .panel-box > :global(.section > fieldset) { border: none; margin: 0; padding: 0; }
  @keyframes section-in { from { opacity: 0; transform: translateY(4px); } }
  @media (prefers-reduced-motion: reduce) { .panel-box > :global(.section) { animation: none; } }
  /*
   * Formulaire étroit (moins de 32 rem, par exemple à 1024 px de large) : Dupliquer et Supprimer deviennent des
   * icônes de 32 px sur la ligne du titre, l'en-tête reste bas. Leur texte reste lu (masqué visuellement
   * seulement) : le nom accessible ne change pas.
   */
  @container device-form (width < 32rem) {
    .remove, .duplicate { justify-content: center; width: 2rem; height: 2rem; padding: 0; }
    .remove::after { display: none; }
    .remove-text, .duplicate-text {
      position: absolute; width: 1px; height: 1px; overflow: hidden; clip-path: inset(50%); white-space: nowrap;
    }
  }
  /* Écran étroit : c'est la page qui défile, sans marge intérieure à compenser. */
  @media (max-width: 56.25rem) {
    .device-form { max-width: none; }
    .device-head { top: var(--bar-h, 0px); gap: 0.4rem 0.5rem; padding: 0.5rem 1rem; }
    h2 { font-size: 1.05rem; flex-basis: 3rem; }
    /* Le modèle reste lu avec le titre ; il se voit dans le menu et dans « Général ». */
    .model-part { position: absolute; width: 1px; height: 1px; overflow: hidden; clip-path: inset(50%); white-space: nowrap; }
    /* Formulaire en pleine largeur : Dupliquer, Supprimer et le lien restent des icônes (sinon le texte déborde du carré). */
    .remove, .duplicate { justify-content: center; width: 2rem; height: 2rem; padding: 0; }
    .remove::after { display: none; }
    .remove-text, .duplicate-text, .link-text {
      position: absolute; width: 1px; height: 1px; overflow: hidden; clip-path: inset(50%); white-space: nowrap;
    }
    /* La configuration est sous le formulaire : lien direct, en icône. */
    .to-config { display: inline-grid; place-items: center; width: 2rem; height: 2rem; min-width: var(--target-size); min-height: var(--target-size); border: 1px solid var(--border); border-radius: 6px; }
  }
</style>
