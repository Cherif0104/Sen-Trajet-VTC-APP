/**
 * Script en ligne du layout navette : Chrome peut émettre `beforeinstallprompt` avant l'hydratation,
 * l'événement est alors gardé sur `window` jusqu'à ce que le module d'installation le récupère.
 */
export const EARLY_INSTALL_CAPTURE =
  "addEventListener('beforeinstallprompt',function(e){e.preventDefault();window.__navetteInstall=e});";
