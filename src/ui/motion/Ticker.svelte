<script module lang="ts">
  const FORMAT = new Intl.NumberFormat('fr-FR');

  /** Caractères d'un nombre, chacun avec sa place (unités 0, dizaines 1, dixièmes -1) : 9 → 10 garde la colonne des unités. */
  export function places(value: number, format = FORMAT): { char: string; place: number }[] {
    const text = [...format.format(value)];
    const comma = text.findIndex((c) => c === ',');
    const units = comma < 0 ? text.length : comma;
    return text.map((char, i) => ({ char, place: units - 1 - i }));
  }
</script>

<script lang="ts">
  import { appear } from './motion';

  /**
   * Nombre dont les chiffres défilent vers la nouvelle valeur. Chaque colonne est une transition CSS : une valeur reçue
   * en route repart de la position affichée. Seule la valeur finale est dans le texte de la page, donc lue et copiée.
   */
  let { value, format = FORMAT }: { value: number; format?: Intl.NumberFormat } = $props();
  const list = $derived(places(value, format));
</script>

<span class="ticker"><span class="visually-hidden">{format.format(value)}</span><span class="cells" aria-hidden="true">{#each list as c (c.place)}<span
  class:digit={c.char >= '0' && c.char <= '9'} data-char={c.char} style:--n={c.char >= '0' && c.char <= '9' ? c.char : null}
  in:appear></span>{/each}</span></span>

<style>
  .ticker { position: relative; display: inline-block; white-space: pre; font-variant-numeric: tabular-nums; }
  .cells > span { position: relative; display: inline-block; }
  .cells > span:not(.digit)::before { content: attr(data-char); }
  /* Un zéro invisible donne la largeur et la ligne de base ; la bande 0 à 9 glisse derrière cette fenêtre. */
  .digit { clip-path: inset(0); }
  .digit::after { content: '0'; visibility: hidden; }
  .digit::before {
    content: '0\A 1\A 2\A 3\A 4\A 5\A 6\A 7\A 8\A 9'; position: absolute; inset: 0 0 auto; white-space: pre; text-align: center;
    translate: 0 calc(var(--n) * -10%); transition: translate var(--motion-slow) var(--ease-out);
  }
</style>
