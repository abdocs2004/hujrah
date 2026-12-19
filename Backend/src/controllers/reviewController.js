import db from '../config/db.js';
import {
  notifyLegacyReviewRemoved,
  notifyReviewRemoved,
  removeLegacyReview,
  removeRentalReview,
  revealRentalReviewsIfReady,
  notifyReviewsRevealed,
} from '../services/rentalReviewService.js';

// @desc    Submit a review for an owner (students only, after a real conversation)
// @route   POST /api/reviews
// @access  Private (Student)
export const createReview = async (req, res) => {
  return res.status(410).json({ message: 'تم إيقاف نظام التقييم القديم. قيّم من صفحة إيجاراتي بعد انتهاء الإيجار.' });
};

// @desc    Get all reviews + aggregate rating for an owner
// @route   GET /api/reviews/owner/:ownerId
// @access  Public
export const getOwnerReviews = async (req, res) => {
  const { ownerId } = req.params;

  try {
    const [reviews] = await db.query(
      `SELECT r.*, s.name AS student_name FROM reviews r
       JOIN users s ON r.student_id = s.id
       WHERE r.owner_id = ?
       ORDER BY r.created_at DESC`,
      [ownerId]
    );

    const totalReviews = reviews.length;
    const averageRating =
      totalReviews > 0 ? Math.round((reviews.reduce((sum, r) => sum + r.rating, 0) / totalReviews) * 10) / 10 : 0;

    return res.json({ reviews, averageRating, totalReviews });
  } catch (error) {
    console.error('Error fetching owner reviews:', error);
    return res.status(500).json({ message: 'حدث خطأ أثناء جلب التقييمات' });
  }
};

// @desc    Get reviews tied specifically to a property
// @route   GET /api/reviews/property/:propertyId
// @access  Public
export const getPropertyReviews = async (req, res) => {
  const { propertyId } = req.params;

  try {
    const [reviews] = await db.query(
      `SELECT r.*, s.name AS student_name FROM reviews r
       JOIN users s ON r.student_id = s.id
       WHERE r.property_id = ?
       ORDER BY r.created_at DESC`,
      [propertyId]
    );

    const totalReviews = reviews.length;
    const averageRating =
      totalReviews > 0 ? Math.round((reviews.reduce((sum, r) => sum + r.rating, 0) / totalReviews) * 10) / 10 : 0;

    return res.json({ reviews, averageRating, totalReviews });
  } catch (error) {
    console.error('Error fetching property reviews:', error);
    return res.status(500).json({ message: 'حدث خطأ أثناء جلب تقييمات العقار' });
  }
};

// @desc    Get the current student's own written reviews
// @route   GET /api/reviews/mine
// @access  Private (Student)
export const getMyReviews = async (req, res) => {
  try {
    const [rows] = await db.query(
      `SELECT r.*, o.name AS owner_name FROM reviews r JOIN users o ON r.owner_id = o.id WHERE r.student_id = ? ORDER BY r.created_at DESC`,
      [req.user.id]
    );
    return res.json(rows);
  } catch (error) {
    console.error('Error fetching my reviews:', error);
    return res.status(500).json({ message: 'حدث خطأ أثناء جلب تقييماتك' });
  }
};

// @desc    Check whether the current student can review a given owner
// @route   GET /api/reviews/can-review/:ownerId
// @access  Private (Student)
export const canReviewOwner = async (req, res) => {
  const { ownerId } = req.params;
  const studentId = req.user.id;

  try {
    const [conversationRows] = await db.query(
      `SELECT c.id
       FROM conversations c
       JOIN messages m ON m.conversation_id = c.id
       WHERE c.user1_id = LEAST(?, ?) AND c.user2_id = GREATEST(?, ?) AND m.sender_id = ?
       LIMIT 1`,
      [studentId, Number(ownerId), studentId, Number(ownerId), studentId]
    );
    const [existing] = await db.query('SELECT id FROM reviews WHERE student_id = ? AND owner_id = ?', [
      studentId,
      ownerId,
    ]);

    const hasConversationMessage = conversationRows.length > 0;
    return res.json({
      canReview: hasConversationMessage && existing.length === 0,
      alreadyReviewed: existing.length > 0,
    });
  } catch (error) {
    console.error('Error checking review eligibility:', error);
    return res.status(500).json({ message: 'حدث خطأ أثناء التحقق من إمكانية التقييم' });
  }
};

