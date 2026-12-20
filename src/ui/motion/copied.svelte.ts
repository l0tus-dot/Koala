/** Retour de « Copier » : clé du bouton qui vient de copier, pendant deux secondes. clear : copie périmée, ou démontage. */
export function copiedState(): { readonly key: string | null; show: (key: string) => void; clear: () => void } {
  let key = $state<string | null>(null);
  let timer: ReturnType<typeof setTimeout> | undefined;
  return {
    get key() { return key; },
    show(k) {
      key = k;
      clearTimeout(timer);
      timer = setTimeout(() => (key = null), 2000);
    },
    clear() {
      clearTimeout(timer);
      key = null;
    },
  };
}
