import db from '../config/db.js';
import { notify } from './notifyService.js';
import { refreshPropertyAvailability } from './rentalService.js';
import { notifyReviewsRevealed, revealRentalReviewsIfReady } from './rentalReviewService.js';
import { notifyRentalReminder } from './rentalReminderService.js';

let timer;
let running = false;

const sendRentalReminders = async () => {
  const [endingSoon] = await db.query(
    `SELECT r.id AS rental_id, r.owner_id AS user_id, p.title AS property_title
     FROM rentals r
     JOIN properties p ON p.id = r.property_id
     WHERE r.source = 'platform' AND r.status = 'active'
       AND r.end_date >= CURDATE()
       AND r.end_date <= DATE_ADD(CURDATE(), INTERVAL 7 DAY)
       AND NOT EXISTS (
         SELECT 1 FROM rental_reminders reminder
         WHERE reminder.rental_id = r.id
           AND reminder.kind = 'rental_ending_soon'
           AND reminder.user_id = r.owner_id
       )
     UNION ALL
     SELECT r.id AS rental_id, rt.student_id AS user_id, p.title AS property_title
     FROM rentals r
     JOIN properties p ON p.id = r.property_id
     JOIN rental_tenants rt ON rt.rental_id = r.id AND rt.status = 'accepted'
     WHERE r.source = 'platform' AND r.status = 'active'
       AND r.end_date >= CURDATE()
       AND r.end_date <= DATE_ADD(CURDATE(), INTERVAL 7 DAY)
       AND NOT EXISTS (
         SELECT 1 FROM rental_reminders reminder
         WHERE reminder.rental_id = r.id
           AND reminder.kind = 'rental_ending_soon'
           AND reminder.user_id = rt.student_id
       )
     LIMIT 100`
  );
  await Promise.all(endingSoon.map(({ rental_id: rentalId, user_id: userId, property_title: propertyTitle }) =>
    notifyRentalReminder({
      rentalId,
      kind: 'rental_ending_soon',
      userId,
      type: 'rental_ending_soon',
      title: 'الإيجار يقترب من نهايته',
      body: `ينتهي إيجار العقار «${propertyTitle}» خلال سبعة أيام.`,
      link: '/rentals',
    })));

  const [pendingResponses] = await db.query(
    `SELECT r.id AS rental_id, rt.student_id AS user_id, p.title AS property_title
     FROM rentals r
     JOIN properties p ON p.id = r.property_id
     JOIN rental_tenants rt ON rt.rental_id = r.id AND rt.status = 'pending'
     WHERE r.source = 'platform' AND r.status = 'pending'
       AND r.created_at <= DATE_SUB(NOW(), INTERVAL 3 DAY)
       AND (r.expires_at IS NULL OR r.expires_at > NOW())
       AND NOT EXISTS (
         SELECT 1 FROM rental_reminders reminder
         WHERE reminder.rental_id = r.id
           AND reminder.kind = 'rental_pending_3d'
           AND reminder.user_id = rt.student_id
       )
     ORDER BY r.created_at ASC
     LIMIT 100`
  );
  await Promise.all(pendingResponses.map(({ rental_id: rentalId, user_id: userId, property_title: propertyTitle }) =>
    notifyRentalReminder({
      rentalId,
      kind: 'rental_pending_3d',
      userId,
      type: 'rental_pending_reminder',
      title: 'تذكير بطلب الإيجار',
      body: `ما زال طلب إيجار العقار «${propertyTitle}» ينتظر ردك.`,
      link: '/rentals',
    })));

  const [reviewReminders] = await db.query(
    `SELECT due.rental_id, due.user_id, due.reminder_kind
     FROM (
       SELECT r.id AS rental_id, party.user_id, r.end_date,
              CASE
                WHEN r.end_date <= DATE_SUB(CURDATE(), INTERVAL 25 DAY) THEN 'review_reminder_25d'
                ELSE 'review_reminder_7d'
              END AS reminder_kind
       FROM rentals r
       JOIN (
         SELECT id AS rental_id, owner_id AS user_id FROM rentals
         UNION ALL
         SELECT rental_id, student_id AS user_id
         FROM rental_tenants WHERE status = 'accepted'
       ) party ON party.rental_id = r.id
       WHERE r.source = 'platform' AND r.status = 'ended'
         AND r.review_window_ends_at > NOW()
         AND r.end_date <= DATE_SUB(CURDATE(), INTERVAL 7 DAY)
         AND NOT EXISTS (
           SELECT 1 FROM rental_reviews rr
           WHERE rr.rental_id = r.id AND rr.reviewer_id = party.user_id
         )
     ) due
     WHERE NOT EXISTS (
       SELECT 1 FROM rental_reminders reminder
       WHERE reminder.rental_id = due.rental_id
         AND reminder.kind = due.reminder_kind
         AND reminder.user_id = due.user_id
     )
     ORDER BY due.end_date ASC, due.rental_id ASC
     LIMIT 100`
  );
  await Promise.all(reviewReminders.map(({ rental_id: rentalId, user_id: userId, reminder_kind: kind }) =>
    notifyRentalReminder({
      rentalId,
      kind,
      userId,
      type: 'review_reminder',
      title: 'تذكير بتقييم تجربة الإيجار',
      body: kind === 'review_reminder_25d'
        ? 'تبقّت خمسة أيام على انتهاء مهلة التقييم.'
        : 'يمكنك تقييم تجربة الإيجار بعد مرور سبعة أيام.',
      link: '/rentals',
    })));

  const [propertyReminders] = await db.query(
    `SELECT id AS property_id, owner_id AS user_id, title,
            CASE
              WHEN needs_update_at <= DATE_SUB(NOW(), INTERVAL 21 DAY)
                THEN 'property_needs_update_21d'
              ELSE 'property_needs_update_7d'
            END AS reminder_kind
     FROM properties
     WHERE approval_status = 'approved' AND deleted_at IS NULL
       AND availability_status = 'needs_update'
       AND needs_update_at IS NOT NULL
       AND needs_update_at <= DATE_SUB(NOW(), INTERVAL 7 DAY)
       AND NOT EXISTS (
         SELECT 1 FROM rental_reminders reminder
         WHERE reminder.property_id = properties.id
           AND reminder.user_id = properties.owner_id
           AND reminder.kind = CASE
             WHEN needs_update_at <= DATE_SUB(NOW(), INTERVAL 21 DAY)
               THEN 'property_needs_update_21d'
             ELSE 'property_needs_update_7d'
           END
       )
     ORDER BY needs_update_at ASC
     LIMIT 100`
  );
  await Promise.all(propertyReminders.map(({ property_id: propertyId, user_id: userId, title, reminder_kind: kind }) =>
    notifyRentalReminder({
      propertyId,
      kind,
      userId,
      type: 'property_needs_update',
      title: 'تذكير بتحديث العقار',
      body: `ما زال عقارك «${title}» يحتاج إلى تحديث قبل إعادة نشره.`,
      link: '/owner/properties',
    })));
};

