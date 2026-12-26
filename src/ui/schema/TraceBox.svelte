<script lang="ts">
  import { onDestroy, onMount, tick, untrack } from 'svelte';
  import { formatIp, parseIp } from '../../addressing/ip';
  import type { End, Flow } from '../../simulation/types';
  import { hostName } from '../devices';
  import Field from '../forms/Field.svelte';
  import { SERVICES, serviceOf } from '../tests/results';
  import { alerts, goToAlert } from '../state.svelte';
  import { nameOf, schema } from './schema.svelte';
  import { takeFocus, tracing } from './tracing.svelte';

  /** « Est-ce que ça passe ? » : la question, le verdict calculé et, repliées, les étapes que le dessin suit. */
  type Form = { from: string; to: string; ip: string; service: (typeof SERVICES)[number]['key']; port: string };

  function read(f: Flow | null): Form {
    const end = (e?: End) => (e ? (e.kind === 'host' ? e.id : e.kind) : '');
    const s = serviceOf(f ?? { protocol: 'icmp', port: null });
    return {
      from: end(f?.from), to: end(f?.to), ip: f?.to.kind === 'ip' ? formatIp(f.to.ip) : '',
      service: s.key, port: s.port === null ? String(f?.port ?? '') : '',
    };
  }
  let form = $state(read(tracing.flow));
  const hosts = $derived(schema.project?.hosts ?? []);
  const own = $derived(form.service === 'tcp' || form.service === 'udp');
  const ip = $derived(parseIp(form.ip));
  const port = $derived(/^\d{1,5}$/.test(form.port.trim()) && Number(form.port) >= 1 && Number(form.port) <= 65535 ? Number(form.port) : null);

  /** Ce qu'il reste à dire avant de pouvoir répondre ; '' si la question est complète. */
  const missing = $derived.by(() => {
    if (!hosts.length) return 'Ajoute d’abord une machine au schéma.';
    if (!form.from || !form.to) return 'Choisis le départ et l’arrivée.';
    if (form.to === 'ip' && ip === null) return 'Écris une adresse complète, par exemple 8.8.8.8.';
    return own && port === null ? 'Écris un port de 1 à 65535.' : '';
  });

  /** Dernière question envoyée au dessin, pour reconnaître celle qui vient d'ailleurs. */
  let sent = JSON.stringify(tracing.flow);
  function change() {
    const end = (v: string): End => (v === 'internet' ? { kind: 'internet' } : v === 'ip' ? { kind: 'ip', ip: ip! } : { kind: 'host', id: v });
    const s = SERVICES.find((x) => x.key === form.service)!;
    tracing.flow = missing ? null : { from: end(form.from), to: end(form.to), protocol: s.protocol, port: own ? port : s.port };
    sent = JSON.stringify(tracing.flow);
    if (schema.step !== null) schema.step = 0;
  }
  $effect(() => {
    const now = JSON.stringify(tracing.flow);
    if (now === untrack(() => sent)) return;
    sent = now;
    form = read(tracing.flow);
    if (untrack(() => schema.step) !== null) schema.step = 0;
  });

  const t = $derived(schema.trace);
  const gone = $derived(schema.gone);
  const verdict = $derived.by((): { sign: string; tone: string; text: string } | null => {
    if (!t) return null;
    const said = (sign: string, tone: string, text: string) => ({ sign, tone, text: gone ? `${text} avec cette panne` : text });
    if (t.verdict === 'unknown') return said('?', '', 'Impossible à dire');
    if (t.verdict === 'pass') return said('✓', 'ok', t.leaves && tracing.flow?.from.kind === 'host' ? 'Prévu : le paquet sort du réseau' : 'Prévu : ça passe');
    // Au retour, la demande n'est « arrivée » que si la réponse part d'un élément dessiné.
    const start = t.back[0];
    return said('✕', 'ko', t.stop.way === 'out' || !start ? 'Prévu : bloqué' : `Prévu : la demande ${start.at === null ? 'sort' : 'arrive'}, la réponse est bloquée`);
  });
  /** Machine sans prise parce que son équipement est en panne : le moteur la croit débranchée. */
  const dead = $derived(t?.verdict === 'blocked' && t.stop.code === 'host-unplugged' && gone && 'device' in gone && schema.hostById.get(t.stop.at ?? '')?.link?.deviceId === gone.device ? gone.device : null);
  const why = $derived.by(() => {
    if (!t) return '';
    if (t.verdict === 'pass') return t.leaves && tracing.flow?.from.kind === 'host' ? 'Koala ne sait pas ce qu’il devient ensuite.' : '';
    if (t.verdict === 'unknown') return `${t.why[0].toUpperCase()}${t.why.slice(1)}`;
    // Espaces insécables : un guillemet ne reste pas seul en fin de ligne.
    return dead ? `${nameOf(t.stop.at!)} est branché sur ${nameOf(dead)}, en panne.` : t.stop.text.replace(/« /g, '«\u00a0').replace(/ »/g, '\u00a0»');
  });

  /** Champ d'un arrêt que le moteur situe sans le nommer. */
  const FIELDS: Record<string, string> = { 'no-route': 'staticRoutes', leaks: 'staticRoutes', loop: 'staticRoutes', 'nat-port': 'nat', 'nat-hairpin': 'nat', 'vlan-missing': 'vlanIds' };
  const setting = $derived.by(() => {
    if (t?.verdict !== 'blocked' || dead) return null;
    const { at, code, path, text } = t.stop;
    const d = schema.byId.get(at ?? '');
    // Pendant une panne, seul un réglage nommé est en cause ; le reste vient de la panne.
    if (!at || (gone && !path) || !(d || (schema.hostById.has(at) && code.startsWith('host-')))) return null;
    const field = path ?? (code === 'trunk-vlan' ? (d?.kind === 'router' ? 'roas' : 'trunks') : FIELDS[code]);
    // Une alerte sur le même réglage : la suivre mène au champ exact, sinon à sa catégorie.
    return alerts().find((a) => a.deviceId === at && (a.code === code || (!!path && a.field === path))) ?? { level: 'error' as const, code: 'link-target-missing' as const, message: text, deviceId: at, field };
  });

  const at = $derived(schema.step === null ? 0 : Math.min(schema.step, schema.walk.length - 1));
  const here = $derived(schema.walk[at]);
  /** Rang de l'étape dans son sens, aller ou retour. */
  const rank = $derived.by(() => {
    const same = schema.walk.filter((s) => s.way === here?.way);
    return `${here?.way === 'back' ? 'Retour' : 'Aller'}, étape ${same.indexOf(here) + 1} sur ${same.length}`;
  });
  const go = (i: number) => { if (i >= 0 && i < schema.walk.length) schema.step = i; };

  let box = $state<HTMLElement>();
  onMount(() => {
    const by = takeFocus();
    if (!by) return;
    const [a, b, more] = by === 'box' ? schema.hosts : [];
    if (a && b && !more) Object.assign(form, { from: a, to: b });
    if (a && !b && !form.from) form.from = a;
    void tick().then(() => {
      // Un trajet imposé reste tel quel, même si le projet n'a plus de machine.
      if (by === 'box') change();
      ([...box!.querySelectorAll('select')].find((s) => !s.value) ?? box!.querySelector('select'))?.focus();
    });
  });
  onDestroy(() => (schema.step = null));
  function close() {
    tracing.open = false;
    document.getElementById('trace-open')?.focus();
  }
  function onkeydown(e: KeyboardEvent) {
    // Câble en cours, menu ouvert, confirmation : Échap les concerne d'abord.
    // Une liste dépliée aussi : Échap la referme, elle seule.
    if (e.key !== 'Escape' || (CSS.supports?.('selector(select:open)') && box?.querySelector('select:open'))) return;
    if (e.defaultPrevented || !(box?.contains(e.target as Node) || e.target === document.body)) return;
    e.preventDefault();
    close();
  }
