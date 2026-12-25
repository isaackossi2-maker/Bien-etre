import webpush from "web-push";
import { prisma } from "../prisma";

export const VAPID_PUBLIC_KEY = process.env.VAPID_PUBLIC_KEY || "";
const VAPID_PRIVATE_KEY = process.env.VAPID_PRIVATE_KEY || "";

// Les clés sont optionnelles : sans elles, la fonctionnalité se désactive silencieusement
// (voir .env.example) plutôt que de faire planter le serveur au démarrage.
const enabled = !!(VAPID_PUBLIC_KEY && VAPID_PRIVATE_KEY);
if (enabled) {
  webpush.setVapidDetails("mailto:push@appperso.local", VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY);
  console.log("[push] Notifications push activées (clés VAPID détectées).");
} else {
  console.warn("[push] Notifications push désactivées : VAPID_PUBLIC_KEY/VAPID_PRIVATE_KEY absentes.");
}

interface PushPayload {
  title: string;
  body: string;
  tag?: string;
  url?: string;
}

// Aperçu court du contenu d'un message (texte, vocal ou fichier) pour l'affichage dans une
// notification push : partagé entre la messagerie 1:1 et de groupe (même logique, même types).
export function messagePreview(input: { type: "TEXT" | "AUDIO" | "FILE"; content?: string | null; fileName?: string | null }): string {
  if (input.type === "AUDIO") return "Message vocal";
  if (input.type === "FILE") return `Fichier : ${input.fileName ?? ""}`.trim();
  const text = (input.content ?? "").trim();
  return text.length > 80 ? `${text.slice(0, 80)}…` : text;
}

// Notifie tous les appareils abonnés d'un utilisateur (il peut en avoir plusieurs :
// téléphone, ordinateur...). Les abonnements expirés/révoqués (410/404) sont nettoyés
// au passage plutôt que de réessayer indéfiniment dessus. Les échecs sont journalisés (plutôt
// qu'avalés silencieusement comme avant) : sans ça, un problème de clé VAPID ou d'abonnement
// invalide n'apparaît jamais nulle part, impossible à diagnostiquer depuis les logs serveur.
export async function sendPushToUser(userId: string, payload: PushPayload): Promise<void> {
  if (!enabled) {
    console.warn(`[push] Notification ignorée pour ${userId} : VAPID_PUBLIC_KEY/VAPID_PRIVATE_KEY non configurées.`);
    return;
  }
  const subs = await prisma.pushSubscription.findMany({ where: { userId } });
  if (subs.length === 0) {
    console.log(`[push] Aucun abonnement push pour l'utilisateur ${userId} : rien à envoyer.`);
    return;
  }
  const body = JSON.stringify(payload);
  await Promise.all(
    subs.map(async (sub) => {
      try {
        await webpush.sendNotification({ endpoint: sub.endpoint, keys: { p256dh: sub.p256dh, auth: sub.auth } }, body);
        console.log(`[push] Notification envoyée à ${userId} (${sub.endpoint.slice(0, 60)}...)`);
      } catch (err) {
        const statusCode = (err as { statusCode?: number }).statusCode;
        const message = (err as { body?: string; message?: string }).body ?? (err as Error).message;
        console.error(`[push] Échec d'envoi à ${userId} (code ${statusCode ?? "?"}) : ${message}`);
        // 404/410 : le service de push a explicitement révoqué l'abonnement (désinstallation,
        // etc.). 403 "BadJwtToken" : l'abonnement a été créé avec une clé VAPID différente de
        // celle utilisée aujourd'hui pour signer — tout aussi définitif, aucun réessai ne le
        // fera réussir, sans quoi l'abonnement cassé serait retenté indéfiniment à chaque appel.
        if (statusCode === 404 || statusCode === 410 || statusCode === 403) {
          await prisma.pushSubscription.delete({ where: { id: sub.id } }).catch(() => {});
          console.warn(`[push] Abonnement invalide supprimé pour ${userId} (il devra réactiver les notifications).`);
        }
      }
    })
  );
}
