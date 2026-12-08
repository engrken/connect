import postgres from 'postgres';

const globalForPostgres = globalThis as typeof globalThis & {
  gatherPlaySql?: ReturnType<typeof postgres>;
};

export function getDb() {
  const connectionString = process.env.DATABASE_URL ?? process.env.NEON_DATABASE_URL;
  if (!connectionString) {
    throw new Error('DATABASE_URL_NOT_CONFIGURED');
  }

  if (!globalForPostgres.gatherPlaySql) {
    globalForPostgres.gatherPlaySql = postgres(connectionString, {
      max: 4,
      idle_timeout: 20,
      connect_timeout: 10,
      prepare: false
    });
  }

  return globalForPostgres.gatherPlaySql;
}