</script>

<svelte:window {onkeydown} />

<section id="trace-box" bind:this={box} aria-labelledby="trace-title">
  <div class="head">
    <h2 id="trace-title">Est-ce que ça passe ?</h2>
    <button type="button" class="icon-btn" aria-label="Fermer le test" title="Fermer le test" onclick={close}>✕</button>
  </div>
  <div class="ask">
    <Field label="De">
      {#snippet children(f)}<select id={f} bind:value={form.from} onchange={change}>
        <option value="" disabled>Choisir…</option>
        {#each hosts as h (h.id)}<option value={h.id} disabled={h.id === form.to}>{hostName(h)}</option>{/each}
        <option value="internet" disabled={form.to === 'internet'}>Internet</option>
      </select>{/snippet}
    </Field>
    <Field label="Vers">
      {#snippet children(f)}<select id={f} bind:value={form.to} onchange={change}>
        <option value="" disabled>Choisir…</option>
        {#each hosts as h (h.id)}<option value={h.id} disabled={h.id === form.from}>{hostName(h)}</option>{/each}
        <option value="internet" disabled={form.from === 'internet'}>Internet</option>
        <option value="ip">Adresse IP…</option>
      </select>{/snippet}
    </Field>
    {#if form.to === 'ip'}
      <Field label="Adresse IP">
        {#snippet children(f)}<input id={f} type="text" spellcheck="false" placeholder="8.8.8.8" bind:value={form.ip} oninput={change} />{/snippet}
      </Field>
    {/if}
    <Field label="Service">
      {#snippet children(f)}<select id={f} bind:value={form.service} onchange={change}>{#each SERVICES as s (s.key)}<option value={s.key}>{s.label}</option>{/each}</select>{/snippet}
    </Field>
    {#if own}
      <Field label="Port">
        {#snippet children(f)}<input id={f} type="text" inputmode="numeric" placeholder="8080" bind:value={form.port} oninput={change} />{/snippet}
      </Field>
    {/if}
  </div>

  <!-- Zone annoncée toujours présente : remplie après coup, elle se fait entendre. -->
  <div role="status">
    {#if verdict}
      <p class="verdict {verdict.tone}"><span class="sign">{verdict.sign}</span> <strong>{verdict.text}</strong></p>
      {#if why}<p class="why">{why}</p>{/if}
    {:else}<p class="hint">{missing}</p>{/if}
  </div>
  {#if gone && !schema.impact && tracing.outage}
    <p class="hint">Panne choisie dans les tests : {tracing.outage.label}. <button type="button" class="quiet" onclick={() => (tracing.outage = null)}>Annuler la panne</button></p>
  {/if}
  {#if setting}<button type="button" class="go" onclick={() => goToAlert(setting)}>Ouvrir le réglage</button>{/if}

  {#if schema.walk.length}
    <details bind:open={() => schema.step !== null, (open) => { if (open !== (schema.step !== null)) schema.step = open ? 0 : null; }}>
      <summary>Voir les étapes</summary>
      <!-- aria-disabled : désactivé pour de bon, le bouton perdrait le clavier au bout du trajet. -->
      <div class="actions">
        <button type="button" class="small" aria-disabled={at === 0} onclick={() => go(at - 1)}>Précédent</button>
        <button type="button" class="small" aria-disabled={at >= schema.walk.length - 1} onclick={() => go(at + 1)}>Suivant</button>
      </div>
      <div aria-live="polite"><p class="rank">{rank}</p><p>{here?.text}</p></div>
      {#each t?.notes ?? [] as note (note)}<p class="hint">{note}</p>{/each}
    </details>
  {/if}
</section>

<style>
  section { flex: none; max-height: 75%; overflow: auto; padding: 0.8rem 1.1rem 0.9rem; border-bottom: 1px solid var(--border); }
  .head { display: flex; justify-content: space-between; align-items: center; gap: 0.5rem; }
  h2 { margin: 0; font-size: 1.05rem; }
  .ask { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 0.4rem 0.7rem; margin: 0.4rem 0 0.7rem; }
  .ask :global(:is(select, input)) { width: 100%; }
  p { margin: 0.3rem 0; font-size: 0.9rem; overflow-wrap: anywhere; }
  .verdict { font-size: 1rem; }
  .sign { font-weight: 700; }
  .ok { color: var(--ok); }
  .ko { color: var(--danger); }
  details { margin-top: 0.6rem; }
  .actions { margin: 0.5rem 0; }
  [aria-disabled='true'] { opacity: 0.5; cursor: default; }
  .go { margin-inline-start: -0.5rem; }
  .rank { color: var(--muted); font-size: 0.85rem; }
</style>