const expireRequestsAndExtensions = async () => {
  const [requests] = await db.query(
    `SELECT rr.id, rr.student_id, p.title FROM rental_requests rr JOIN properties p ON p.id = rr.property_id
     WHERE rr.status = 'pending' AND rr.expires_at <= NOW() LIMIT 100`
  );
  for (const request of requests) {
    const [result] = await db.query("UPDATE rental_requests SET status = 'expired', responded_at = NOW() WHERE id = ? AND status = 'pending'", [request.id]);
    if (result.affectedRows) {
      await notify(request.student_id, {
        type: 'rental_request_expired', title: 'انتهت مهلة طلبك',
        body: `لم يرد المالك على طلبك في «${request.title}» خلال 7 أيام. جرّب عقارًا آخر.`, link: '/search', channels: ['in_app'],
      });
    }
  }
  await db.query("UPDATE rental_extensions SET status = 'expired', responded_at = NOW() WHERE status = 'pending' AND expires_at <= NOW()");
};

export const runRentalMaintenance = async () => {
  if (running) return;
  running = true;
  try {
    await expireRequestsAndExtensions();
    const [expired] = await db.query(
      `SELECT r.id, r.property_id, r.owner_id,
              GROUP_CONCAT(rt.student_id) AS student_ids
       FROM rentals r
       LEFT JOIN rental_tenants rt ON rt.rental_id = r.id
       WHERE r.status = 'pending' AND r.expires_at <= NOW()
       GROUP BY r.id
       LIMIT 100`
    );
    for (const rental of expired) {
      const connection = await db.getConnection();
      try {
        await connection.beginTransaction();
        const [result] = await connection.query(
          "UPDATE rentals SET status = 'expired', expires_at = NULL WHERE id = ? AND status = 'pending'",
          [rental.id]
        );
        if (result.affectedRows) await refreshPropertyAvailability(rental.property_id, connection);
        await connection.commit();
        if (result.affectedRows) {
          const recipients = [rental.owner_id, ...(rental.student_ids ? rental.student_ids.split(',').map(Number) : [])];
          await Promise.all(recipients.map((userId) => notify(userId, {
            type: 'rental_expired',
            title: 'انتهت صلاحية اقتراح الإيجار',
            body: 'انتهت مدة تأكيد اقتراح الإيجار.',
            channels: ['in_app', 'email'],
            critical: true,
            eventKey: `rental_expired:${rental.id}:${userId}`,
            data: { link: `/rentals/${rental.id}` },
          })));
        }
      } catch (error) {
        await connection.rollback();
        console.error('Error expiring rental:', error instanceof Error ? error.message : 'Unknown error');
      } finally {
        connection.release();
      }
    }

    const [ended] = await db.query(
      `SELECT r.id, r.property_id, r.owner_id, r.source, r.end_date,
              DATE_ADD(r.end_date, INTERVAL 30 DAY) AS review_window_ends_at,
              GROUP_CONCAT(rt.student_id) AS student_ids, p.title AS property_title
       FROM rentals r
       JOIN properties p ON p.id = r.property_id
       LEFT JOIN rental_tenants rt ON rt.rental_id = r.id
       WHERE r.status = 'active' AND r.end_date IS NOT NULL AND r.end_date < CURDATE()
       GROUP BY r.id, r.property_id, r.owner_id, r.source, r.end_date, p.title
       LIMIT 100`
    );
    for (const rental of ended) {
      const connection = await db.getConnection();
      try {
        await connection.beginTransaction();
        const [result] = await connection.query(
          `UPDATE rentals
           SET status = 'ended',
               review_window_ends_at = CASE
                 WHEN source = 'platform' THEN DATE_ADD(end_date, INTERVAL 30 DAY)
                 ELSE NULL
               END
           WHERE id = ? AND status = 'active'`,
          [rental.id]
        );
        const availability = result.affectedRows
          ? await refreshPropertyAvailability(rental.property_id, connection, { markNeedsUpdate: true })
          : null;
        await connection.commit();
        if (result.affectedRows && availability?.usedUnits === 0 && !availability.skipped) {
          await notify(rental.owner_id, {
            type: 'property_needs_update',
            title: 'العقار يحتاج إلى تحديث',
            body: 'انتهى آخر إيجار للعقار، راجع حالته قبل إعادة عرضه.',
            channels: ['in_app', 'email'],
            critical: true,
            eventKey: `property_needs_update:${rental.property_id}`,
            data: { link: `/properties/${rental.property_id}` },
          });
        }
        if (result.affectedRows && rental.source === 'platform') {
          if (new Date(rental.review_window_ends_at).getTime() > Date.now()) {
            const userIds = [Number(rental.owner_id), ...(rental.student_ids || '').split(',').filter(Boolean).map(Number)];
            await Promise.all([...new Set(userIds)].map((userId) => notify(userId, {
              type: 'rental_ended_review_open',
              title: 'انتهى الإيجار، أضف تقييمك',
              body: 'يمكنك تقييم تجربتك خلال الثلاثين يومًا القادمة.',
              channels: ['in_app', 'email'],
              critical: true,
              eventKey: `rental_ended_review_open:${rental.id}:${userId}`,
              link: `/rentals/${rental.id}`,
            })));
          }
        }
      } catch (error) {
        await connection.rollback();
        console.error('Error ending rental:', error instanceof Error ? error.message : 'Unknown error');
      } finally {
        connection.release();
      }
    }

    const [reviewWindowsEnded] = await db.query(
      `SELECT id FROM rentals
       WHERE source = 'platform' AND status = 'ended'
         AND review_window_ends_at IS NOT NULL
         AND review_window_ends_at <= NOW()
         AND reviews_revealed_at IS NULL
       LIMIT 100`
    );
    for (const rental of reviewWindowsEnded) {
      const connection = await db.getConnection();
      try {
        await connection.beginTransaction();
        const revealed = await revealRentalReviewsIfReady(connection, rental.id);
        await connection.commit();
        if (revealed) await notifyReviewsRevealed(revealed);
      } catch (error) {
        await connection.rollback();
        console.error('Error revealing rental reviews:', error instanceof Error ? error.message : 'Unknown error');
      } finally {
        connection.release();
      }
    }

    await sendRentalReminders();
  } finally {
    running = false;
  }
};

export const startRentalWorker = () => {
  if (process.env.NODE_ENV === 'test' || process.env.DISABLE_RENTAL_WORKER === 'true') return () => {};
  timer = setInterval(() => {
    runRentalMaintenance().catch((error) => console.error('Rental maintenance failed:', error instanceof Error ? error.message : 'Unknown error'));
  }, 10 * 60 * 1000);
  return () => {
    if (timer) clearInterval(timer);
    timer = undefined;
  };
};
