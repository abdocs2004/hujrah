import fs from 'node:fs/promises';
import path from 'node:path';
import mysql from 'mysql2/promise';
import dotenv from 'dotenv';

dotenv.config({ path: path.resolve(process.cwd(), '.env') });

const force = process.argv.includes('--force');
const rootConfig = {
  host: process.env.DB_HOST || '127.0.0.1',
  port: Number(process.env.DB_PORT || 3306),
  user: process.env.DB_USER || 'root',
  password: process.env.DB_PASSWORD ?? '',
};
const database = process.env.DB_NAME || 'hugrah';
const migrations = Array.from({ length: 21 }, (_, index) => `${String(index + 1).padStart(3, '0')}`);
const universities = [
  ['مودرن أكاديمي المعادي', 'modern-academy-maadi', 'المعادي'],
  ['جامعة القاهرة', 'cairo-university', 'الجيزة'],
  ['جامعة حلوان', 'helwan-university', 'حلوان'],
  ['جامعة عين شمس', 'ain-shams-university', 'القاهرة'],
  ['جامعة الأزهر', 'al-azhar-university', 'القاهرة'],
];

const quoteIdentifier = (value) => `\`${value.replace(/`/g, '``')}\``;

let connection;
try {
  console.log(`تهيئة قاعدة البيانات ${database}...`);
  connection = await mysql.createConnection({ ...rootConfig, multipleStatements: true });
  await connection.query(
    `CREATE DATABASE IF NOT EXISTS ${quoteIdentifier(database)} CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci`
  );
  await connection.query(`USE ${quoteIdentifier(database)}`);

  const [tables] = await connection.query(
    `SELECT TABLE_NAME FROM information_schema.TABLES WHERE TABLE_SCHEMA = ? AND TABLE_TYPE = 'BASE TABLE'`,
    [database]
  );
  if (tables.length > 0 && !force) {
    throw new Error('قاعدة البيانات تحتوي على جداول بالفعل. استخدم --force بشكل صريح إذا كنت متأكدًا من المتابعة.');
  }
  if (tables.length > 0) {
    const [[userCount]] = await connection.query(
      `SELECT COUNT(*) AS count FROM ${quoteIdentifier(database)}.users`
    ).catch((error) => {
      if (error.code === 'ER_NO_SUCH_TABLE') return [[{ count: 0 }]];
      throw error;
    });
    if (Number(userCount.count) > 0 && process.env.HUGRAH_CONFIRM_DROP !== database) {
      throw new Error(`رفض --force: قاعدة البيانات تحتوي ${userCount.count} مستخدماً. لإقرار الحذف صراحةً، اضبط HUGRAH_CONFIRM_DROP=${database}.`);
    }
    console.log('تم استخدام --force؛ سيتم حذف الجداول الحالية وإعادة بناء القاعدة.');
    await connection.query('SET FOREIGN_KEY_CHECKS=0');
    for (const table of tables) {
      await connection.query(`DROP TABLE ${quoteIdentifier(table.TABLE_NAME)}`);
    }
    await connection.query('SET FOREIGN_KEY_CHECKS=1');
  }

  console.log('تطبيق schema.sql...');
  let schema = await fs.readFile(path.resolve(process.cwd(), 'schema.sql'), 'utf8');
  schema = schema.replace(/USE\s+`?studystay`?\s*;/gi, `USE ${quoteIdentifier(database)};`);
  await connection.query(schema);

  console.log('إضافة الجامعات الخمس...');
  for (const [name, slug, city] of universities) {
    await connection.query(
      `INSERT INTO universities (name, slug, city) VALUES (?, ?, ?)
       ON DUPLICATE KEY UPDATE name = VALUES(name), city = VALUES(city)`,
      [name, slug, city]
    );
  }

  console.log('تسجيل migrations من 001 إلى 021 كمنفذة ضمن schema.sql...');
  for (const name of migrations) {
    await connection.query(
      'INSERT INTO schema_migrations (name) VALUES (?) ON DUPLICATE KEY UPDATE name = VALUES(name)',
      [name]
    );
  }
  const files = (await fs.readdir(path.resolve(process.cwd(), 'migrations')))
    .filter((file) => /^\d+_.+\.sql$/.test(file) && Number(file.slice(0, 3)) > 21)
    .sort();
  for (const file of files) {
    let sql = await fs.readFile(path.resolve(process.cwd(), 'migrations', file), 'utf8');
    sql = sql.replace(/USE\s+`?studystay`?\s*;/gi, `USE ${quoteIdentifier(database)};`);
    await connection.query(sql);
    await connection.query('INSERT INTO schema_migrations (name) VALUES (?)', [file.slice(0, 3)]);
    console.log(`تم تطبيق ${file}.`);
  }
  console.log('اكتملت تهيئة قاعدة البيانات بنجاح.');
} catch (error) {
  console.error(`فشلت تهيئة قاعدة البيانات: ${error.message}`);
  process.exitCode = 1;
} finally {
  await connection?.end();
}
