import { Router } from "express";
import bcrypt from "bcryptjs";
import { generateSecret, generateURI, verify as verifyOtp } from "otplib";
import qrcode from "qrcode";
import { z } from "zod";
import { Role } from "@prisma/client";
import { prisma } from "../prisma";
import { authenticate, signMfaPendingToken, signToken, verifyMfaPendingToken } from "../middleware/auth";
import { validateBody } from "../middleware/validate";
import { logAction } from "../utils/log";
import { authRateLimit } from "../middleware/rateLimit";

const router = Router();

function publicUser(user: {
  id: string;
  email: string;
  name: string;
  role: Role;
  avatar: string | null;
  mfaEnabled: boolean;
}) {
  return { id: user.id, email: user.email, name: user.name, role: user.role, avatar: user.avatar, mfaEnabled: user.mfaEnabled };
}

const registerSchema = z.object({
  email: z.string().email(),
  password: z.string().min(6),
  name: z.string().min(1),
});

const loginSchema = z.object({
  email: z.string().email(),
  password: z.string().min(1),
});

router.post("/register", authRateLimit, validateBody(registerSchema), async (req, res) => {
  const { email, password, name } = req.body as z.infer<typeof registerSchema>;

  const existing = await prisma.user.findUnique({ where: { email } });
  if (existing) {
    return res.status(409).json({ message: "Un compte existe déjà avec cet email" });
  }

  const hashed = await bcrypt.hash(password, 10);
  const user = await prisma.user.create({
    data: { email, password: hashed, name, role: "USER" },
  });

  const token = signToken({ id: user.id, email: user.email, role: user.role, name: user.name });
  await logAction(user.id, "REGISTER", `Inscription de ${user.email}`);
  res.status(201).json({ token, user: publicUser(user) });
});

router.post("/login", authRateLimit, async (req, res) => {
  const parsed = loginSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ message: "Données invalides" });
  }
  const { email, password } = parsed.data;

  const user = await prisma.user.findUnique({ where: { email } });
  if (!user) {
    return res.status(401).json({ message: "Identifiants incorrects" });
  }
  const valid = await bcrypt.compare(password, user.password);
  if (!valid) {
    return res.status(401).json({ message: "Identifiants incorrects" });
  }

  if (user.mfaEnabled) {
    return res.json({ mfaRequired: true, mfaToken: signMfaPendingToken(user.id) });
  }

  const token = signToken({ id: user.id, email: user.email, role: user.role, name: user.name });
  await logAction(user.id, "LOGIN", `Connexion de ${user.email}`);
  res.json({ token, user: publicUser(user) });
});

const mfaLoginSchema = z.object({
  mfaToken: z.string().min(1),
  code: z.string().min(6).max(6),
});

router.post("/login/mfa", authRateLimit, validateBody(mfaLoginSchema), async (req, res) => {
  const { mfaToken, code } = req.body as z.infer<typeof mfaLoginSchema>;
  let payload;
  try {
    payload = verifyMfaPendingToken(mfaToken);
  } catch {
    return res.status(401).json({ message: "Session de connexion expirée, recommencez" });
  }

  const user = await prisma.user.findUnique({ where: { id: payload.userId } });
  if (!user || !user.mfaEnabled || !user.mfaSecret) {
    return res.status(401).json({ message: "Identifiants incorrects" });
  }
  // epochTolerance : une marge d'une période (30s) de chaque côté, pour absorber un léger décalage
  // d'horloge entre le téléphone et le serveur ainsi que le temps de saisie du code.
  const result = await verifyOtp({ token: code, secret: user.mfaSecret, epochTolerance: 30 });
  if (!result.valid) {
    return res.status(401).json({ message: "Code invalide" });
  }

  const token = signToken({ id: user.id, email: user.email, role: user.role, name: user.name });
  await logAction(user.id, "LOGIN", `Connexion de ${user.email}`);
  res.json({ token, user: publicUser(user) });
});

router.get("/me", authenticate, async (req, res) => {
  const user = await prisma.user.findUnique({ where: { id: req.user!.id } });
  if (!user) return res.status(404).json({ message: "Utilisateur introuvable" });
  res.json({ user: publicUser(user) });
});

// L'appli n'envoie pas d'email (beaucoup de comptes ont des adresses fictives) : la demande est
// simplement signalée aux admins, qui la traitent depuis la page Utilisateurs. La réponse est
// volontairement identique que le compte existe ou non, pour ne pas révéler les emails inscrits.
const passwordResetRequestSchema = z.object({ email: z.string().email() });

