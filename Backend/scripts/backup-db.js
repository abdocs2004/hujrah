import fs from 'node:fs/promises';
import path from 'node:path';
import mysql from 'mysql2/promise';
import dotenv from 'dotenv';

dotenv.config({ path: path.resolve(process.cwd(), '.env') });

const connection = await mysql.createConnection({
  host: process.env.DB_HOST || '127.0.0.1',
  port: Number(process.env.DB_PORT || 3306),
  user: process.env.DB_USER || 'root',
  password: process.env.DB_PASSWORD ?? '',
  database: process.env.DB_NAME || 'hugrah',
});

const backupDirectory = path.resolve(process.cwd(), 'backups');
const backupPath = path.join(backupDirectory, `hugrah-${new Date().toISOString().replace(/[:.]/g, '-')}.sql`);
const quote = (value) => {
  if (value instanceof Date) {
    return connection.escape(value);
  }
  if (Array.isArray(value) || (value && typeof value === 'object')) {
    return connection.escape(JSON.stringify(value));
  }
  return connection.escape(value);
};
const tables = (await connection.query('SHOW FULL TABLES WHERE Table_type = ?', ['BASE TABLE']))[0];
const tableKey = Object.keys(tables[0] || {}).find((key) => key.toLowerCase().includes('tables_in_'));

if (!tableKey) {
  await connection.end();
  throw new Error('Could not determine the table-name column from SHOW FULL TABLES');
}

const chunks = [
  '-- Hugrah database backup generated with mysql2',
  `-- Database: ${process.env.DB_NAME || 'hugrah'}`,
  'SET FOREIGN_KEY_CHECKS=0;',
];
const counts = [];

for (const tableRow of tables) {
  const table = tableRow[tableKey];
  const escapedTable = `\`${table.replace(/`/g, '``')}\``;
  const [[createRow]] = await connection.query(`SHOW CREATE TABLE ${escapedTable}`);
  const createSql = createRow['Create Table'];
  const [rows] = await connection.query(`SELECT * FROM ${escapedTable}`);

  chunks.push(`\nDROP TABLE IF EXISTS ${escapedTable};\n${createSql};\n`);
  if (rows.length > 0) {
    const columns = Object.keys(rows[0]).map((column) => `\`${column.replace(/`/g, '``')}\``).join(', ');
    const values = rows.map((row) => `(${Object.values(row).map((value) => value === null ? 'NULL' : quote(value)).join(', ')})`).join(',\n');
    chunks.push(`INSERT INTO ${escapedTable} (${columns}) VALUES\n${values};\n`);
  }
  counts.push({ table, rows: rows.length });
}

chunks.push('\nSET FOREIGN_KEY_CHECKS=1;\n');
await fs.mkdir(backupDirectory, { recursive: true });
await fs.writeFile(backupPath, chunks.join('\n'), 'utf8');
await connection.end();

console.log(JSON.stringify({ backupPath, tables: counts }, null, 2));
