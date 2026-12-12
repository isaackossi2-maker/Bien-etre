#!/bin/sh
set -e

# Si JWT_SECRET est déjà fourni par l'environnement (production, voir
# docker-compose.prod.yml), on le garde tel quel : les sessions survivent aux
# redémarrages. Sinon (dev local), on en génère un nouveau à chaque démarrage :
# tous les tokens JWT émis précédemment deviennent invalides et les
# utilisateurs doivent se reconnecter après chaque rebuild/redémarrage.
export JWT_SECRET="${JWT_SECRET:-$(openssl rand -hex 32)}"

echo "Applying database schema..."
npx prisma db push --skip-generate --accept-data-loss

echo "Seeding database..."
npx tsx prisma/seed.ts

echo "Starting server..."
exec node dist/server.js
