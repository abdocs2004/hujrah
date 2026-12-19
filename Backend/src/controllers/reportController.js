import db from '../config/db.js';
import { logAdminAction } from '../services/auditService.js';
import { notify } from '../services/notifyService.js';
import {
  notifyLegacyReviewRemoved,
  notifyReviewRemoved,
  removeLegacyReview,
  removeRentalReview,
} from '../services/rentalReviewService.js';

const reportTargets = {
  post: { table: 'posts', column: 'post_id', select: 'id, student_id' },
  property: { table: 'properties', column: 'property_id', select: 'id, owner_id' },
  user: { table: 'users', column: 'reported_user_id', select: 'id' },
  review: { table: 'rental_reviews', column: null, select: 'id, reviewee_id, status' },
};

export const createReport = async (req, res) => {
  const { target_type: targetType, target_id: targetId, reason, details } = req.body;
  const reviewType = targetType === 'review' ? req.body.review_type || 'rental' : null;
  const target = targetType === 'review' && reviewType === 'legacy'
    ? { table: 'reviews', column: null, select: 'id, student_id, owner_id' }
    : reportTargets[targetType];
  try {
    const [targetRows] = await db.query(`SELECT ${target.select} FROM ${target.table} WHERE id = ?`, [targetId]);
    if (!targetRows[0]) return res.status(404).json({ message: 'العنصر المُبلّغ عنه غير موجود' });
    if (targetType === 'review') {
      if (reviewType === 'legacy') {
        const [[moderation]] = await db.query(
          'SELECT review_id FROM legacy_review_moderation WHERE review_id = ?',
          [targetId]
        );
        if (moderation) return res.status(404).json({ message: 'التقييم غير متاح للإبلاغ عنه' });
      } else if (targetRows[0].status !== 'visible') {
        return res.status(404).json({ message: 'التقييم غير متاح للإبلاغ عنه' });
      }
    }
    if ((targetType === 'user' && targetId === req.user.id)
      || (targetType === 'post' && targetRows[0].student_id === req.user.id)
      || (targetType === 'property' && targetRows[0].owner_id === req.user.id)) {
      return res.status(400).json({ message: 'لا يمكنك الإبلاغ عن نفسك أو عن محتواك' });
    }

    const targetKey = targetType === 'review' && reviewType === 'legacy'
      ? `review:legacy:${targetId}`
      : `${targetType}:${targetId}`;
    if (target.column) {
      await db.query(
        `INSERT INTO reports (reporter_id, target_type, target_key, ${target.column}, reason, details, status)
         VALUES (?, ?, ?, ?, ?, ?, 'pending')`,
        [req.user.id, targetType, targetKey, targetId, reason, details || null]
      );
    } else {
      await db.query(
        `INSERT INTO reports (reporter_id, target_type, target_key, reason, details, status)
         VALUES (?, ?, ?, ?, ?, 'pending')`,
        [req.user.id, targetType, targetKey, reason, details || null]
      );
    }

    const [[pending]] = await db.query(
      `SELECT COUNT(DISTINCT reporter_id) AS total FROM reports WHERE target_type = ? AND target_key = ? AND status = 'pending'`,
      [targetType, targetKey]
    );
    if (targetType === 'post' && Number(pending.total) >= 3) {
      const [[post]] = await db.query('SELECT student_id FROM posts WHERE id = ?', [targetId]);
      await db.query("UPDATE posts SET status = 'hidden' WHERE id = ? AND status = 'active'", [targetId]);
      if (post?.student_id) {
        await notify(post.student_id, {
          type: 'post_hidden_report',
          title: 'تم إخفاء منشورك مؤقتًا',
          body: 'تم إخفاء منشورك مؤقتًا للمراجعة بسبب عدة بلاغات.',
          channels: ['in_app'],
          link: '/community',
        });
      }
    }

    const [admins] = await db.query("SELECT id FROM users WHERE role = 'admin' AND is_suspended = 0");
    await Promise.all(admins.map((admin) => notify(admin.id, {
      type: 'new_report',
      title: 'بلاغ جديد',
      body: 'يوجد بلاغ جديد يحتاج إلى المراجعة.',
      channels: ['in_app'],
      link: '/admin/reports',
    })));
    return res.status(201).json({ message: 'تم إرسال البلاغ بنجاح' });
  } catch (error) {
    if (error.code === 'ER_DUP_ENTRY') return res.status(409).json({ message: 'سبق أن أبلغت عن هذا العنصر' });
    console.error('Error creating report:', error);
    return res.status(500).json({ message: 'حدث خطأ أثناء إرسال البلاغ' });
  }
};

