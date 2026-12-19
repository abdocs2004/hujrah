import fs from 'node:fs/promises';
import path from 'node:path';
import mysql from 'mysql2/promise';
import dotenv from 'dotenv';

dotenv.config({ path: path.resolve(process.cwd(), '.env') });

const baseline = process.argv.includes('--baseline');
const backupConfirmed = process.argv.includes('--backup-confirmed');
const rootConfig = {
  host: process.env.DB_HOST || '127.0.0.1',
  port: Number(process.env.DB_PORT || 3306),
  user: process.env.DB_USER || 'root',
  password: process.env.DB_PASSWORD ?? '',
};
const database = process.env.DB_NAME || 'hugrah';
const quoteIdentifier = (value) => `\`${value.replace(/`/g, '``')}\``;

let connection;
try {
  connection = await mysql.createConnection({ ...rootConfig, database, multipleStatements: true });
  const [[migrationTable]] = await connection.query(
    `SELECT COUNT(*) AS count FROM information_schema.TABLES
     WHERE TABLE_SCHEMA = ? AND TABLE_NAME = 'schema_migrations'`,
    [database]
  );

  if (baseline) {
    if (!backupConfirmed) {
      throw new Error('تسجيل baseline يحتاج --backup-confirmed بعد أخذ backup يدويًا.');
    }
    await connection.query(`CREATE TABLE IF NOT EXISTS ${quoteIdentifier('schema_migrations')} (
      name VARCHAR(255) NOT NULL PRIMARY KEY,
      applied_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
    ) ENGINE=InnoDB`);
    for (let index = 1; index <= 15; index += 1) {
      await connection.query(
        'INSERT INTO schema_migrations (name) VALUES (?) ON DUPLICATE KEY UPDATE name = VALUES(name)',
        [String(index).padStart(3, '0')]
      );
    }
    console.log('تم تسجيل migrations القديمة كمنفذة بدون تشغيلها.');
  } else {
    if (migrationTable.count === 0) {
      throw new Error('جدول schema_migrations غير موجود. استخدم db:init أو baseline بعد أخذ backup.');
    }
    const [appliedRows] = await connection.query('SELECT name FROM schema_migrations');
    const applied = new Set(appliedRows.map((row) => row.name));
    const files = (await fs.readdir(path.resolve(process.cwd(), 'migrations')))
      .filter((file) => /^\d+_.+\.sql$/.test(file))
      .sort();
    const pending = files.filter((file) => !applied.has(file.slice(0, 3)));
    if (pending.length === 0) {
      console.log('لا يوجد migrations معلّقة.');
    } else {
      for (const file of pending) {
        let sql = await fs.readFile(path.resolve(process.cwd(), 'migrations', file), 'utf8');
        sql = sql.replace(/USE\s+`?studystay`?\s*;/gi, `USE ${quoteIdentifier(database)};`);
        await connection.query(sql);
        await connection.query('INSERT INTO schema_migrations (name) VALUES (?)', [file.slice(0, 3)]);
        console.log(`تم تطبيق ${file}.`);
      }
    }
  }
} catch (error) {
  console.error(`فشل تشغيل migrations: ${error.message}`);
  process.exitCode = 1;
} finally {
  await connection?.end();
}
