// Valeurs injectées au moment de la construction par « define » dans vite.config.ts.
declare const __APP_VERSION__: string;
declare const __BUILD_DATE__: string;

/** Version de Koala, reprise de package.json (ex. « 1.0.0 »). */
export const APP_VERSION: string = __APP_VERSION__;

/** Date de construction, au format AAAA-MM-JJ. */
export const BUILD_DATE: string = __BUILD_DATE__;
