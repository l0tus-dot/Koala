<script lang="ts">
  import { getModel, portExample } from '../catalog/models';
  import { fullIfaceName } from '../catalog/ports';
  import Decor from './Decor.svelte';
  import { highlightLine, maskSecret } from './highlight';
  import { OPTIONS, defaultSettings, valueText, type OptionId } from './settings-list';
  import { settings } from './settings.svelte';

  /** Koala en miniature, dessiné avec les réglages en cours ; aim : option visée, dont la zone est entourée et l'état expliqué. */
  let { aim }: { aim: OptionId | null } = $props();

  type Zone = 'menu' | 'form' | 'conf' | 'all';
  /** Zone changée par l'option visée : celle de sa catégorie, sauf exceptions. */
  const ZONES: Partial<Record<OptionId, Zone>> = {
    nav: 'all', decor: 'form', fields: 'form', outputPosition: 'conf', openPage: 'form', start: 'all',
    switchModel: 'form', routerModel: 'form', switchPrefix: 'form', routerPrefix: 'form',
  };
  const BY_CATEGORY: Record<string, Zone> = { look: 'all', menu: 'menu', work: 'form', output: 'conf', devices: 'conf', data: 'conf' };
  const zone = $derived(aim && (ZONES[aim] ?? BY_CATEGORY[OPTIONS[aim].category]));

  const docked = $derived(settings.nav === 'dock');
  const collapsed = $derived(settings.menuCollapsed && !docked);
  const sw = $derived(settings.switchPrefix);
  /** Page montrée au milieu : change seulement pour les options qui en décident. */
  const page = $derived(aim === 'openPage' ? settings.openPage : aim === 'start' && settings.start === 'home' ? 'home' : 'device');

  const devices = $derived.by(() => {
    const list = [
      { name: `${settings.routerPrefix}1`, router: true, alert: false },
      { name: `${sw}2`, router: false, alert: false },
      { name: `${sw}1`, router: false, alert: true },
    ];
    switch (settings.deviceSort) {
      case 'name': return list.sort((a, b) => a.name.localeCompare(b.name, 'fr', { numeric: true }));
      case 'kind': return list.sort((a, b) => Number(a.router) - Number(b.router));
      case 'problems': return list.sort((a, b) => Number(b.alert) - Number(a.alert));
      default: return list;
    }
  });

  /** Équipement montré : le premier de la liste quand on règle ce que Koala ouvre, comme dans l'application. */
  const first = $derived(aim === 'openPage' || aim === 'start');
  const router = $derived(first ? devices[0].router : aim === 'routerModel' || aim === 'routerPrefix');
  const name = $derived(first ? devices[0].name : router ? `${settings.routerPrefix}1` : `${sw}1`);
  const model = $derived(router ? settings.routerModel : settings.switchModel);
  /** Port montré : un port que ce modèle possède. */
  const port = $derived(router ? getModel(model)!.interfaces[0] : portExample(model)[1]);

  /** Les commentaires n'existent que dans le texte copié : montrés quand on les règle. */
  const copied = $derived(aim === 'comments');
  const lines = $derived([
    copied && settings.comments && '! === Configuration de base ===',
    `hostname ${name}`,
    settings.noDomainLookup && 'no ip domain-lookup',
    'enable secret Lycee2026',
    settings.encryptPasswords && 'service password-encryption',
    'line console 0',
    settings.loggingSync && ' logging synchronous',
    ...(router ? [`interface ${fullIfaceName(port)}`, ' no shutdown'] : [
      ...(settings.vlanDetails ? ['! VLAN 20 : 172.16.0.128/26', '! Masque     : 255.255.255.192'] : []),
      'vlan 20',
      `interface ${fullIfaceName(port)}`, ' switchport access vlan 20',
    ]),
    'end',
    settings.save && 'write memory',
  ].filter((l) => l !== false).map((l) => (settings.hideSecrets && !copied ? maskSecret(l) : l)));
  const files = $derived(settings.split ? devices.map((d) => `${d.name}.txt`) : ['Mon-projet-configs.txt']);
</script>