const reviewPagination = (req) => ({
  page: req.pagination?.page || 1,
  limit: req.pagination?.limit || 20,
});

export const submitRentalReview = async (req, res) => {
  const rentalId = Number(req.params.id);
  const reviewerId = Number(req.user.id);
  const connection = await db.getConnection();
  try {
    await connection.beginTransaction();
    const [[rental]] = await connection.query(
      `SELECT id, owner_id, property_id, source, status, end_date,
              review_window_ends_at, reviews_revealed_at
       FROM rentals WHERE id = ? FOR UPDATE`,
      [rentalId]
    );
    if (!rental) {
      await connection.rollback();
      return res.status(404).json({ message: 'سجل الإيجار غير موجود' });
    }

    const isOwner = Number(rental.owner_id) === reviewerId;
    const [[tenant]] = await connection.query(
      isOwner
        ? 'SELECT student_id FROM rental_tenants WHERE rental_id = ? LIMIT 1'
        : 'SELECT student_id FROM rental_tenants WHERE rental_id = ? AND student_id = ?',
      isOwner ? [rentalId] : [rentalId, reviewerId]
    );
    if (!isOwner && !tenant) {
      await connection.rollback();
      return res.status(403).json({ message: 'هذا التقييم متاح لطرفي الإيجار فقط' });
    }
    if (rental.source !== 'platform') {
      await connection.rollback();
      return res.status(400).json({ message: 'لا يمكن تقييم التأجير الخارجي عبر المنصة' });
    }
    if (rental.status !== 'ended') {
      await connection.rollback();
      return res.status(400).json({ message: 'يمكن إرسال التقييم بعد انتهاء الإيجار فقط' });
    }
    if (!rental.review_window_ends_at || new Date(rental.review_window_ends_at).getTime() <= Date.now()) {
      await connection.rollback();
      return res.status(400).json({ message: 'انتهت مهلة التقييم لهذا الإيجار' });
    }
    if (rental.reviews_revealed_at) {
      await connection.rollback();
      return res.status(400).json({ message: 'تم كشف التقييمات ولا يمكن تعديلها أو إضافة تقييم جديد' });
    }

    const revieweeId = isOwner ? Number(tenant?.student_id) : Number(rental.owner_id);
    if (!revieweeId) {
      await connection.rollback();
      return res.status(403).json({ message: 'لا يوجد طرف آخر مؤهل للتقييم في هذا الإيجار' });
    }
    const direction = isOwner ? 'owner_to_student' : 'student_to_owner';
    const [inserted] = await connection.query(
      `INSERT INTO rental_reviews
       (rental_id, reviewer_id, reviewee_id, direction, rating, comment)
       VALUES (?, ?, ?, ?, ?, ?)`,
      [rentalId, reviewerId, revieweeId, direction, req.body.rating, req.body.comment || null]
    );
    const revealed = await revealRentalReviewsIfReady(connection, rentalId);
    await connection.commit();
    if (revealed) await notifyReviewsRevealed(revealed);

    return res.status(201).json({
      message: revealed ? 'تم إرسال التقييم وكشف التقييمات للطرفين' : 'تم إرسال تقييمك وسيظل مخفيًا حتى يقيّم الطرف الآخر أو تنتهي المهلة',
      review: {
        id: Number(inserted.insertId),
        rental_id: rentalId,
        reviewer_id: reviewerId,
        reviewee_id: revieweeId,
        direction,
        rating: req.body.rating,
        comment: req.body.comment || null,
        status: revealed ? 'visible' : 'hidden',
      },
      revealed: Boolean(revealed),
    });
  } catch (error) {
    await connection.rollback();
    if (error.code === 'ER_DUP_ENTRY') {
      return res.status(409).json({ message: 'سبق أن أرسلت تقييمك لهذا الإيجار' });
    }
    console.error('Error submitting rental review:', error instanceof Error ? error.message : 'Unknown error');
    return res.status(500).json({ message: 'حدث خطأ أثناء إرسال التقييم' });
  } finally {
    connection.release();
  }
};

