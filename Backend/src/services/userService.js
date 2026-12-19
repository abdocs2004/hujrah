import crypto from 'node:crypto';
import db from '../config/db.js';
import { deleteFromCloudinary } from '../config/cloudinary.js';
import { removeProperty } from './propertyService.js';

/**
 * إخفاء هوية الحساب (حذف ناعم). يحفظ سجلات الإيجار والمحادثات لسلامة البيانات
 * لكن يمسح كل البيانات الشخصية. يُرفض لو للحساب إيجارات سارية أو معلقة.
 */
export const anonymizeUser = async (userId) => {
  const [[user]] = await db.query('SELECT id, role, profile_image_public_id, deleted_at FROM users WHERE id = ?', [userId]);
  if (!user) return { status: 'not_found' };
  if (user.deleted_at) return { status: 'already_deleted' };

  const [[active]] = await db.query(
    `SELECT COUNT(*) AS count FROM rentals r
     LEFT JOIN rental_tenants rt ON rt.rental_id = r.id
     WHERE r.status IN ('pending', 'active') AND r.source = 'platform'
       AND (r.owner_id = ? OR rt.student_id = ?)`,
    [userId, userId]
  );
  if (Number(active.count) > 0) return { status: 'blocked' };

  if (user.role === 'owner') {
    const [properties] = await db.query('SELECT id FROM properties WHERE owner_id = ? AND deleted_at IS NULL', [userId]);
    for (const property of properties) {
      const result = await removeProperty(property.id, { force: false });
      if (result.status === 'blocked') return { status: 'blocked' };
    }
  }

  const connection = await db.getConnection();
  try {
    await connection.beginTransaction();
    await connection.query("UPDATE rental_requests SET status = 'cancelled', responded_at = NOW() WHERE student_id = ? AND status = 'pending'", [userId]);
    await connection.query('DELETE FROM posts WHERE student_id = ?', [userId]);
    await connection.query('DELETE FROM favorites WHERE user_id = ?', [userId]);
    await connection.query('DELETE FROM device_tokens WHERE user_id = ?', [userId]);
    await connection.query('DELETE FROM notifications WHERE user_id = ?', [userId]);
    await connection.query('DELETE FROM email_otps WHERE user_id = ?', [userId]);
    await connection.query('DELETE FROM user_blocks WHERE blocker_id = ? OR blocked_id = ?', [userId, userId]);
    await connection.query(
      `UPDATE users SET name = 'مستخدم محذوف', email = ?, password = NULL, phone = NULL, google_id = NULL,
              bio = NULL, profile_image = NULL, profile_image_public_id = NULL, university_id = NULL,
              is_suspended = 1, deleted_at = NOW(), email_verified = 0, email_notifications = 0,
              verification_status = 'pending', token_version = token_version + 1
       WHERE id = ?`,
      [`deleted-${userId}-${crypto.randomBytes(4).toString('hex')}@deleted.invalid`, userId]
    );
    await connection.commit();
    await deleteFromCloudinary(user.profile_image_public_id);
    return { status: 'ok' };
  } catch (error) {
    await connection.rollback();
    throw error;
  } finally {
    connection.release();
  }
};