export const getReports = async (req, res) => {
  const { status, target_type: targetType } = req.query;
  const clauses = ['1 = 1'];
  const params = [];
  if (status) { clauses.push('r.status = ?'); params.push(status); }
  if (targetType) { clauses.push('r.target_type = ?'); params.push(targetType); }
  try {
    const [rows] = await db.query(
      `SELECT r.*, reporter.name AS reporter_name, reviewer.name AS reviewer_name,
              p.description AS post_description, p.student_id AS post_owner_id,
              prop.title AS property_title, target_user.name AS reported_user_name,
              COALESCE(review.rating, legacy_review.rating) AS review_rating,
              COALESCE(review.comment, legacy_review.comment) AS review_comment,
              COALESCE(review_author.name, legacy_author.name) AS review_author_name,
              COALESCE(review_target.name, legacy_owner.name) AS review_target_name
       FROM reports r
       JOIN users reporter ON reporter.id = r.reporter_id
       LEFT JOIN users reviewer ON reviewer.id = r.reviewed_by
       LEFT JOIN posts p ON p.id = r.post_id
       LEFT JOIN properties prop ON prop.id = r.property_id
       LEFT JOIN users target_user ON target_user.id = r.reported_user_id
       LEFT JOIN rental_reviews review
         ON r.target_type = 'review' AND r.target_key = CONCAT('review:', review.id)
       LEFT JOIN users review_author ON review_author.id = review.reviewer_id
       LEFT JOIN users review_target ON review_target.id = review.reviewee_id
       LEFT JOIN reviews legacy_review
         ON r.target_type = 'review'
        AND r.target_key = CONCAT('review:legacy:', legacy_review.id)
       LEFT JOIN users legacy_author ON legacy_author.id = legacy_review.student_id
       LEFT JOIN users legacy_owner ON legacy_owner.id = legacy_review.owner_id
       WHERE ${clauses.join(' AND ')} ORDER BY r.created_at DESC LIMIT ? OFFSET ?`,
      [...params, req.pagination.limit, (req.pagination.page - 1) * req.pagination.limit]
    );
    const [[totalRow]] = await db.query(
      `SELECT COUNT(*) AS total FROM reports r WHERE ${clauses.join(' AND ')}`,
      params
    );
    return res.json(Object.assign(rows, {
      paginationMeta: {
        page: req.pagination.page,
        limit: req.pagination.limit,
        total: Number(totalRow.total),
        totalPages: Math.ceil(Number(totalRow.total) / req.pagination.limit),
      },
    }));
  } catch (error) {
    console.error('Error fetching reports:', error);
    return res.status(500).json({ message: 'حدث خطأ أثناء جلب البلاغات' });
  }
};