export const getRentalReviewsStatus = async (req, res) => {
  try {
    const rentalId = Number(req.params.id);
    const [[rental]] = await db.query(
      `SELECT id, owner_id, source, status, review_window_ends_at, reviews_revealed_at
       FROM rentals WHERE id = ?`,
      [rentalId]
    );
    if (!rental) return res.status(404).json({ message: 'سجل الإيجار غير موجود' });
    const [[tenant]] = await db.query(
      'SELECT student_id FROM rental_tenants WHERE rental_id = ? AND student_id = ?',
      [rentalId, req.user.id]
    );
    const isOwner = Number(rental.owner_id) === Number(req.user.id);
    if (!isOwner && !tenant) return res.status(403).json({ message: 'هذا التقييم متاح لطرفي الإيجار فقط' });

    const ownDirection = isOwner ? 'owner_to_student' : 'student_to_owner';
    const otherDirection = isOwner ? 'student_to_owner' : 'owner_to_student';
    const [reviews] = await db.query(
      `SELECT id, direction, rating, comment, status, created_at
       FROM rental_reviews WHERE rental_id = ?`,
      [rentalId]
    );
    const mine = reviews.find((review) => review.direction === ownDirection) || null;
    const counterpartSubmitted = reviews.some((review) => review.direction === otherDirection);
    const pendingReviewers = [];
    if (!mine) pendingReviewers.push(isOwner ? 'المالك' : 'الطالب');
    if (!counterpartSubmitted) pendingReviewers.push(isOwner ? 'الطالب' : 'المالك');
    const deadline = rental.review_window_ends_at ? new Date(rental.review_window_ends_at) : null;
    const remainingMilliseconds = deadline ? deadline.getTime() - Date.now() : 0;
    const eligible = rental.source === 'platform' && rental.status === 'ended'
      && remainingMilliseconds > 0 && !rental.reviews_revealed_at;

    return res.json({
      rental_id: rentalId,
      source: rental.source,
      status: rental.status,
      eligible,
      deadline: rental.review_window_ends_at,
      days_remaining: Math.max(0, Math.ceil(remainingMilliseconds / 86400000)),
      reviews_revealed: Boolean(rental.reviews_revealed_at),
      pending_reviewers: pendingReviewers,
      my_review: mine,
      waiting_for_other: Boolean(
        mine && !counterpartSubmitted && !rental.reviews_revealed_at && remainingMilliseconds > 0
      ),
    });
  } catch (error) {
    console.error('Error fetching rental review status:', error instanceof Error ? error.message : 'Unknown error');
    return res.status(500).json({ message: 'حدث خطأ أثناء جلب حالة التقييم' });
  }
};

const publicReviewUnion = ({ legacyWhere, legacyParams, rentalWhere, rentalParams }) => ({
  sql: `SELECT CAST(legacy.id AS CHAR) AS id, 'legacy' AS review_type,
               legacy.rating, legacy.comment, legacy.created_at,
               student.name AS reviewer_name, legacy.property_id,
               'student_to_owner' AS direction
        FROM reviews legacy
        JOIN users student ON student.id = legacy.student_id
        LEFT JOIN legacy_review_moderation moderation ON moderation.review_id = legacy.id
        WHERE moderation.review_id IS NULL AND ${legacyWhere}
        UNION ALL
        SELECT CAST(review.id AS CHAR) AS id, 'rental' AS review_type,
               review.rating, review.comment, review.created_at,
               reviewer.name AS reviewer_name, rental.property_id, review.direction
        FROM rental_reviews review
        JOIN users reviewer ON reviewer.id = review.reviewer_id
        JOIN rentals rental ON rental.id = review.rental_id
        WHERE review.status = 'visible' AND ${rentalWhere}`,
  params: [...legacyParams, ...rentalParams],
});