<div class="preview">
  <h2>Ce que ça donne</h2>
  <div class="frame">
    <div class="mini {settings.outputPosition} {settings.fields}" class:docked class:collapsed class:fixed={!settings.fitSpace} data-size={settings.codeSize}
      data-zone={zone} style:--menu={settings.sideWidth === null ? null : `${settings.sideWidth / 16}em`} aria-hidden="true">
      <div class="bar">{#if settings.nav === 'menu'}<b>Koala ▾</b><s>Mon projet</s><b class="end">Enregistrer</b>{:else}<b>Koala</b>Accueil <span>Ouvrir</span><s>Mon projet</s><b>Enregistrer</b><span class="end">Paramètres</span>{/if}</div>
      {#if settings.nav === 'menu' && aim === 'nav'}<div class="drop">Accueil<br />Ouvrir<br />Paramètres</div>{/if}
      <div class="menu">
        <i class:on={page === 'plan'}>{collapsed ? 'Plan' : "Plan d'adressage"}</i>
        <i class:on={page === 'schema'}>Schéma</i>
        <i class:on={page === 'configs'}>{collapsed ? 'Conf.' : 'Configurations'}</i>
        <i class:on={page === 'tests'}>Tests</i>
        {#each devices as d (d)}<i class:on={page === 'device' && d.name === name}>{d.name}{#if d.alert && !collapsed && !docked}<em>1 alerte</em>{/if}</i>{/each}
      </div>
      {#if !settings.contrast}
        {#if !docked}<Decor zone="rail" set={settings.decor} area="2 / 1 / -1 / 2" />{/if}
        <Decor zone="page" set={settings.decor} area="2 / 2 / 3 / 3" />
      {/if}
      <div class="form">
        {#if page === 'home'}
          <b>Accueil</b><p>Nouveau projet</p><p>Reprendre « Mon projet »</p><p>Ouvrir un fichier</p>
        {:else if page === 'plan'}
          <b>Plan d'adressage</b><p>10 Admin, 172.16.0.192/27</p><p>20 Profs, 172.16.0.128/26</p>
        {:else if page === 'schema'}
          <b>Schéma</b><p>{settings.routerPrefix}1</p><p>{sw}1, {sw}2</p>
        {:else if page === 'configs'}
          <b>Configurations</b><p>{sw}1</p><p>{sw}2</p><p>{settings.routerPrefix}1</p>
        {:else if page === 'tests'}
          <b>Tests</b><p>PC1 vers PC2, ping</p><p>PC1 vers Internet, ping</p>
        {:else}
          <b>{name}</b><small>{model}</small>
          <span class="line">{router ? 'Interface' : 'Ports'}<p>{port}</p></span>
          <span class="line">{router ? 'Adresse IP' : 'VLAN'}{#if router}<p>172.16.0.254</p>{:else}<u>20 – Profs</u>{/if}</span>
          {#if aim === 'vlanBubble' && settings.vlanBubble}<span class="bubble">VLAN 20, Profs<br />172.16.0.128/26</span>{/if}
        {/if}
      </div>
      <div class="conf">
        {#if aim === 'split'}
          <b>Fichiers téléchargés</b>{#each files as f (f)}<p>{f}</p>{/each}
        {:else}
          <b>{copied ? 'Texte copié' : `Configuration de ${name}`}</b>
          {#if !copied}<small>{settings.explanations ? '▾ Explication' : '▸ Explication'}{#if settings.explanations}<br />Le nom apparaît dans l’invite de commandes.{/if}</small>{/if}
          <pre class:numbered={settings.lineNumbers && !copied}>{#each lines as l, i (i)}{#if i}{'\n'}{/if}<span>{#if settings.colors && !copied}{#each highlightLine(l) as t}<span class={t.kind}>{t.text}</span>{/each}{:else}{l}{/if}</span>{/each}</pre>
        {/if}
      </div>
    </div>
  </div>
  <p class="said">
    {#if aim}<strong>{OPTIONS[aim].label}</strong> : {valueText(aim, settings[aim])}.
      {#if settings[aim] === defaultSettings()[aim]}C’est le réglage d’origine.{:else}À l’origine : {valueText(aim, defaultSettings()[aim])}.{/if}
    {:else}Passe sur un réglage : la partie de Koala qu’il change s’entoure de vert.{/if}
  </p>
</div>

<style>
  .preview { min-width: 0; }
  h2 { margin-bottom: 0.7rem; font-size: 1.05rem; }
  .frame { container-type: inline-size; }
  /* Tout est en em : la miniature grandit avec la place. */
  .mini {
    --px: 2; position: relative; display: grid; grid-template: 2.6em minmax(0, 1fr) / var(--menu, 11em) minmax(0, 1fr) minmax(0, 1.15fr);
    font-size: clamp(0.5rem, 1.75cqi, 1rem); line-height: 1.45; height: 30em; overflow: hidden; background: var(--bg);
    border: 1px solid var(--field-border); border-radius: 6px;
  }
  .mini > div { min-width: 0; overflow: hidden; }
  .mini.collapsed { --menu: 4.6em !important; }
  .mini.below { grid-template: 2.6em minmax(0, 1fr) minmax(0, 1.15fr) / var(--menu, 11em) minmax(0, 1fr); }
  .mini.hidden { grid-template-columns: var(--menu, 11em) minmax(0, 1fr); }
  .hidden .conf { display: none; }
  b { display: block; font-size: 1.2em; }
  small { color: var(--muted); font-size: 0.9em; }
  .mini p { margin: 0.35em 0 0; padding: 0.3em 0.6em; border: 1px solid var(--border); border-radius: 4px; background: var(--surface); }
  .bar { grid-column: 1 / -1; display: flex; align-items: center; gap: 0.8em; padding: 0 1em; border-bottom: 1px solid var(--border); background: var(--surface); white-space: nowrap; }
  .bar b { font-size: 1em; }
  .bar s { padding: 0.15em 0.6em; border: 1px solid var(--field-border); border-radius: 3px; text-decoration: none; }
  .end { margin-left: auto; }
  .mini > .drop { position: absolute; z-index: 1; top: 2.8em; left: 0.6em; padding: 0.4em 1em; border: 1px solid var(--field-border); border-radius: 4px; background: var(--surface); line-height: 1.9; }
  /* Dock : la colonne du menu à zéro, une rangée de plus en bas. */
  .mini.docked { --menu: 0px !important; grid-template-rows: 2.6em minmax(0, 1fr) auto; }
  .mini.docked.below { grid-template-rows: 2.6em minmax(0, 1fr) minmax(0, 1.15fr) auto; }
  .docked .form { grid-area: 2 / 2; }
  .docked .conf { grid-area: 2 / 3; }
  .docked.below .conf { grid-area: 3 / 2; }
  .menu { position: relative; grid-row: 2 / -1; display: flex; flex-direction: column; gap: 0.25em; padding: 0.7em 0.5em; background: var(--rail); color: var(--rail-ink); }
  .docked .menu { grid-area: -2 / 1 / -1 / -1; flex-direction: row; justify-self: center; margin: 0.4em; padding: 0.3em; border-radius: 0.7em; }
  .menu i { display: flex; justify-content: space-between; gap: 0.5em; padding: 0.3em 0.55em; border-radius: 3px; font-style: normal; white-space: nowrap; overflow: hidden; }
  .menu .on { background: var(--rail-on); color: var(--rail-on-ink); font-weight: 700; }
  .menu em { font-style: normal; font-size: 0.85em; font-weight: 400; }
  .form { position: relative; padding: 1em 1.2em; }
  .line { display: block; margin-top: 0.8em; }
  .fixed .line { max-width: 12em; }
  .line p { border-color: var(--field-border); }
  u { display: block; width: max-content; padding: 0.2em 0.1em; color: var(--accent); font-weight: 700; text-decoration: none; border-bottom: 2px dotted var(--field-border); }
  .marker u { color: inherit; padding-inline: 0.3em; border-bottom-style: solid; background: linear-gradient(var(--marker), var(--marker)) no-repeat 0 60% / 100% 62%; }
  .bubble { position: absolute; top: 15.5em; left: 2.5em; padding: 0.4em 0.7em; border-radius: 4px; background: var(--text); color: var(--bg); }
  .conf { padding: 1em; border-left: 1px solid var(--border); background: var(--surface); }
  .below .conf { border-left: 0; border-top: 1px solid var(--border); }
  pre { margin: 0.6em 0 0; padding: 0.6em 0.7em; border-radius: 4px; background: var(--bg); font: 1em / 1.55 ui-monospace, 'Cascadia Mono', Consolas, monospace; counter-reset: line; }
  [data-size='s'] pre { font-size: 0.85em; }
  [data-size='l'] pre { font-size: 1.2em; }
  .numbered > span { counter-increment: line; }
  .numbered > span::before { content: counter(line); display: inline-block; width: 2ch; margin-right: 1ch; text-align: right; color: var(--muted); }
  .keyword { color: var(--code-keyword); font-weight: 600; }
  .iface { color: var(--code-iface); }
  .comment { color: var(--code-comment); font-style: italic; }
  /* Zone visée : entourée d'un trait de surligneur. */
  .mini::after { content: ''; display: none; position: absolute; inset: 0; border: 4px solid var(--accent); border-radius: 5px; pointer-events: none; }
  .mini[data-zone]::after { display: block; }
  [data-zone='menu']::after { grid-area: 2 / 1 / -1 / 2; border-color: var(--marker-2); }
  .docked[data-zone='menu']::after { grid-area: -2 / 1 / -1 / -1; }
  [data-zone='form']::after { grid-area: 2 / 2 / 3 / 3; }
  [data-zone='conf']::after { grid-area: 2 / 3 / 3 / 4; }
  .below[data-zone='conf']::after { grid-area: 3 / 2 / 4 / 3; }
  /* Masquée : plus de zone à entourer, sa place est rendue au formulaire. */
  .hidden[data-zone='conf']::after { grid-area: 2 / 2 / 3 / 3; }
  .said { margin: 0.7rem 0 0; min-height: 3em; max-width: 62ch; font-size: 0.95rem; color: var(--muted); }
  .said strong { color: var(--text); }
</style>
