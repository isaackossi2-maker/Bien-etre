import rateLimit from "express-rate-limit";

// Connexion/inscription : limite large pour un usage normal, mais qui ralentit nettement une
// attaque par force brute sur un mot de passe (par IP, sur une fenêtre glissante de 15 min).
export const authRateLimit = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 20,
  standardHeaders: true,
  legacyHeaders: false,
  message: { message: "Trop de tentatives, réessayez dans quelques minutes." },
});

// Vérification du mot de passe de sortie d'un examen : même logique, pour empêcher de deviner
// ce mot de passe par essais répétés depuis l'écran de passage d'examen.
export const exitPasswordRateLimit = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 20,
  standardHeaders: true,
  legacyHeaders: false,
  message: { message: "Trop de tentatives, réessayez dans quelques minutes." },
});