const sendReviewSummary = async (req, res, query) => {
  const { page, limit } = reviewPagination(req);
  const offset = (page - 1) * limit;
  const [rows] = await db.query(
    `SELECT * FROM (${query.sql}) visible_reviews
     ORDER BY created_at DESC LIMIT ? OFFSET ?`,
    [...query.params, limit, offset]
  );
  const [[summary]] = await db.query(
    `SELECT COUNT(*) AS total_reviews, COALESCE(AVG(rating), 0) AS average_rating
     FROM (${query.sql}) visible_reviews`,
    query.params
  );
  const total = Number(summary.total_reviews);
  return res.json({
    reviews: rows,
    averageRating: Math.round(Number(summary.average_rating) * 10) / 10,
    totalReviews: total,
    paginationMeta: { page, limit, total, totalPages: Math.ceil(total / limit) },
  });
};

export const getPublicPropertyReviews = async (req, res) => {
  try {
    const propertyId = Number(req.params.id);
    const query = publicReviewUnion({
      legacyWhere: 'legacy.property_id = ?',
      legacyParams: [propertyId],
      rentalWhere: "rental.property_id = ? AND review.direction = 'student_to_owner'",
      rentalParams: [propertyId],
    });
    return await sendReviewSummary(req, res, query);
  } catch (error) {
    console.error('Error fetching property reviews:', error instanceof Error ? error.message : 'Unknown error');
    return res.status(500).json({ message: 'حدث خطأ أثناء جلب تقييمات العقار' });
  }
};

export const getPublicUserReviews = async (req, res) => {
  try {
    const userId = Number(req.params.id);
    const [[target]] = await db.query('SELECT id, role FROM users WHERE id = ?', [userId]);
    if (!target) return res.status(404).json({ message: 'المستخدم غير موجود' });
    if (target.role === 'student' && !req.user) {
      return res.status(401).json({ message: 'سجّل الدخول لعرض تقييمات الطلاب' });
    }
    const query = target.role === 'student'
      ? publicReviewUnion({
        legacyWhere: '1 = 0',
        legacyParams: [],
        rentalWhere: "review.reviewee_id = ? AND review.direction = 'owner_to_student'",
        rentalParams: [userId],
      })
      : publicReviewUnion({
        legacyWhere: 'legacy.owner_id = ?',
        legacyParams: [userId],
        rentalWhere: "review.reviewee_id = ? AND review.direction = 'student_to_owner'",
        rentalParams: [userId],
      });
    return await sendReviewSummary(req, res, query);
  } catch (error) {
    console.error('Error fetching user reviews:', error instanceof Error ? error.message : 'Unknown error');
    return res.status(500).json({ message: 'حدث خطأ أثناء جلب تقييمات المستخدم' });
  }
};

