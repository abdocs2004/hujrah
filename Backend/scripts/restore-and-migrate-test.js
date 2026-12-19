import fs from 'node:fs/promises';
import path from 'node:path';
import mysql from 'mysql2/promise';
import dotenv from 'dotenv';

dotenv.config({ path: path.resolve(process.cwd(), '.env') });

const databaseName = 'hugrah_migration_test';
const rootConfig = {
  host: process.env.DB_HOST || '127.0.0.1',
  port: Number(process.env.DB_PORT || 3306),
  user: process.env.DB_USER || 'root',
  password: process.env.DB_PASSWORD ?? '',
};
const connection = await mysql.createConnection({ ...rootConfig, multipleStatements: true });
const backupPath = (await fs.readdir(path.resolve(process.cwd(), 'backups')))
  .filter((file) => file.endsWith('.sql'))
  .sort()
  .at(-1);

if (!backupPath) {
  throw new Error('No SQL backup exists in Backend/backups');
}

await connection.query(`DROP DATABASE IF EXISTS \`${databaseName}\`; CREATE DATABASE \`${databaseName}\` CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;`);
const backupSql = await fs.readFile(path.resolve(process.cwd(), 'backups', backupPath), 'utf8');
await connection.query(`USE \`${databaseName}\`; ${backupSql}`);

for (const migration of ['004_drop_payment_requests.sql', '005_create_universities.sql', '006_add_university_related_tables.sql', '007_redesign_conversations.sql']) {
  const sql = await fs.readFile(path.resolve(process.cwd(), 'migrations', migration), 'utf8');
  await connection.query(sql.replaceAll('USE `studystay`;', `USE \`${databaseName}\`;`));
  console.log(`APPLIED ${migration}`);
}

await connection.end();
console.log(`TEST_DATABASE=${databaseName}`);
