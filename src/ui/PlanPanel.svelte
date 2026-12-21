<script lang="ts">
  import { fiberOf } from './fibres';
  import { formatIp, isHostAddress, networkInfo, networkOf, parseCidr } from '../addressing/ip';
  import type { Project, Vlan } from '../model/types';
  import { switchL3 } from '../generators/cisco-ios/l3';
  import { onMount, tick } from 'svelte';
  import { askConfirm } from './confirm.svelte';
  import { alertsByVlanRow, plural } from './devices';
  import { alerts, formFocus, planFocus, planUi, removeVlanUsages } from './state.svelte';
  import FieldAlerts from './forms/FieldAlerts.svelte';
  import { describedBy, focusRow, VLAN_REMOVE_DETAIL, vlanLabel } from './forms/helpers';
  import VlanDetails from './forms/VlanDetails.svelte';
  import VlanIdInput from './forms/VlanIdInput.svelte';
  import Decor from './Decor.svelte';
  import StateMark from './StateMark.svelte';
  import VlsmAssistant from './VlsmAssistant.svelte';

  let { project }: { project: Project } = $props();
  const uid = $props.id();
  // État de l'assistant gardé dans planUi : il survit au passage par un équipement (le message « Plan mis à jour » non).
  const assistant = $derived(planUi.assistant);
  let status = $state('');
  let rows = $state<HTMLElement>();
  let addButton = $state<HTMLButtonElement>();
  let assistantButton = $state<HTMLButtonElement>();

  /** Assistant fermé (ou appliqué) : focus rendu au bouton qui l'ouvre. */
  function closeAssistant() {
    planUi.assistant = false;
    tick().then(() => assistantButton?.focus());
  }

  /**
   * Nom d'une ligne dans les libellés : son numéro de VLAN, et sa position seulement si deux lignes ont le même
   * (« 10 (ligne 2) »). Un nom tiré de la position changerait de ligne à chaque suppression.
   */
  function rowName(v: Vlan, i: number): string {
    const same = (x: Vlan) => x.id === v.id || (Number.isNaN(x.id) && Number.isNaN(v.id));
    const id = Number.isNaN(v.id) ? 'sans numéro' : `${v.id}`;
    return project.vlans.filter(same).length > 1 ? `${id} (ligne ${i + 1})` : id;
  }

  /**
   * Nom du champ ID figé pendant qu'on y tape : sinon il changerait à chaque chiffre (« ID du VLAN 1 », puis
   * « ID du VLAN 15 ») et le lecteur d'écran le relirait. Repris à la sortie du champ ; les autres champs et le
   * bouton Supprimer suivent le numéro tout de suite.
   */
  let idName = $state<{ v: Vlan; name: string } | null>(null);
  function idFocusOut(v: Vlan) {
    // Ligne retirée de la page avec le focus : focusout arrive pendant sa destruction, où modifier un état est interdit.
    queueMicrotask(() => {
      if (idName?.v === v) idName = null;
    });
  }

  /** Exemple de passerelle tiré du réseau de la ligne (première adresse) ; « facultatif » sans réseau lisible. */
  function gatewayHint(network: string): string {
    const c = parseCidr(network.trim());
    if (!c || c.prefix > 30) return 'facultatif';
    const first = networkOf(c.ip, c.prefix) + 1;
    return isHostAddress(first, c.prefix) ? `ex. ${formatIp(first)}` : 'facultatif';
  }

  /** Supprime la ligne après confirmation, puis retire le VLAN de ses usages (removeVlanUsages). */
  async function removeVlan(i: number) {
    const v = project.vlans[i];
    const name = rowName(v, i);
    const ok = await askConfirm({
      title: `Supprimer le VLAN ${vlanLabel(v)} ?`,
      detail: VLAN_REMOVE_DETAIL,
      confirm: `Supprimer le VLAN ${name}`,
      cancel: 'Garder',
      danger: true,
    });
    // La ligne a pu bouger pendant la question : on retire bien celle qui a été nommée.
    const at = project.vlans.indexOf(v);
    if (!ok || at < 0) return;
    project.vlans.splice(at, 1);
    removeVlanUsages(project, v.id);
    focusRow(rows, at, addButton);
  }

  // Projet ouvert sur le plan (« Nouveau projet », fichier sans équipement) : focus sur son titre.
  onMount(() => {
    if (!formFocus.pending) return;
    formFocus.pending = false;
    document.getElementById('col-plan')?.focus();
  });

  // Alerte du plan cliquée : focus sur la ligne du VLAN, ou sur le titre si l'assistant est ouvert (sa saisie reste).
  $effect(() => {
    const i = planFocus.index;
    if (i === null) return;
    planFocus.index = null;
    tick().then(() => (assistant
      ? document.getElementById('col-plan')
      : rows?.querySelectorAll('.vlan')[i]?.querySelector('input'))?.focus());
  });

  function addVlan() {
    const used = new Set(project.vlans.map((v) => v.id));
    let id = 10;
    while (used.has(id)) id += 10;
    project.vlans.push({ id, name: '', network: '' });
  }

  /** Alertes des lignes du plan, regroupées une seule fois par calcul des alertes. */
  const byRow = $derived(alertsByVlanRow(alerts()));
  const hasDetails = $derived(project.vlans.some((v) => networkInfo(v.network)));
  /** Passerelle sans routeur sur plus de trois lignes : expliquée une fois au-dessus du tableau, un signe sur chaque ligne. */
  const unserved = (i: number) => byRow.get(i)?.find((a) => a.code === 'gateway-unserved');
  const unservedCount = $derived([...byRow.keys()].filter(unserved).length);
  /** Curseur dans le tableau : le regroupement attend la sortie, sinon les lignes sautent pendant la frappe. */
  let editing = $state(false);
  let wasGrouped = false;
  const grouped = $derived(editing ? wasGrouped : (wasGrouped = unservedCount > 3));
  const vlanAlerts = (i: number) => (byRow.get(i) ?? []).filter((a) => !grouped || a.code !== 'gateway-unserved');
