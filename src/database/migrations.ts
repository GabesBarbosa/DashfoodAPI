import { getPool } from './mysqlClient';

/**
 * Ajustes de schema idempotentes, rodados quando a API sobe.
 * Cada passo confere o information_schema antes de alterar, então rodar de novo não faz nada.
 */
const COLUMNS: Array<{ table: string; column: string; ddl: string }> = [
  // Exclusão suave: produto/variação some do cardápio sem quebrar pedidos antigos.
  { table: 'Products', column: 'deletedAt', ddl: 'ALTER TABLE Products ADD COLUMN deletedAt DATETIME NULL' },
  { table: 'ProductVariations', column: 'deletedAt', ddl: 'ALTER TABLE ProductVariations ADD COLUMN deletedAt DATETIME NULL' },
];

/** Tabelas criadas depois do schema inicial (CREATE TABLE IF NOT EXISTS é idempotente). */
const TABLES: string[] = [
  // RF05: recuperação de senha por e-mail
  `CREATE TABLE IF NOT EXISTS PasswordResets (
     id         CHAR(36) NOT NULL PRIMARY KEY,
     userId     CHAR(36) NOT NULL,
     tokenHash  CHAR(64) NOT NULL,
     expiresAt  DATETIME NOT NULL,
     usedAt     DATETIME NULL,
     createdAt  DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
     CONSTRAINT FK_PasswordResets_Users FOREIGN KEY (userId) REFERENCES Users(id),
     INDEX IX_PasswordResets_TokenHash (tokenHash)
   )`,
];

export async function runMigrations(): Promise<void> {
  const pool = getPool();
  // Cada passo é independente: uma falha não impede os outros (antes, um erro
  // pulava o resto e o código quebrava depois com "Unknown column").
  for (const ddl of TABLES) {
    try {
      await pool.query(ddl);
    } catch (err: any) {
      console.error(`[DB] Falha ao criar tabela: ${err.message}`);
    }
  }
  for (const { table, column, ddl } of COLUMNS) {
    try {
      const [rows] = await pool.query<any[]>(
        `SELECT 1 FROM information_schema.COLUMNS
         WHERE TABLE_SCHEMA = DATABASE() AND LOWER(TABLE_NAME) = LOWER(?) AND COLUMN_NAME = ?`,
        [table, column]
      );
      if (rows.length === 0) {
        await pool.query(ddl);
        console.log(`[DB] Migração aplicada: ${table}.${column}`);
      }
    } catch (err: any) {
      console.error(`[DB] Falha na migração ${table}.${column}: ${err.message}`);
    }
  }
}
