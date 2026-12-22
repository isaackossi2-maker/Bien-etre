import webpush from "web-push";
import { prisma } from "../prisma";

export const VAPID_PUBLIC_KEY = process.env.VAPID_PUBLIC_KEY || "";
const VAPID_PRIVATE_KEY = process.env.VAPID_PRIVATE_KEY || "";

// Les clés sont optionnelles : sans elles, la fonctionnalité se désactive silencieusement
// (voir .env.example) plutôt que de faire planter le serveur au démarrage.
const enabled = !!(VAPID_PUBLIC_KEY && VAPID_PRIVATE_KEY);
if (enabled) {
  webpush.setVapidDetails("mailto:push@appperso.local", VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY);
}

interface PushPayload {
  title: string;
  body: string;
  tag?: string;
  url?: string;
}

// Notifie tous les appareils abonnés d'un utilisateur (il peut en avoir plusieurs :
// téléphone, ordinateur...). Les abonnements expirés/révoqués (410/404) sont nettoyés
// au passage plutôt que de réessayer indéfiniment dessus.
// Aperçu court du contenu d'un message (texte, vocal ou fichier) pour l'affichage dans une
// notification push : partagé entre la messagerie 1:1 et de groupe (même logique, même types).
export function messagePreview(input: { type: "TEXT" | "AUDIO" | "FILE"; content?: string | null; fileName?: string | null }): string {
  if (input.type === "AUDIO") return "Message vocal";
  if (input.type === "FILE") return `Fichier : ${input.fileName ?? ""}`.trim();
  const text = (input.content ?? "").trim();
  return text.length > 80 ? `${text.slice(0, 80)}…` : text;
}

export async function sendPushToUser(userId: string, payload: PushPayload): Promise<void> {
  if (!enabled) return;
  const subs = await prisma.pushSubscription.findMany({ where: { userId } });
  if (subs.length === 0) return;
  const body = JSON.stringify(payload);
  await Promise.all(
    subs.map(async (sub) => {
      try {
        await webpush.sendNotification({ endpoint: sub.endpoint, keys: { p256dh: sub.p256dh, auth: sub.auth } }, body);
      } catch (err) {
        const statusCode = (err as { statusCode?: number }).statusCode;
        if (statusCode === 404 || statusCode === 410) {
          await prisma.pushSubscription.delete({ where: { id: sub.id } }).catch(() => {});
        }
      }
    })
  );
}