export const reviewReport = async (req, res) => {
  const { action } = req.body;
  try {
    const [rows] = await db.query('SELECT * FROM reports WHERE id = ?', [req.params.id]);
    if (!rows[0]) return res.status(404).json({ message: 'البلاغ غير موجود' });
    const report = rows[0];
    if (report.target_type === 'review') {
      const reviewId = Number(String(report.target_key).split(':').pop());
      const isLegacyReview = String(report.target_key).startsWith('review:legacy:');
      const connection = await db.getConnection();
      let removal = null;
      let parties = [];
      try {
        await connection.beginTransaction();
        if (action === 'remove_target') {
          removal = isLegacyReview
            ? await removeLegacyReview(connection, reviewId, Number(req.user.id))
            : await removeRentalReview(connection, reviewId);
          if (!removal) {
            await connection.rollback();
            return res.status(404).json({ message: 'التقييم غير موجود' });
          }
          if (isLegacyReview) {
            parties = [Number(removal.review.student_id), Number(removal.review.owner_id)];
          } else {
            const [partyRows] = await connection.query(
              `SELECT r.owner_id AS user_id FROM rentals r WHERE r.id = ?
               UNION
               SELECT rt.student_id AS user_id FROM rental_tenants rt WHERE rt.rental_id = ?`,
              [removal.review.rental_id, removal.review.rental_id]
            );
            parties = partyRows.map(({ user_id: userId }) => Number(userId));
          }
        }
        if (action === 'suspend_user') {
          const [[review]] = isLegacyReview
            ? await connection.query('SELECT student_id AS reviewer_id FROM reviews WHERE id = ?', [reviewId])
            : await connection.query('SELECT reviewer_id FROM rental_reviews WHERE id = ?', [reviewId]);
          if (review) {
            await connection.query("UPDATE users SET is_suspended = 1, suspension_reason = 'تعليق بعد بلاغ على تقييم' WHERE id = ?", [review.reviewer_id]);
          }
        }
        await connection.query(
          "UPDATE reports SET status = ?, reviewed_by = ?, reviewed_at = NOW() WHERE id = ?",
          [action === 'dismiss' ? 'dismissed' : 'reviewed', req.user.id, req.params.id]
        );
        await connection.commit();
        await logAdminAction(req.user.id, `report_${action}`, 'report', Number(req.params.id), null, { target: report.target_key });
      } catch (error) {
        await connection.rollback();
        throw error;
      } finally {
        connection.release();
      }

      if (removal?.changed) {
        if (isLegacyReview) {
          await notifyLegacyReviewRemoved({
            reviewId,
            propertyId: removal.review.property_id ? Number(removal.review.property_id) : null,
            userIds: parties,
          });
        } else {
          await notifyReviewRemoved({
            reviewId,
            rentalId: Number(removal.review.rental_id),
            userIds: [...parties, Number(removal.review.reviewer_id), Number(removal.review.reviewee_id)],
          });
        }
      }
      await notify(report.reporter_id, {
        type: 'report_reviewed',
        title: 'تمت مراجعة بلاغك',
        body: 'تمت مراجعة البلاغ الذي أرسلته.',
        channels: ['in_app'],
      });
      return res.json({ message: 'تمت مراجعة البلاغ' });
    }

    let targetOwnerId = report.reported_user_id;
    if (report.target_type === 'post') {
      const [[post]] = await db.query('SELECT student_id FROM posts WHERE id = ?', [report.post_id]);
      targetOwnerId = post?.student_id;
    } else if (report.target_type === 'property') {
      const [[property]] = await db.query('SELECT owner_id FROM properties WHERE id = ?', [report.property_id]);
      targetOwnerId = property?.owner_id;
    }

    if (action === 'remove_target') {
      if (report.target_type === 'post') await db.query("UPDATE posts SET status = 'hidden' WHERE id = ?", [report.post_id]);
      if (report.target_type === 'property') await db.query("UPDATE properties SET approval_status = 'rejected', rejection_reason = 'تم إيقاف الإعلان بعد بلاغ ومراجعة من الإدارة' WHERE id = ?", [report.property_id]);
      if (report.target_type === 'user') await db.query("UPDATE users SET is_suspended = 1, suspension_reason = 'تعليق بعد بلاغ' WHERE id = ? AND role <> 'admin'", [report.reported_user_id]);
    }
    if (action === 'suspend_user' && targetOwnerId) {
      await db.query("UPDATE users SET is_suspended = 1, suspension_reason = 'تعليق بعد بلاغ' WHERE id = ? AND role <> 'admin'", [targetOwnerId]);
    }
    await logAdminAction(req.user.id, `report_${action}`, 'report', Number(req.params.id), null, { target: report.target_key });
    await db.query(
      "UPDATE reports SET status = ?, reviewed_by = ?, reviewed_at = NOW() WHERE id = ?",
      [action === 'dismiss' ? 'dismissed' : 'reviewed', req.user.id, req.params.id]
    );
    await notify(report.reporter_id, {
      type: 'report_reviewed',
      title: 'تمت مراجعة بلاغك',
      body: 'تمت مراجعة البلاغ الذي أرسلته.',
      channels: ['in_app'],
    });
    if (targetOwnerId && targetOwnerId !== report.reporter_id) {
      await notify(targetOwnerId, {
        type: 'report_action',
        title: 'تحديث بشأن البلاغ',
        body: 'تم اتخاذ إجراء بشأن العنصر المُبلّغ عنه.',
        channels: ['in_app'],
      });
    }
    return res.json({ message: 'تمت مراجعة البلاغ' });
  } catch (error) {
    console.error('Error reviewing report:', error);
    return res.status(500).json({ message: 'حدث خطأ أثناء مراجعة البلاغ' });
  }
};