router.post(
  "/password-reset-requests",
  authRateLimit,
  validateBody(passwordResetRequestSchema),
  async (req, res) => {
    const { email } = req.body as z.infer<typeof passwordResetRequestSchema>;
    const user = await prisma.user.findUnique({ where: { email } });
    if (user) {
      await prisma.passwordResetRequest.create({ data: { userId: user.id } });
    }
    res.json({ message: "Si un compte existe avec cet email, une demande a été envoyée aux administrateurs." });
  }
);

router.post("/mfa/setup", authenticate, async (req, res) => {
  const user = await prisma.user.findUnique({ where: { id: req.user!.id } });
  if (!user) return res.status(404).json({ message: "Utilisateur introuvable" });

  const secret = generateSecret();
  await prisma.user.update({ where: { id: user.id }, data: { mfaSecret: secret } });
  const otpauth = generateURI({ issuer: "Bien-être", label: user.email, secret });
  const qrDataUrl = await qrcode.toDataURL(otpauth);
  res.json({ qrDataUrl, secret });
});

const mfaCodeSchema = z.object({ code: z.string().min(6).max(6) });

router.post("/mfa/enable", authenticate, validateBody(mfaCodeSchema), async (req, res) => {
  const user = await prisma.user.findUnique({ where: { id: req.user!.id } });
  if (!user?.mfaSecret) {
    return res.status(400).json({ message: "Configurez d'abord la double authentification" });
  }
  const { code } = req.body as z.infer<typeof mfaCodeSchema>;
  const result = await verifyOtp({ token: code, secret: user.mfaSecret, epochTolerance: 30 });
  if (!result.valid) {
    return res.status(400).json({ message: "Code invalide" });
  }
  await prisma.user.update({ where: { id: user.id }, data: { mfaEnabled: true } });
  await logAction(user.id, "MFA_ENABLE", "Activation de la double authentification");
  res.json({ mfaEnabled: true });
});

const mfaDisableSchema = z.object({ currentPassword: z.string().min(1) });

router.post("/mfa/disable", authenticate, validateBody(mfaDisableSchema), async (req, res) => {
  const user = await prisma.user.findUnique({ where: { id: req.user!.id } });
  if (!user) return res.status(404).json({ message: "Utilisateur introuvable" });
  const { currentPassword } = req.body as z.infer<typeof mfaDisableSchema>;
  const valid = await bcrypt.compare(currentPassword, user.password);
  if (!valid) return res.status(401).json({ message: "Mot de passe actuel incorrect" });

  await prisma.user.update({ where: { id: user.id }, data: { mfaEnabled: false, mfaSecret: null } });
  await logAction(user.id, "MFA_DISABLE", "Désactivation de la double authentification");
  res.json({ mfaEnabled: false });
});

const updateMeSchema = z.object({
  name: z.string().min(1).optional(),
  email: z.string().email().optional(),
  password: z.string().min(6).optional(),
  currentPassword: z.string().optional(),
  avatar: z.string().nullable().optional(),
});

router.put("/me", authenticate, async (req, res) => {
  const parsed = updateMeSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ message: "Données invalides", errors: parsed.error.flatten() });
  }
  const { name, email, password, currentPassword, avatar } = parsed.data;

  const user = await prisma.user.findUnique({ where: { id: req.user!.id } });
  if (!user) return res.status(404).json({ message: "Utilisateur introuvable" });

  // Le mot de passe actuel est exigé pour modifier l'email ou le mot de passe (pas pour le nom seul).
  const changingSensitiveField = (!!email && email !== user.email) || !!password;
  if (changingSensitiveField) {
    if (!currentPassword) {
      return res.status(400).json({ message: "Mot de passe actuel requis pour modifier l'email ou le mot de passe" });
    }
    const valid = await bcrypt.compare(currentPassword, user.password);
    if (!valid) {
      return res.status(401).json({ message: "Mot de passe actuel incorrect" });
    }
  }

  if (email && email !== user.email) {
    const existing = await prisma.user.findUnique({ where: { email } });
    if (existing) {
      return res.status(409).json({ message: "Un compte existe déjà avec cet email" });
    }
  }

  const data: { name?: string; email?: string; password?: string; avatar?: string | null } = {};
  if (name) data.name = name;
  if (email) data.email = email;
  if (password) data.password = await bcrypt.hash(password, 10);
  if (avatar !== undefined) data.avatar = avatar;

  const updated = await prisma.user.update({ where: { id: user.id }, data });
  const token = signToken({ id: updated.id, email: updated.email, role: updated.role, name: updated.name });
  await logAction(updated.id, "PROFILE_UPDATE", "Mise à jour du profil");
  res.json({ token, user: publicUser(updated) });
});

export default router;