</script>

<div class="head" class:first={!assistant && !project.vlans.length}>
  <h2 id="col-plan" tabindex="-1">Plan d'adressage<Decor zone="title" /></h2>
  {#if !assistant}
    {#if !project.vlans.length}<p class="empty">Commence par tes VLANs : ajoute-les un par un, ou laisse l'assistant VLSM calculer tout le plan.</p>{/if}
    <div class="row">
      {#if hasDetails}<button aria-pressed={planUi.details} onclick={() => (planUi.details = !planUi.details)}>Détails des réseaux</button>{/if}
      <button bind:this={assistantButton} onclick={() => { status = ''; planUi.assistant = true; }}>Assistant VLSM</button>
    </div>
  {/if}
</div>

<!-- Zone d'annonce toujours présente (assistant ouvert ou non) : seul son texte change. -->
<p class="plan-status" class:ok={!!status} role="status">{status}</p>

{#if assistant}
  <div class="assistant-wrap">
    <VlsmAssistant {project} onclose={closeAssistant}
      onapplied={(n, links) => { closeAssistant(); status = `Plan mis à jour : ${[n ? plural(n, 'VLAN') : '', links ? `adresses posées sur ${plural(links, 'liaison')}` : ''].filter(Boolean).join(', ')}.`; }} />
  </div>
{:else}
  {#if grouped}
    <p class="field-warn common" class:served={!unservedCount} id="{uid}-unserved">{plural(unservedCount, 'VLAN')} {unservedCount > 1 ? 'ont' : 'a'} une passerelle qu'aucun équipement ne porte : coche-les {project.devices.some((d) => d.kind === 'switch' && switchL3(d)) ? 'en SVI de routage ou ' : ''}sur un router-on-a-stick, ou donne ces adresses à des interfaces.</p>
  {/if}
  <table aria-labelledby="col-plan" class:hidden={project.vlans.length === 0} onfocusin={() => (editing = true)}
    onfocusout={(e) => (editing = e.currentTarget.contains(e.relatedTarget as Node | null))}>
    <thead>
      <tr>
        <th scope="col" class="c-id">ID</th>
        <th scope="col">Nom</th>
        <th scope="col">Réseau</th>
        <th scope="col">Passerelle</th>
        <th scope="col" class="c-act"><span class="visually-hidden">Actions</span></th>
      </tr>
    </thead>
    <tbody bind:this={rows}>
      {#each project.vlans as v, i (v)}
        {@const list = vlanAlerts(i)}
        {@const desc = [describedBy(list, `${uid}-${i}`), grouped && unserved(i) && `${uid}-unserved`].filter(Boolean).join(' ') || undefined}
        {@const n = rowName(v, i)}
        {@const fiber = fiberOf(project.vlans, v.id)}
        {@const detailed = planUi.details && networkInfo(v.network) !== null}
        <tr class="vlan" class:flagged={detailed || list.length > 0} data-row style:--strand={fiber ? `var(--fiber-${fiber})` : null}>
          <td data-label="ID" class="idcell" onfocusin={() => (idName = { v, name: `ID du VLAN ${n}` })} onfocusout={() => idFocusOut(v)}>
            <VlanIdInput bind:value={v.id} text={idName?.v === v ? idName.name : `ID du VLAN ${n}`} hideLabel describedby={desc} /></td>
          <td data-label="Nom"><input type="text" spellcheck="false" autocapitalize="off" aria-label="Nom du VLAN {n}" aria-describedby={desc} bind:value={v.name} /></td>
          <td data-label="Réseau"><input type="text" spellcheck="false" autocapitalize="off" aria-label="Réseau du VLAN {n}" aria-describedby={desc} bind:value={v.network} placeholder="192.168.10.0/24" /></td>
          <td data-label="Passerelle"><input type="text" spellcheck="false" autocapitalize="off" aria-label="Passerelle du VLAN {n}" aria-describedby={desc} value={v.gateway ?? ''}
            oninput={(e) => (v.gateway = e.currentTarget.value || undefined)} placeholder={gatewayHint(v.network)} /></td>
          <td class="c-act">
            {#if grouped && unserved(i)}<StateMark state="warning" count={1} said={unserved(i)!.message} bare />{/if}
            <button type="button" class="icon-btn remove" aria-label="Supprimer le VLAN {n}" title="Supprimer le VLAN {n}"
              onclick={() => removeVlan(i)}>
              <svg viewBox="0 0 16 16" width="14" height="14" aria-hidden="true" focusable="false">
                <path d="M3.5 3.5l9 9M12.5 3.5l-9 9" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" />
              </svg>
            </button>
          </td>
        </tr>
        {#if detailed}
          <tr class="details" class:flagged={list.length > 0}><td colspan="5" style:--strand={fiber ? `var(--fiber-${fiber})` : null}><VlanDetails vlan={v} /></td></tr>
        {/if}
        {#if list.length}
          <tr class="alerts"><td colspan="5"><FieldAlerts {list} id="{uid}-{i}" /></td></tr>
        {/if}
      {/each}
    </tbody>
  </table>
  <div class="actions"><button type="button" class="add" bind:this={addButton} onclick={() => { status = ''; addVlan(); }}><span class="plus">+</span> VLAN</button></div>
{/if}

<style>
  .head { display: flex; flex-wrap: wrap; align-items: center; gap: 0.75rem 1rem; margin-bottom: 1rem; max-width: 60rem; }
  h2 { font-size: 1.25rem; flex: 1; }
  /* Plan vide : la consigne puis ses deux boutons, sous le titre, là où l'œil arrive. */
  .first > h2, .first > .empty { flex: 1 0 100%; max-width: none; margin: 0; }
  .assistant-wrap { max-width: 60rem; }
  .row { display: flex; flex-wrap: wrap; gap: 0.5rem; }
  .plan-status { margin: 0; max-width: 60rem; }
  .ok { margin: 0 0 0.75rem; padding: 0.4rem 0.6rem; background: var(--ok-bg); color: var(--ok); border-radius: 6px; font-size: 0.9rem; max-width: 60rem; }
  .empty { color: var(--muted); max-width: 40rem; }
  table { width: 100%; max-width: 60rem; border-collapse: collapse; font-variant-numeric: tabular-nums; }
  table.hidden { display: none; }
  th {
    text-align: left; font-size: 0.8rem; font-weight: 600; color: var(--muted);
    padding: 0 0.5rem 0.4rem; border-bottom: 1px solid var(--border);
  }
  td { padding: 0.4rem 0.5rem; border-bottom: 1px solid var(--border); vertical-align: top; }
  tr.flagged td { border-bottom: none; }
  tr.alerts td { padding-top: 0; }
  tr.details td { padding: 0 0.5rem 0.5rem 0.8rem; box-shadow: inset 4px 0 0 var(--strand, transparent); }
  .c-id { width: 6.5rem; }
  /* Brin du VLAN, le même que sur les ports et dans la configuration générée. */
  .idcell { box-shadow: inset 4px 0 0 var(--strand, transparent); padding-left: 0.8rem; }
  .c-act { width: 4rem; text-align: right; white-space: nowrap; }
  .actions { max-width: 60rem; }
  .common { max-width: 60rem; margin: 0 0 1rem; }
  .served { visibility: hidden; }
  td input { width: 100%; min-width: 0; }
  td :global(input[type='number']) { width: 100%; }
  td :global(.field-err) { margin: 0.3rem 0 0; }
  .icon-btn { color: var(--muted); }
  /*
   * Zone du plan étroite (téléphone) : chaque VLAN devient une petite fiche à deux colonnes, libellés
   * au-dessus des champs. Requête sur la largeur de la zone (conteneur « plan » de Workspace), pas de la
   * fenêtre. Certains navigateurs ne voient alors plus un tableau ; chaque champ garde son nom complet
   * (« Réseau du VLAN 2 »), rien ne se perd.
   */
  @container plan (width < 38rem) {
    thead { display: none; }
    tr.vlan { display: grid; grid-template-columns: 5.5rem 1fr auto; gap: 0.4rem 0.5rem; padding: 0.6rem 0 0.6rem 0.6rem; border-bottom: 1px solid var(--border); box-shadow: inset 4px 0 0 var(--strand, transparent); }
    tr.vlan.flagged { border-bottom: none; }
    tr.vlan td { display: block; padding: 0; border: none; }
    tr.vlan td.idcell { box-shadow: none; }
    tr.vlan td[data-label]::before { content: attr(data-label); display: block; font-size: 0.78rem; color: var(--muted); margin-bottom: 0.15rem; }
    tr.vlan td[data-label='Réseau'] { grid-column: 1 / 3; grid-row: 2; }
    tr.vlan td[data-label='Passerelle'] { grid-column: 1 / 3; grid-row: 3; }
    tr.vlan td.c-act { grid-column: 3; grid-row: 1; align-self: end; width: auto; }
    tr.alerts, tr.details { display: block; }
    tr.details td { display: block; padding: 0 0 0.6rem 0.6rem; }
    tr.alerts td { display: block; padding: 0 0 0.6rem; }
  }
</style>
