import { ensureDatabaseReady, dbQuery } from "../lib/db/client";

async function main() {
  await ensureDatabaseReady();
  const { rows } = await dbQuery<{ count: string }>(
    `SELECT COUNT(*)::text AS count FROM trains`
  );
  console.log(`RailSync database ready. Trains seeded: ${rows[0]?.count ?? 0}`);
  process.exit(0);
}

main().catch((err) => {
  console.error("Seed failed:", err);
  process.exit(1);
});
