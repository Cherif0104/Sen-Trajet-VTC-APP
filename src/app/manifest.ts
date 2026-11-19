import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "SENTRAJET PREMIUM",
    short_name: "SENTRAJET",
    description: "Exploitation, colis, recettes et dépenses sur le terrain.",
    start_url: "/connexion",
    scope: "/",
    display: "standalone",
    orientation: "portrait",
    background_color: "#080808",
    theme_color: "#080808",
    lang: "fr",
    icons: [
      { src: "/icons/icon-192.png", sizes: "192x192", type: "image/png" },
      { src: "/icons/icon-512.png", sizes: "512x512", type: "image/png" },
      { src: "/icons/icon-maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
    shortcuts: [
      { name: "Saisie rapide", url: "/admin/saisie" },
      { name: "Saisie chauffeur", url: "/chauffeur/saisie" },
    ],
  };
}
