<script lang="ts">
  import { answerConfirm, confirmation, restoreFocus } from './confirm.svelte';

  /**
   * Petite fenêtre de confirmation de l'application (à la place de window.confirm) : un titre qui nomme
   * l'élément, une précision facultative, puis le bouton d'action et le bouton pour renoncer. Le focus va
   * sur ce dernier : un Entrée tapé trop vite ne supprime rien.
   */
  const uid = $props.id();
  let dialog = $state<HTMLDialogElement>();
  let cancelButton = $state<HTMLButtonElement>();
  const req = $derived(confirmation.current);

  $effect(() => {
    if (!dialog) return;
    if (req) {
      if (!dialog.hasAttribute('open')) {
        if (typeof dialog.showModal === 'function') dialog.showModal();
        else dialog.setAttribute('open', '');
      }
      cancelButton?.focus();
    } else {
      if (dialog.hasAttribute('open')) {
        if (typeof dialog.close === 'function') dialog.close();
        else dialog.removeAttribute('open');
      }
      // Fenêtre fermée : le reste de la page n'est plus inerte, le focus peut y revenir.
      restoreFocus();
    }
  });

  function onkeydown(e: KeyboardEvent) {
    if (e.key !== 'Escape') return;
    e.preventDefault();
    answerConfirm(false);
  }
</script>

<!-- svelte-ignore a11y_no_noninteractive_element_interactions -->
<dialog bind:this={dialog} class="confirm" aria-labelledby="{uid}-title" aria-describedby={req?.detail ? `${uid}-detail` : undefined}
  onclose={() => answerConfirm(false)} {onkeydown}>
  {#if req}
    <h2 id="{uid}-title">{req.title}</h2>
    {#if req.detail}<p id="{uid}-detail">{req.detail}</p>{/if}
    <div class="row">
      <button type="button" class:danger={req.danger} class:primary={!req.danger} onclick={() => answerConfirm(true)}>{req.confirm}</button>
      <button type="button" bind:this={cancelButton} onclick={() => answerConfirm(false)}>{req.cancel}</button>
    </div>
  {/if}
</dialog>

<style>
  dialog {
    position: fixed; z-index: 30; top: 20%; margin: 0 auto; max-width: min(28rem, calc(100vw - 2rem)); padding: 1rem 1.1rem;
    border: 1px solid var(--border); border-radius: 8px; background: var(--surface); color: var(--text);
  }
  dialog::backdrop { background: rgb(0 0 0 / 0.3); }
  h2 { font-size: 1.05rem; margin: 0 0 0.5rem; overflow-wrap: anywhere; }
  p { margin: 0 0 0.6rem; font-size: 0.9rem; color: var(--muted); }
  .row { display: flex; flex-wrap: wrap; gap: 0.6rem; margin-top: 0.8rem; }
  .danger { background: var(--danger); color: var(--surface); border-color: var(--danger); }
</style>