export const getAdminRentalReviews = async (req, res) => {
  try {
    const status = req.query.status;
    const rentalWhere = status ? 'WHERE review.status = ?' : '';
    const legacyWhere = status ? "WHERE IF(moderation.review_id IS NULL, 'visible', 'removed') = ?" : '';
    const params = status ? [status, status] : [];
    const { page, limit } = reviewPagination(req);
    const offset = (page - 1) * limit;
    const [rows] = await db.query(
      `SELECT * FROM (
         SELECT review.id, 'rental' AS review_type, review.rental_id,
                review.reviewer_id, review.reviewee_id, review.direction,
                review.rating, review.comment, review.status, review.created_at,
                reviewer.name AS reviewer_name, reviewee.name AS reviewee_name,
                rental.property_id, property.title AS property_title
         FROM rental_reviews review
         JOIN users reviewer ON reviewer.id = review.reviewer_id
         JOIN users reviewee ON reviewee.id = review.reviewee_id
         JOIN rentals rental ON rental.id = review.rental_id
         JOIN properties property ON property.id = rental.property_id
         ${rentalWhere}
         UNION ALL
         SELECT legacy.id, 'legacy' AS review_type, NULL AS rental_id,
                legacy.student_id AS reviewer_id, legacy.owner_id AS reviewee_id,
                'student_to_owner' AS direction, legacy.rating, legacy.comment,
                IF(moderation.review_id IS NULL, 'visible', 'removed') AS status,
                legacy.created_at, student.name AS reviewer_name, owner.name AS reviewee_name,
                legacy.property_id, property.title AS property_title
         FROM reviews legacy
         JOIN users student ON student.id = legacy.student_id
         JOIN users owner ON owner.id = legacy.owner_id
         LEFT JOIN properties property ON property.id = legacy.property_id
         LEFT JOIN legacy_review_moderation moderation ON moderation.review_id = legacy.id
         ${legacyWhere}
       ) all_reviews
       ORDER BY created_at DESC LIMIT ? OFFSET ?`,
      [...params, limit, offset]
    );
    const [[totalRow]] = await db.query(
      `SELECT COUNT(*) AS total FROM (
         SELECT review.id FROM rental_reviews review ${rentalWhere}
         UNION ALL
         SELECT legacy.id FROM reviews legacy
         LEFT JOIN legacy_review_moderation moderation ON moderation.review_id = legacy.id
         ${legacyWhere}
       ) all_reviews`,
      params
    );
    const total = Number(totalRow.total);
    return res.json(Object.assign(rows, {
      paginationMeta: { page, limit, total, totalPages: Math.ceil(total / limit) },
    }));
  } catch (error) {
    console.error('Error fetching admin rental reviews:', error instanceof Error ? error.message : 'Unknown error');
    return res.status(500).json({ message: 'حدث خطأ أثناء جلب التقييمات' });
  }
};

export const removeAdminRentalReview = async (req, res) => {
  const connection = await db.getConnection();
  try {
    await connection.beginTransaction();
    const reviewType = req.body?.review_type || 'rental';
    const result = reviewType === 'legacy'
      ? await removeLegacyReview(connection, Number(req.params.id), Number(req.user.id))
      : await removeRentalReview(connection, Number(req.params.id));
    if (!result) {
      await connection.rollback();
      return res.status(404).json({ message: 'التقييم غير موجود' });
    }
    const [parties] = reviewType === 'legacy'
      ? [[{ user_id: result.review.student_id }, { user_id: result.review.owner_id }]]
      : await connection.query(
        `SELECT r.owner_id AS user_id FROM rentals r WHERE r.id = ?
         UNION
         SELECT rt.student_id AS user_id FROM rental_tenants rt WHERE rt.rental_id = ?`,
        [result.review.rental_id, result.review.rental_id]
      );
    await connection.commit();
    if (result.changed) {
      if (reviewType === 'legacy') {
        await notifyLegacyReviewRemoved({
          reviewId: Number(result.review.id),
          propertyId: result.review.property_id ? Number(result.review.property_id) : null,
          userIds: parties.map(({ user_id: userId }) => Number(userId)),
        });
      } else {
        await notifyReviewRemoved({
          reviewId: Number(result.review.id),
          rentalId: Number(result.review.rental_id),
          userIds: [...parties.map(({ user_id: userId }) => Number(userId)), Number(result.review.reviewer_id), Number(result.review.reviewee_id)],
        });
      }
    }
    return res.json({ message: result.changed ? 'تم إخفاء التقييم' : 'التقييم مخفي بالفعل' });
  } catch (error) {
    await connection.rollback();
    console.error('Error removing rental review:', error instanceof Error ? error.message : 'Unknown error');
    return res.status(500).json({ message: 'حدث خطأ أثناء إخفاء التقييم' });
  } finally {
    connection.release();
  }
};
