import { notify } from './notifyService.js';
import { notifyRentalReminder } from './rentalReminderService.js';

export const revealRentalReviewsIfReady = async (connection, rentalId) => {
  const [[rental]] = await connection.query(
    `SELECT id, source, status, review_window_ends_at, reviews_revealed_at
     FROM rentals WHERE id = ? FOR UPDATE`,
    [rentalId]
  );
  if (
    !rental
    || rental.source !== 'platform'
    || rental.status !== 'ended'
    || rental.reviews_revealed_at
  ) return null;

  const [[submissions]] = await connection.query(
    `SELECT COUNT(DISTINCT direction) AS directions
     FROM rental_reviews WHERE rental_id = ?`,
    [rentalId]
  );
  const [[deadline]] = await connection.query(
    'SELECT ? IS NOT NULL AND ? <= NOW() AS expired',
    [rental.review_window_ends_at, rental.review_window_ends_at]
  );
  if (Number(submissions.directions) < 2 && !deadline.expired) return null;

  const [updated] = await connection.query(
    'UPDATE rentals SET reviews_revealed_at = NOW() WHERE id = ? AND reviews_revealed_at IS NULL',
    [rentalId]
  );
  if (!updated.affectedRows) return null;

  await connection.query(
    `UPDATE rental_reviews
     SET status = 'visible', revealed_at = NOW()
     WHERE rental_id = ? AND status = 'hidden'`,
    [rentalId]
  );
  const [parties] = await connection.query(
    `SELECT r.owner_id AS user_id FROM rentals r WHERE r.id = ?
     UNION
     SELECT rt.student_id AS user_id FROM rental_tenants rt WHERE rt.rental_id = ?`,
    [rentalId, rentalId]
  );
  return { rentalId: Number(rentalId), userIds: parties.map(({ user_id: userId }) => Number(userId)) };
};

export const notifyReviewsRevealed = async ({ rentalId, userIds }) => {
  await Promise.all(userIds.map((userId) => notifyRentalReminder({
    rentalId,
    kind: 'reviews_revealed',
    userId,
    type: 'reviews_revealed',
    title: 'ظهرت التقييمات',
    body: 'أصبحت تقييمات تجربة الإيجار متاحة الآن.',
    critical: true,
    eventKey: `rental_reviews_revealed:${rentalId}:${userId}`,
    link: `/rentals/${rentalId}`,
  })));
};

export const removeRentalReview = async (connection, reviewId) => {
  const [[review]] = await connection.query(
    'SELECT id, rental_id, reviewer_id, reviewee_id, status FROM rental_reviews WHERE id = ? FOR UPDATE',
    [reviewId]
  );
  if (!review) return null;
  if (review.status === 'removed') return { review, changed: false };

  await connection.query(
    "UPDATE rental_reviews SET status = 'removed' WHERE id = ?",
    [reviewId]
  );
  return { review, changed: true };
};

export const removeLegacyReview = async (connection, reviewId, adminId) => {
  const [[review]] = await connection.query(
    `SELECT review.id, review.student_id, review.owner_id, review.property_id,
            EXISTS (
              SELECT 1 FROM legacy_review_moderation moderation
              WHERE moderation.review_id = review.id
            ) AS removed
     FROM reviews review
     WHERE review.id = ? FOR UPDATE`,
    [reviewId]
  );
  if (!review) return null;
  if (review.removed) return { review, changed: false };

  await connection.query(
    'INSERT INTO legacy_review_moderation (review_id, removed_by) VALUES (?, ?)',
    [reviewId, adminId]
  );
  return { review, changed: true };
};

export const notifyReviewRemoved = async ({ reviewId, rentalId, userIds }) => {
  await Promise.all([...new Set(userIds)].map((userId) => notify(userId, {
    type: 'review_removed',
    title: 'تم إخفاء تقييم',
    body: 'أخفت إدارة المنصة تقييمًا مرتبطًا بتجربة الإيجار.',
    channels: ['in_app', 'email'],
    critical: true,
    eventKey: `rental_review_removed:${reviewId}:${userId}`,
    link: `/rentals/${rentalId}`,
  })));
};

export const notifyLegacyReviewRemoved = async ({ reviewId, propertyId, userIds }) => {
  await Promise.all([...new Set(userIds)].map((userId) => notify(userId, {
    type: 'review_removed',
    title: 'تم إخفاء تقييم',
    body: 'أخفت إدارة المنصة تقييمًا مرتبطًا بتجربة سابقة.',
    channels: ['in_app', 'email'],
    critical: true,
    eventKey: `legacy_review_removed:${reviewId}:${userId}`,
    link: propertyId ? `/properties/${propertyId}` : '/rentals',
  })));
};
