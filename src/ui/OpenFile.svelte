<script lang="ts">
  import { confirmReplace, openFile } from './state.svelte';

  let input: HTMLInputElement;

  /**
   * Clic sur un bouton « Ouvrir » : confirmation, puis choix du fichier. Le focus revient d'abord au bouton :
   * c'est là qu'on retombe en quittant le choix du fichier.
   */
  export async function open(e: MouseEvent) {
    const button = e.currentTarget as HTMLElement;
    if (!(await confirmReplace())) return;
    button.focus();
    input.click();
  }

  async function onFile(e: Event) {
    const input = e.currentTarget as HTMLInputElement;
    const file = input.files?.[0];
    if (file) await openFile(file);
    input.value = '';
  }
</script>

<input bind:this={input} type="file" accept=".json" hidden onchange={onFile} aria-label="Fichier projet" />
