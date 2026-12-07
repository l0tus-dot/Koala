/// <reference types="vite-plugin-pwa/vanillajs" />
import { mount } from 'svelte';
import { registerSW } from 'virtual:pwa-register';
import App from './App.svelte';
import { signalerMiseAJour } from './ui/UpdateBanner.svelte';

const app = mount(App, { target: document.getElementById('app')! });

// PWA : enregistre le service worker (travail hors ligne) et, quand une nouvelle version est prête,
// affiche le bandeau « Recharger ». Dans le fichier HTML unique, ce module est vide (vite.config.ts) : rien ne s'affiche.
const mettreAJour = registerSW({
  onNeedRefresh: () => signalerMiseAJour(() => void mettreAJour(true)),
});

export default app;
