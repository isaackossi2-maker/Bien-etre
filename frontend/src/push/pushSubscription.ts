import { api } from "../api/client";

export function isPushSupported(): boolean {
  return "serviceWorker" in navigator && "PushManager" in window && "Notification" in window;
}

// Les clés VAPID sont en base64url (RFC 4648) ; PushManager.subscribe attend un Uint8Array brut.
function urlBase64ToUint8Array(base64Url: string): Uint8Array {
  const padding = "=".repeat((4 - (base64Url.length % 4)) % 4);
  const base64 = (base64Url + padding).replace(/-/g, "+").replace(/_/g, "/");
  const raw = atob(base64);
  return Uint8Array.from([...raw].map((c) => c.charCodeAt(0)));
}

export async function getExistingSubscription(): Promise<PushSubscription | null> {
  if (!isPushSupported()) return null;
  const registration = await navigator.serviceWorker.ready;
  return registration.pushManager.getSubscription();
}

export async function subscribeToPush(): Promise<void> {
  if (!isPushSupported()) throw new Error("unsupported");

  const permission = await Notification.requestPermission();
  if (permission !== "granted") throw new Error("denied");

  const { data } = await api.get<{ key: string | null }>("/push/vapid-public-key");
  if (!data.key) throw new Error("not-configured");

  const registration = await navigator.serviceWorker.ready;
  // On force systématiquement une désinscription avant de se réabonner : un abonnement existant
  // (même invalide, p. ex. lié à une ancienne clé VAPID) serait sinon simplement renvoyé tel quel,
  // sans jamais être recréé avec la clé actuelle.
  const existing = await registration.pushManager.getSubscription();
  if (existing) {
    await existing.unsubscribe().catch(() => {});
  }
  const subscription = await registration.pushManager.subscribe({
    userVisibleOnly: true,
    applicationServerKey: urlBase64ToUint8Array(data.key) as BufferSource,
  });

  await api.post("/push/subscribe", subscription.toJSON());
}

export async function unsubscribeFromPush(): Promise<void> {
  const subscription = await getExistingSubscription();
  if (!subscription) return;
  await api.post("/push/unsubscribe", { endpoint: subscription.endpoint });
  await subscription.unsubscribe();
}
