// Compile les jeux de données (prisma/seed*.ts) en CJS autonomes via esbuild, pour qu'ils s'exécutent avec `node`
// dans l'image de production, qui ne contient ni tsx ni les dépendances de développement.
//   docker compose exec app node .seed-runtime/seed-demo-realistic.cjs           (charger le jeu sectoriel)
//   docker compose exec app node .seed-runtime/seed-demo-realistic.cjs --purge   (le retirer)
//   docker compose exec app node .seed-runtime/seed.cjs                          (jeu de démonstration historique)
// Le client Prisma et le pilote PostgreSQL restent externes : résolus au runtime depuis node_modules (instance
// unique, client généré par `prisma generate`) ; le reste (bcryptjs, src/lib/*) est embarqué.
import { build } from 'esbuild'
import { fileURLToPath } from 'node:url'
import path from 'node:path'

const root = path.dirname(fileURLToPath(import.meta.url)) + '/..'

export const SEEDS = [
  { entry: 'prisma/seed.ts', out: '.seed-runtime/seed.cjs' },
  { entry: 'prisma/seed-demo-realistic.ts', out: '.seed-runtime/seed-demo-realistic.cjs' },
]

for (const { entry, out } of SEEDS) {
  await build({
    entryPoints: [path.join(root, entry)],
    outfile: path.join(root, out),
    bundle: true,
    platform: 'node',
    format: 'cjs',
    target: 'node20',
    external: ['@prisma/client', '@prisma/adapter-pg', 'pg'],
    alias: { '@': path.join(root, 'src') },
    logLevel: 'warning',
  })
  console.log(`[compile-seeds] ${out} généré`)
}
