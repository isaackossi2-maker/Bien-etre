import { Router } from "express";
import { z } from "zod";
import { prisma } from "../prisma";
import { authenticate } from "../middleware/auth";
import { validateBody } from "../middleware/validate";
import { VAPID_PUBLIC_KEY } from "../utils/push";

const router = Router();

const subscribeSchema = z.object({
  endpoint: z.string().url(),
  keys: z.object({
    p256dh: z.string().min(1),
    auth: z.string().min(1),
  }),
});

const unsubscribeSchema = z.object({
  endpoint: z.string().url(),
});

// Public : nécessaire côté client avant même d'être authentifié pour construire la demande
// d'abonnement (applicationServerKey). La clé publique n'a rien de sensible.
router.get("/vapid-public-key", (_req, res) => {
  res.json({ key: VAPID_PUBLIC_KEY ?? null });
});

router.post("/subscribe", authenticate, validateBody(subscribeSchema), async (req, res) => {
  const { endpoint, keys } = req.body as z.infer<typeof subscribeSchema>;
  await prisma.pushSubscription.upsert({
    where: { endpoint },
    update: { userId: req.user!.id, p256dh: keys.p256dh, auth: keys.auth },
    create: { userId: req.user!.id, endpoint, p256dh: keys.p256dh, auth: keys.auth },
  });
  res.status(204).end();
});

router.post("/unsubscribe", authenticate, validateBody(unsubscribeSchema), async (req, res) => {
  const { endpoint } = req.body as z.infer<typeof unsubscribeSchema>;
  await prisma.pushSubscription.deleteMany({ where: { endpoint, userId: req.user!.id } });
  res.status(204).end();
});

export default router;
