import { spawnSync } from 'node:child_process';
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import dotenv from 'dotenv';

const backendDirectory = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const envPath = path.join(backendDirectory, '.env');
const databaseVariables = ['DB_HOST', 'DB_PORT', 'DB_USER', 'DB_PASSWORD', 'DB_NAME'];

const main = async () => {
  const [idArgument, ...extraArguments] = process.argv.slice(2);
  if (extraArguments.length > 0 || (idArgument && !/^[1-9]\d*$/.test(idArgument))) {
    throw new Error('الاستخدام: npm run dev:end-rental -- [id]');
  }
  const requestedRentalId = idArgument ? Number(idArgument) : null;

  let envContents;
  try {
    envContents = await fs.readFile(envPath, 'utf8');
  } catch {
    throw new Error('تعذر قراءة Backend/.env؛ لم يتم إجراء أي تعديل.');
  }

  const envFile = dotenv.parse(envContents);
  if (process.env.NODE_ENV?.trim().toLowerCase() === 'production'
    || envFile.NODE_ENV?.trim().toLowerCase() === 'production') {
    throw new Error('هذه الأداة ممنوعة في بيئة production.');
  }
  if (envFile.DEV_TOOLS?.trim() !== '1') {
    throw new Error('فعّل DEV_TOOLS=1 داخل Backend/.env لاستخدام هذه الأداة.');
  }
  if (!envFile.DB_NAME?.trim()) {
    throw new Error('يجب تحديد DB_NAME في Backend/.env؛ لم يتم إجراء أي تعديل.');
  }

  for (const variable of databaseVariables) {
    delete process.env[variable];
    if (envFile[variable] !== undefined) process.env[variable] = envFile[variable];
  }

  const { default: db } = await import('../src/config/db.js');
  try {
    const rentalQuery = `SELECT r.id, r.source, r.status AS rental_status, r.start_date, r.end_date,
                                r.created_at, p.id AS property_id, p.title AS property_title,
                                GROUP_CONCAT(DISTINCT student.name ORDER BY student.name SEPARATOR '، ')
                                  AS student_names
                         FROM rentals r
                         JOIN properties p ON p.id = r.property_id
                         LEFT JOIN rental_tenants tenant ON tenant.rental_id = r.id
                         LEFT JOIN users student ON student.id = tenant.student_id
                         WHERE r.source = 'platform' AND r.status = 'active'
                           ${requestedRentalId ? 'AND r.id = ?' : ''}
                         GROUP BY r.id, r.source, r.status, r.start_date, r.end_date, r.created_at,
                                  p.id, p.title
                         ORDER BY r.created_at DESC, r.id DESC`;
    const [activeRentals] = await db.query(
      rentalQuery,
      requestedRentalId ? [requestedRentalId] : []
    );
    if (activeRentals.length === 0) {
      throw new Error(requestedRentalId
        ? `الإيجار ${requestedRentalId} غير موجود أو ليس نشطًا من المنصة.`
        : 'لا توجد إيجارات نشطة من المنصة.');
    }

    const selectedRental = activeRentals[0];
    const describeRental = (rental) => ({
      id: rental.id,
      property: { id: rental.property_id, title: rental.property_title },
      student: rental.student_names || 'غير محدد',
      start_date: rental.start_date,
      end_date: rental.end_date,
      created_at: rental.created_at,
    });
    if (!requestedRentalId && activeRentals.length > 1) {
      console.log('الإيجارات النشطة من المنصة (الأحدث أولاً):');
      console.log(JSON.stringify(activeRentals.map(describeRental), null, 2));
    }
    console.log('الإيجار المختار قبل التنفيذ:');
    console.log(JSON.stringify(describeRental(selectedRental), null, 2));
    const rentalId = selectedRental.id;

    const backup = spawnSync(process.execPath, ['scripts/backup-db.js'], {
      cwd: backendDirectory,
      env: process.env,
      stdio: 'inherit',
    });
    if (backup.error) throw backup.error;
    if (backup.status !== 0) throw new Error('فشل النسخ الاحتياطي؛ لم يتم إجراء أي تعديل.');

    const connection = await db.getConnection();
    try {
      await connection.beginTransaction();
      const [[currentRental]] = await connection.query(
        'SELECT source, status FROM rentals WHERE id = ? FOR UPDATE',
        [rentalId]
      );
      if (!currentRental || currentRental.source !== 'platform' || currentRental.status !== 'active') {
        throw new Error('تغيرت حالة الإيجار قبل التعديل؛ لم يتم تحديثه.');
      }
      await connection.query(
        `UPDATE rentals
         SET start_date = DATE_SUB(CURDATE(), INTERVAL 30 DAY),
             end_date = DATE_SUB(CURDATE(), INTERVAL 1 DAY)
         WHERE id = ? AND source = 'platform' AND status = 'active'`,
        [rentalId]
      );
      await connection.commit();
    } catch (error) {
      await connection.rollback();
      throw error;
    } finally {
      connection.release();
    }

    const { runRentalMaintenance } = await import('../src/services/rentalWorker.js');
    await runRentalMaintenance();

    const [[result]] = await db.query(
      `SELECT r.id, r.source, r.status AS rental_status, r.start_date, r.end_date,
              p.id AS property_id, p.approval_status, p.availability_status
       FROM rentals r
       JOIN properties p ON p.id = r.property_id
       WHERE r.id = ?`,
      [rentalId]
    );
    if (!result) throw new Error(`تعذر قراءة حالة الإيجار ${rentalId} بعد الصيانة.`);
    console.log(JSON.stringify({
      rental: {
        id: result.id,
        source: result.source,
        status: result.rental_status,
        start_date: result.start_date,
        end_date: result.end_date,
      },
      property: {
        id: result.property_id,
        approval_status: result.approval_status,
        availability_status: result.availability_status,
      },
    }, null, 2));
    if (result.rental_status !== 'ended') {
      throw new Error('انتهت دورة الصيانة لكن حالة الإيجار ليست ended.');
    }
  } finally {
    await db.end();
  }
};

main().catch((error) => {
  console.error(error instanceof Error ? error.message : 'تعذر إنهاء الإيجار.');
  process.exitCode = 1;
});
