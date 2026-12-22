import React from "react";
import ReactDOM from "react-dom/client";
import { BrowserRouter } from "react-router-dom";
import App from "./App";
import { AuthProvider } from "./auth/AuthContext";
import { ThemeProvider } from "./theme/ThemeContext";
import "./i18n";
import "./index.css";

// Le service worker (registerType: "autoUpdate", voir vite.config.ts) active la nouvelle
// version dès qu'il la détecte (skipWaiting + clientsClaim), mais ça ne remplace pas le JS déjà
// chargé en mémoire dans l'onglet ouvert. Sans ce rechargement, une PWA installée sur téléphone
// (rarement vraiment "fermée", juste mise en arrière-plan par l'OS) peut continuer à afficher
// l'ancienne version indéfiniment malgré une mise à jour du serveur.
if ("serviceWorker" in navigator) {
  let refreshing = false;
  navigator.serviceWorker.addEventListener("controllerchange", () => {
    if (refreshing) return;
    refreshing = true;
    window.location.reload();
  });
}

ReactDOM.createRoot(document.getElementById("root")!).render(
  <React.StrictMode>
    <ThemeProvider>
      <BrowserRouter>
        <AuthProvider>
          <App />
        </AuthProvider>
      </BrowserRouter>
    </ThemeProvider>
  </React.StrictMode>
);
