import db from '../config/db.js';
import { notify } from '../services/notifyService.js';
import { logAdminAction } from '../services/auditService.js';
import { removeProperty } from '../services/propertyService.js';
import { anonymizeUser } from '../services/userService.js';
import { clearUniversitiesCache, getUniversities, haversineKm } from '../services/geoService.js';

// ترقيم صفحات على مستوى SQL بدل تحميل كل الصفوف في الذاكرة.
const paginateQuery = async (sql, params, req, orderBy) => {
  const { page, limit } = req.pagination;
  const [[{ total }]] = await db.query(`SELECT COUNT(*) AS total FROM (${sql}) counted`, params);
  const [rows] = await db.query(`${sql} ${orderBy} LIMIT ? OFFSET ?`, [...params, limit, (page - 1) * limit]);
  return Object.assign(rows, {
    paginationMeta: { page, limit, total: Number(total), totalPages: Math.ceil(Number(total) / limit) },
  });
};

const like = (value) => `%${String(value).trim().slice(0, 100)}%`;
const info = (userId, title, body, type, link) => notify(userId, { type, title, body, link, channels: ['in_app'] });

// ==================== DASHBOARD ====================
export const getStats = async (req, res) => {
  try {
    const [[userCounts]] = await db.query(`
      SELECT COUNT(*) AS total_users, COALESCE(SUM(role = 'student'), 0) AS students,
             COALESCE(SUM(role = 'owner'), 0) AS owners, COALESCE(SUM(role = 'admin'), 0) AS admins
      FROM users WHERE deleted_at IS NULL`);
    const [[propertyCounts]] = await db.query(`
      SELECT COUNT(*) AS total_properties,
             COALESCE(SUM(approval_status = 'pending'), 0) AS pending_properties,
             COALESCE(SUM(approval_status = 'approved'), 0) AS approved_properties,
             COALESCE(SUM(approval_status = 'rejected'), 0) AS rejected_properties
      FROM properties WHERE deleted_at IS NULL`);
    const [[postCounts]] = await db.query(`
      SELECT COUNT(*) AS total_posts, COALESCE(SUM(status = 'active'), 0) AS active_posts,
             COALESCE(SUM(status = 'hidden'), 0) AS hidden_posts, COALESCE(SUM(status = 'closed'), 0) AS closed_posts
      FROM posts`);
    const [[messageCounts]] = await db.query('SELECT COUNT(*) AS total_messages FROM messages');
    const [[todayMessageCounts]] = await db.query('SELECT COUNT(*) AS today_messages FROM messages WHERE created_at >= CURRENT_DATE()');
    const [[pendingReportCounts]] = await db.query("SELECT COUNT(*) AS pending_reports FROM reports WHERE status = 'pending'");
    const [[rentalCounts]] = await db.query(`
      SELECT COALESCE(SUM(status = 'active'), 0) AS active_rentals, COALESCE(SUM(status = 'ended'), 0) AS ended_rentals,
             COALESCE(SUM(status = 'pending'), 0) AS pending_rentals
      FROM rentals`);
    const [[needsUpdate]] = await db.query("SELECT COUNT(*) AS properties_needing_update FROM properties WHERE availability_status = 'needs_update' AND deleted_at IS NULL");
    const [[oldNeedsUpdate]] = await db.query(
      "SELECT COUNT(*) AS needs_update_over_7_days FROM properties WHERE availability_status = 'needs_update' AND deleted_at IS NULL AND needs_update_at <= DATE_SUB(NOW(), INTERVAL 7 DAY)");
    const [[endingSoon]] = await db.query(
      `SELECT COUNT(*) AS ending_in_7_days FROM rentals
       WHERE source = 'platform' AND status = 'active' AND end_date >= CURDATE() AND end_date <= DATE_ADD(CURDATE(), INTERVAL 7 DAY)`);
    const [[pendingReviews]] = await db.query(
      `SELECT COUNT(*) AS pending_reviews
       FROM (
         SELECT r.id, r.owner_id AS user_id FROM rentals r
         WHERE r.source = 'platform' AND r.status = 'ended' AND r.review_window_ends_at > NOW()
           AND NOT EXISTS (SELECT 1 FROM rental_reviews rr WHERE rr.rental_id = r.id AND rr.reviewer_id = r.owner_id)
         UNION ALL
         SELECT r.id, rt.student_id AS user_id FROM rentals r
         JOIN rental_tenants rt ON rt.rental_id = r.id AND rt.status = 'accepted'
         WHERE r.source = 'platform' AND r.status = 'ended' AND r.review_window_ends_at > NOW()
           AND NOT EXISTS (SELECT 1 FROM rental_reviews rr WHERE rr.rental_id = r.id AND rr.reviewer_id = rt.student_id)
       ) pending_reviewers`
    );
    const [[verification]] = await db.query("SELECT COUNT(*) AS pending_verifications FROM users WHERE verification_requested_at IS NOT NULL AND verification_status = 'pending' AND deleted_at IS NULL");
    const [[requests]] = await db.query("SELECT COUNT(*) AS pending_rental_requests FROM rental_requests WHERE status = 'pending'");
    const [[edited]] = await db.query("SELECT COUNT(*) AS edited_waiting FROM properties WHERE approval_status = 'pending' AND edit_resubmitted_at IS NOT NULL AND deleted_at IS NULL");
    const [byUniversity] = await db.query(
      `SELECT u.id, u.name, COUNT(p.id) AS properties
       FROM universities u
       LEFT JOIN properties p ON p.university_id = u.id AND p.approval_status = 'approved' AND p.deleted_at IS NULL
       GROUP BY u.id, u.name ORDER BY u.id`);
    return res.json({
      users: userCounts,
      properties: propertyCounts,
      posts: postCounts,
      reports: pendingReportCounts,
      messages: { ...messageCounts, ...todayMessageCounts },
      rentals: { ...rentalCounts, ...needsUpdate, ...endingSoon, ...requests, ...pendingReviews, ...oldNeedsUpdate },
      moderation: { ...verification, ...edited },
      by_university: byUniversity,
    });
  } catch (error) {
    console.error('Error fetching admin stats:', error);
    return res.status(500).json({ message: 'حدث خطأ أثناء جلب إحصائيات المنصة' });
  }
};

export const getRecentActivity = async (req, res) => {
  try {
    const [recentUsers] = await db.query("SELECT id, name, role, created_at FROM users WHERE deleted_at IS NULL ORDER BY created_at DESC LIMIT 6");
    const [recentProperties] = await db.query('SELECT id, title, approval_status, created_at FROM properties WHERE deleted_at IS NULL ORDER BY created_at DESC LIMIT 6');
    return res.json({ recentUsers, recentProperties });
  } catch (error) {
    console.error('Error fetching recent activity:', error);
    return res.status(500).json({ message: 'حدث خطأ أثناء جلب النشاط الأخير' });
  }
};

export const getRentals = async (req, res) => {
  try {
    const params = [];
    let sql = `SELECT r.id, r.property_id, r.owner_id, r.source, r.status, r.units_used, r.rent_amount,
                      r.start_date, r.end_date, r.ended_early_at, r.end_reason, r.created_at,
                      p.title AS property_title, owner.name AS owner_name,
                      (SELECT GROUP_CONCAT(student.name SEPARATOR '، ') FROM rental_tenants rt
                       JOIN users student ON student.id = rt.student_id WHERE rt.rental_id = r.id) AS students
               FROM rentals r
               JOIN properties p ON p.id = r.property_id
               JOIN users owner ON owner.id = r.owner_id
               WHERE 1 = 1`;
    if (req.query.status) { sql += ' AND r.status = ?'; params.push(req.query.status); }
    return res.json(await paginateQuery(sql, params, req, 'ORDER BY created_at DESC'));
  } catch (error) {
    console.error('Error fetching admin rentals:', error instanceof Error ? error.message : 'Unknown error');
    return res.status(500).json({ message: 'تعذر جلب الإيجارات' });
  }
};

export const getEmailQueue = async (req, res) => {
  try {
    const params = [];
    let sql = `SELECT id, user_id, to_email, event_key, template, status, attempts, last_error, send_after, sent_at, created_at
               FROM email_queue WHERE 1 = 1`;
    if (req.query.status) { sql += ' AND status = ?'; params.push(req.query.status); }
    return res.json(await paginateQuery(sql, params, req, 'ORDER BY created_at DESC'));
  } catch (error) {
    console.error('Error fetching email queue:', error instanceof Error ? error.message : 'Unknown error');
    return res.status(500).json({ message: 'حدث خطأ أثناء جلب طابور الإيميلات' });
  }
};

export const getAuditLog = async (req, res) => {
  try {
    const params = [];
    let sql = `SELECT a.id, a.action, a.target_type, a.target_id, a.reason, a.meta, a.created_at, u.name AS admin_name
               FROM admin_audit_log a LEFT JOIN users u ON u.id = a.admin_id WHERE 1 = 1`;
    if (req.query.action) { sql += ' AND a.action = ?'; params.push(req.query.action); }
    if (req.query.target_type) { sql += ' AND a.target_type = ?'; params.push(req.query.target_type); }
    return res.json(await paginateQuery(sql, params, req, 'ORDER BY created_at DESC, id DESC'));
  } catch (error) {
    console.error('Error fetching audit log:', error instanceof Error ? error.message : 'Unknown error');
    return res.status(500).json({ message: 'تعذر جلب سجل الإجراءات' });
  }
};

// ==================== USERS ====================
export const getUsers = async (req, res) => {
  const { search, role, verification } = req.query;
  try {
    const params = [];
    let sql = `SELECT u.id, u.name, u.email, u.role, u.phone, university.name AS university, u.is_suspended,
                      u.suspension_reason, u.verification_status, u.verification_requested_at, u.email_verified, u.created_at
               FROM users u LEFT JOIN universities university ON university.id = u.university_id
               WHERE u.deleted_at IS NULL`;
    if (search) { sql += ' AND (u.name LIKE ? OR u.email LIKE ?)'; params.push(like(search), like(search)); }
    if (['student', 'owner', 'admin'].includes(role)) { sql += ' AND u.role = ?'; params.push(role); }
    if (verification === 'requested') sql += " AND u.verification_requested_at IS NOT NULL AND u.verification_status = 'pending'";
    if (req.query.suspended === '1') sql += ' AND u.is_suspended = 1';
    return res.json(await paginateQuery(sql, params, req, 'ORDER BY created_at DESC'));
  } catch (error) {
    console.error('Error fetching users:', error);
    return res.status(500).json({ message: 'حدث خطأ أثناء جلب المستخدمين' });
  }
};

export const getUserProfile = async (req, res) => {
  try {
    const [[user]] = await db.query(
      `SELECT u.id, u.name, u.email, u.role, u.phone, university.name AS university, u.bio, u.profile_image,
              u.is_suspended, u.suspension_reason, u.verification_status, u.verification_note,
              u.verification_requested_at, u.verified_at, u.email_verified, u.created_at
       FROM users u LEFT JOIN universities university ON university.id = u.university_id
       WHERE u.id = ? AND u.deleted_at IS NULL`,
      [req.params.id]
    );
    if (!user) return res.status(404).json({ message: 'المستخدم غير موجود' });
    const [[counts]] = await db.query(
      `SELECT (SELECT COUNT(*) FROM properties WHERE owner_id = ? AND deleted_at IS NULL) AS properties,
              (SELECT COUNT(*) FROM posts WHERE student_id = ?) AS posts,
              (SELECT COUNT(*) FROM reports WHERE reported_user_id = ?) AS reports_against,
              (SELECT COUNT(*) FROM rentals r LEFT JOIN rental_tenants rt ON rt.rental_id = r.id
                 WHERE r.owner_id = ? OR rt.student_id = ?) AS rentals`,
      [user.id, user.id, user.id, user.id, user.id]
    );
    return res.json({ ...user, ...counts });
  } catch (error) {
    console.error('Error fetching user profile:', error);
    return res.status(500).json({ message: 'حدث خطأ أثناء جلب بيانات المستخدم' });
  }
};

export const suspendUser = async (req, res) => {
  try {
    const targetId = Number(req.params.id);
    const { reason } = req.body;
    if (targetId === req.user.id) return res.status(400).json({ message: 'لا يمكنك تعليق حسابك الخاص' });
    const [[target]] = await db.query('SELECT role, is_suspended FROM users WHERE id = ? AND deleted_at IS NULL', [targetId]);
    if (!target) return res.status(404).json({ message: 'المستخدم غير موجود' });
    if (target.role === 'admin') {
      const [[activeAdmins]] = await db.query("SELECT COUNT(*) AS count FROM users WHERE role = 'admin' AND is_suspended = 0 AND id <> ?", [targetId]);
      if (Number(activeAdmins.count) === 0) return res.status(400).json({ message: 'لا يمكن تعليق آخر أدمن نشط' });
    }
    await db.query('UPDATE users SET is_suspended = 1, suspension_reason = ? WHERE id = ?', [reason, targetId]);
    await logAdminAction(req.user.id, 'suspend_user', 'user', targetId, reason);
    await notify(targetId, {
      type: 'account_suspended',
      title: 'تم تعليق الحساب',
      body: `تم تعليق حسابك من إدارة المنصة. السبب: ${reason}`,
      channels: ['in_app', 'email'],
      critical: true,
      eventKey: `account_suspended:${targetId}:${Date.now()}`,
      data: { link: '/support' },
    });
    return res.json({ message: 'تم تعليق الحساب' });
  } catch (error) {
    console.error('Error suspending user:', error);
    return res.status(500).json({ message: 'حدث خطأ أثناء تعليق الحساب' });
  }
};

export const activateUser = async (req, res) => {
  try {
    const targetId = Number(req.params.id);
    const [result] = await db.query('UPDATE users SET is_suspended = 0, suspension_reason = NULL WHERE id = ? AND deleted_at IS NULL', [targetId]);
    if (!result.affectedRows) return res.status(404).json({ message: 'المستخدم غير موجود' });
    await logAdminAction(req.user.id, 'activate_user', 'user', targetId);
    await info(targetId, 'تم تفعيل الحساب', 'تم تفعيل حسابك من إدارة المنصة.', 'account_activated', '/');
    return res.json({ message: 'تم تفعيل الحساب' });
  } catch (error) {
    console.error('Error activating user:', error);
    return res.status(500).json({ message: 'حدث خطأ أثناء تفعيل الحساب' });
  }
};

export const deleteUser = async (req, res) => {
  try {
    const targetId = Number(req.params.id);
    if (targetId === req.user.id) return res.status(400).json({ message: 'لا يمكنك حذف حسابك الخاص' });
    const [[target]] = await db.query('SELECT role FROM users WHERE id = ? AND deleted_at IS NULL', [targetId]);
    if (!target) return res.status(404).json({ message: 'المستخدم غير موجود' });
    if (target.role === 'admin') return res.status(400).json({ message: 'لا يمكن حذف حساب أدمن من هنا' });
    const result = await anonymizeUser(targetId);
    if (result.status === 'blocked') {
      return res.status(409).json({ message: 'للحساب إيجارات سارية أو معلقة. علّق الحساب بدل حذفه، أو انتظر إنهاءها' });
    }
    await logAdminAction(req.user.id, 'delete_user', 'user', targetId, req.body?.reason || null);
    return res.json({ message: 'تم حذف الحساب وإخفاء بياناته الشخصية' });
  } catch (error) {
    console.error('Error deleting user:', error);
    return res.status(500).json({ message: 'حدث خطأ أثناء حذف المستخدم' });
  }
};

// ==================== VERIFICATION ====================
export const decideVerification = async (req, res) => {
  try {
    const { decision, note } = req.body;
    const [[user]] = await db.query('SELECT id, role FROM users WHERE id = ? AND deleted_at IS NULL', [req.params.id]);
    if (!user) return res.status(404).json({ message: 'المستخدم غير موجود' });
    await db.query(
      `UPDATE users SET verification_status = ?, verification_note = ?, verified_at = ?, verification_requested_at = NULL WHERE id = ?`,
      [decision, note || null, decision === 'verified' ? new Date() : null, user.id]
    );
    await logAdminAction(req.user.id, `verification_${decision}`, 'user', user.id, note || null);
    if (decision === 'verified') {
      await info(user.id, 'تم توثيق حسابك', 'أصبح حسابك موثقًا وستظهر شارة «مالك موثّق» على إعلاناتك.', 'verification_approved', '/settings');
    } else if (decision === 'rejected') {
      await info(user.id, 'تعذر توثيق حسابك', `${note || 'لم نتمكن من التحقق من البيانات'}. يمكنك إرسال طلب جديد بمعلومات أوضح.`, 'verification_rejected', '/settings');
    }
    return res.json({ message: 'تم حفظ قرار التوثيق' });
  } catch (error) {
    console.error('Error deciding verification:', error);
    return res.status(500).json({ message: 'حدث خطأ أثناء حفظ قرار التوثيق' });
  }
};

// ==================== PROPERTIES ====================
export const getAllProperties = async (req, res) => {
  try {
    const params = [];
    let sql = `SELECT p.id, p.title, p.city, p.address, p.rent, p.rental_type, p.total_units, p.approval_status,
                      p.availability_status, p.rejection_reason, p.republish_count, p.created_at,
                      p.edit_resubmitted_at, p.distance_km, p.owner_id,
                      university.name AS university_name, u.name AS owner_name, u.email AS owner_email,
                      (u.verification_status = 'verified') AS owner_verified,
                      (p.republish_count > 0) AS is_republish,
                      IF(p.republish_count > 0, 'republish', 'initial') AS republish_source,
                      (p.edit_resubmitted_at IS NOT NULL AND p.approval_status = 'pending') AS is_edit,
                      (SELECT COUNT(*) FROM property_images pi WHERE pi.property_id = p.id AND pi.archived_at IS NULL) AS image_count,
                      IFNULL((SELECT image_url FROM property_images WHERE property_id = p.id AND archived_at IS NULL ORDER BY id LIMIT 1), p.image) AS main_image
               FROM properties p
               JOIN users u ON p.owner_id = u.id
               LEFT JOIN universities university ON university.id = p.university_id
               WHERE p.deleted_at IS NULL`;
    if (['pending', 'approved', 'rejected'].includes(req.query.status)) { sql += ' AND p.approval_status = ?'; params.push(req.query.status); }
    if (req.query.search) { sql += ' AND (p.title LIKE ? OR u.name LIKE ? OR p.address LIKE ?)'; params.push(like(req.query.search), like(req.query.search), like(req.query.search)); }
    const data = await paginateQuery(sql, params, req, 'ORDER BY (approval_status = \'pending\') DESC, created_at DESC');
    return res.json(data);
  } catch (error) {
    console.error('Error fetching properties for admin:', error);
    return res.status(500).json({ message: 'حدث خطأ أثناء جلب العقارات' });
  }
};

export const getAdminPropertyDetails = async (req, res) => {
  try {
    const [[property]] = await db.query(
      `SELECT p.*, u.name AS owner_name, u.email AS owner_email, u.phone AS owner_phone,
              (u.verification_status = 'verified') AS owner_verified, university.name AS university_name,
              (p.republish_count > 0) AS is_republish,
              IF(p.republish_count > 0, 'republish', 'initial') AS republish_source,
              (p.edit_resubmitted_at IS NOT NULL AND p.approval_status = 'pending') AS is_edit
       FROM properties p JOIN users u ON u.id = p.owner_id
       LEFT JOIN universities university ON university.id = p.university_id
       WHERE p.id = ?`,
      [req.params.id]
    );
    if (!property) return res.status(404).json({ message: 'العقار غير موجود' });
    const [images] = await db.query(
      `SELECT id, image_url, image_hash, archived_at FROM property_images WHERE property_id = ? ORDER BY (archived_at IS NOT NULL), id`,
      [property.id]
    );
    let snapshot = property.republish_snapshot;
    if (typeof snapshot === 'string') snapshot = JSON.parse(snapshot);
    const { rent, description, rooms, bathrooms, size, features, rental_type: rentalType, total_units: totalUnits } = property;
    return res.json({
      ...property,
      owner_verified: Boolean(property.owner_verified),
      republish_snapshot: snapshot || null,
      current_data: { rent, description, rooms, bathrooms, size, features, rental_type: rentalType, total_units: totalUnits },
      current_images: images.filter((image) => image.archived_at === null),
      archived_images: images.filter((image) => image.archived_at !== null),
    });
  } catch (error) {
    console.error('Error fetching admin property details:', error instanceof Error ? error.message : 'Unknown error');
    return res.status(500).json({ message: 'حدث خطأ أثناء جلب تفاصيل العقار' });
  }
};

export const approveProperty = async (req, res) => {
  const connection = await db.getConnection();
  try {
    await connection.beginTransaction();
    const [[property]] = await connection.query(
      'SELECT id, owner_id, title, approval_status, republish_count, latitude FROM properties WHERE id = ? AND deleted_at IS NULL FOR UPDATE',
      [req.params.id]
    );
    if (!property) { await connection.rollback(); return res.status(404).json({ message: 'العقار غير موجود' }); }
    const [[imageCount]] = await connection.query('SELECT COUNT(*) AS image_count FROM property_images WHERE property_id = ? AND archived_at IS NULL', [req.params.id]);
    if (Number(imageCount.image_count) < 3) {
      await connection.rollback();
      return res.status(400).json({ message: 'لا يمكن اعتماد العقار قبل إضافة 3 صور على الأقل' });
    }
    await connection.query(
      `UPDATE properties SET approval_status = 'approved', rejection_reason = NULL, edit_resubmitted_at = NULL,
         availability_status = CASE WHEN republish_count > 0 AND availability_status = 'needs_update' THEN 'available' ELSE availability_status END,
         needs_update_at = CASE WHEN republish_count > 0 AND availability_status = 'needs_update' THEN NULL ELSE needs_update_at END
       WHERE id = ?`,
      [req.params.id]
    );
    await connection.commit();
    await logAdminAction(req.user.id, 'approve_property', 'property', property.id);
    await notify(property.owner_id, {
      type: 'property_approved',
      title: 'تمت الموافقة على عقارك',
      body: `تمت الموافقة على عقارك «${property.title}» وهو الآن ظاهر للطلاب.`,
      channels: ['in_app', 'email'],
      critical: true,
      eventKey: `property_approved:${req.params.id}:${property.republish_count}:${Date.now()}`,
      data: { propertyTitle: property.title, link: `/properties/${req.params.id}` },
    });
    return res.json({ message: 'تمت الموافقة على العقار' });
  } catch (error) {
    await connection.rollback();
    console.error('Error approving property:', error);
    return res.status(500).json({ message: 'حدث خطأ أثناء الموافقة على العقار' });
  } finally {
    connection.release();
  }
};

export const rejectProperty = async (req, res) => {
  const reason = req.body.reason;
  try {
    const [[property]] = await db.query('SELECT owner_id, title, republish_count FROM properties WHERE id = ? AND deleted_at IS NULL', [req.params.id]);
    if (!property) return res.status(404).json({ message: 'العقار غير موجود' });
    await db.query("UPDATE properties SET approval_status = 'rejected', rejection_reason = ? WHERE id = ?", [reason, req.params.id]);
    await logAdminAction(req.user.id, 'reject_property', 'property', Number(req.params.id), reason);
    await notify(property.owner_id, {
      type: 'property_rejected',
      title: 'تم رفض عقارك',
      body: `تم رفض عقارك «${property.title}». السبب: ${reason}`,
      channels: ['in_app', 'email'],
      critical: true,
      eventKey: `property_rejected:${req.params.id}:${property.republish_count}:${Date.now()}`,
      data: { propertyTitle: property.title, link: '/owner/properties' },
    });
    return res.json({ message: 'تم رفض العقار' });
  } catch (error) {
    console.error('Error rejecting property:', error);
    return res.status(500).json({ message: 'حدث خطأ أثناء رفض العقار' });
  }
};

export const adminDeleteProperty = async (req, res) => {
  try {
    const [[property]] = await db.query('SELECT owner_id, title FROM properties WHERE id = ? AND deleted_at IS NULL', [req.params.id]);
    if (!property) return res.status(404).json({ message: 'العقار غير موجود' });
    const result = await removeProperty(req.params.id, { force: true });
    if (result.status !== 'ok') return res.status(404).json({ message: 'العقار غير موجود' });
    await logAdminAction(req.user.id, 'delete_property', 'property', Number(req.params.id), req.body.reason, { mode: result.mode });
    await info(property.owner_id, 'تم حذف عقارك', `حذفت إدارة المنصة عقارك «${property.title}». السبب: ${req.body.reason}`, 'property_removed', '/owner/properties');
    return res.json({ message: 'تم حذف العقار', mode: result.mode });
  } catch (error) {
    console.error('Error deleting property (admin):', error);
    return res.status(500).json({ message: 'حدث خطأ أثناء حذف العقار' });
  }
};

// ==================== POSTS ====================
export const getAllPosts = async (req, res) => {
  try {
    const params = [];
    let sql = `SELECT po.id, po.student_id, po.post_type, po.status, po.city, po.budget, po.group_size, po.spots_available,
                      po.description, po.created_at, u.name AS student_name, university.name AS university
               FROM posts po JOIN users u ON po.student_id = u.id
               LEFT JOIN universities university ON university.id = po.university_id
               WHERE 1 = 1`;
    if (['active', 'closed', 'hidden'].includes(req.query.status)) { sql += ' AND po.status = ?'; params.push(req.query.status); }
    if (req.query.search) { sql += ' AND (u.name LIKE ? OR po.description LIKE ?)'; params.push(like(req.query.search), like(req.query.search)); }
    return res.json(await paginateQuery(sql, params, req, 'ORDER BY created_at DESC'));
  } catch (error) {
    console.error('Error fetching posts for admin:', error);
    return res.status(500).json({ message: 'حدث خطأ أثناء جلب المنشورات' });
  }
};

export const adminDeletePost = async (req, res) => {
  try {
    const [[post]] = await db.query('SELECT student_id FROM posts WHERE id = ?', [req.params.id]);
    if (!post) return res.status(404).json({ message: 'المنشور غير موجود' });
    await db.query('DELETE FROM posts WHERE id = ?', [req.params.id]);
    await logAdminAction(req.user.id, 'delete_post', 'post', Number(req.params.id), req.body.reason);
    await info(post.student_id, 'تم حذف منشورك', `حذفت الإدارة أحد منشوراتك. السبب: ${req.body.reason}`, 'post_removed', '/community');
    return res.json({ message: 'تم حذف المنشور' });
  } catch (error) {
    console.error('Error deleting post (admin):', error);
    return res.status(500).json({ message: 'حدث خطأ أثناء حذف المنشور' });
  }
};

export const hidePost = async (req, res) => {
  try {
    const [[post]] = await db.query('SELECT student_id FROM posts WHERE id = ?', [req.params.id]);
    if (!post) return res.status(404).json({ message: 'المنشور غير موجود' });
    await db.query("UPDATE posts SET status = 'hidden' WHERE id = ?", [req.params.id]);
    await logAdminAction(req.user.id, 'hide_post', 'post', Number(req.params.id), req.body.reason);
    await info(post.student_id, 'تم إخفاء منشورك', `أخفت الإدارة منشورك. السبب: ${req.body.reason}. للاعتراض تواصل مع الدعم.`, 'post_hidden', '/support');
    return res.json({ message: 'تم إخفاء المنشور' });
  } catch (error) {
    console.error('Error hiding post:', error);
    return res.status(500).json({ message: 'حدث خطأ أثناء إخفاء المنشور' });
  }
};

export const showPost = async (req, res) => {
  try {
    const [[post]] = await db.query('SELECT student_id FROM posts WHERE id = ?', [req.params.id]);
    if (!post) return res.status(404).json({ message: 'المنشور غير موجود' });
    await db.query("UPDATE posts SET status = 'active' WHERE id = ?", [req.params.id]);
    await logAdminAction(req.user.id, 'show_post', 'post', Number(req.params.id));
    await info(post.student_id, 'تم إظهار منشورك', 'أعادت الإدارة إظهار منشورك في المجتمع.', 'post_shown', '/community');
    return res.json({ message: 'تم إظهار المنشور' });
  } catch (error) {
    console.error('Error showing post:', error);
    return res.status(500).json({ message: 'حدث خطأ أثناء إظهار المنشور' });
  }
};

// ==================== CONVERSATION MONITORING ====================
// قراءة المحادثات إجراء استثنائي: يتطلب سببًا ويُسجَّل في سجل الإجراءات.
export const getAllConversations = async (req, res) => {
  try {
    const params = [];
    let sql = `SELECT c.id, c.created_at, u1.name AS user1_name, u2.name AS user2_name, p.title AS property_title,
                      (SELECT COUNT(*) FROM messages m WHERE m.conversation_id = c.id) AS message_count
               FROM conversations c
               JOIN users u1 ON c.user1_id = u1.id
               JOIN users u2 ON c.user2_id = u2.id
               LEFT JOIN properties p ON c.property_id = p.id
               WHERE 1 = 1`;
    if (req.query.search) { sql += ' AND (u1.name LIKE ? OR u2.name LIKE ?)'; params.push(like(req.query.search), like(req.query.search)); }
    return res.json(await paginateQuery(sql, params, req, 'ORDER BY created_at DESC'));
  } catch (error) {
    console.error('Error fetching conversations for admin:', error);
    return res.status(500).json({ message: 'حدث خطأ أثناء جلب المحادثات' });
  }
};

export const getConversationMessages = async (req, res) => {
  try {
    const [[conversation]] = await db.query('SELECT id FROM conversations WHERE id = ?', [req.params.id]);
    if (!conversation) return res.status(404).json({ message: 'المحادثة غير موجودة' });
    const [rows] = await db.query(
      `SELECT m.id, m.sender_id, m.message, m.created_at, u.name AS sender_name
       FROM messages m JOIN users u ON m.sender_id = u.id
       WHERE m.conversation_id = ? ORDER BY m.created_at ASC LIMIT 500`,
      [req.params.id]
    );
    await logAdminAction(req.user.id, 'read_conversation', 'conversation', Number(req.params.id), req.query.reason);
    return res.json(rows);
  } catch (error) {
    console.error('Error fetching conversation messages for admin:', error);
    return res.status(500).json({ message: 'حدث خطأ أثناء جلب الرسائل' });
  }
};

// ==================== UNIVERSITIES ====================
export const getAdminUniversities = async (req, res) => {
  try {
    const [rows] = await db.query(
      `SELECT u.id, u.name, u.slug, u.city, u.latitude, u.longitude,
              (SELECT COUNT(*) FROM properties p WHERE p.university_id = u.id AND p.deleted_at IS NULL) AS properties
       FROM universities u ORDER BY u.id`
    );
    return res.json(rows.map((row) => ({ ...row, latitude: row.latitude === null ? null : Number(row.latitude), longitude: row.longitude === null ? null : Number(row.longitude) })));
  } catch (error) {
    console.error('Error fetching universities:', error);
    return res.status(500).json({ message: 'تعذر جلب الجامعات' });
  }
};

export const updateUniversity = async (req, res) => {
  try {
    const { name, city, latitude, longitude } = req.body;
    if ((latitude === undefined) !== (longitude === undefined)) {
      return res.status(400).json({ message: 'أرسل خط العرض وخط الطول معًا' });
    }
    const updates = [];
    const params = [];
    if (name !== undefined) { updates.push('name = ?'); params.push(name); }
    if (city !== undefined) { updates.push('city = ?'); params.push(city); }
    if (latitude !== undefined) { updates.push('latitude = ?', 'longitude = ?'); params.push(latitude, longitude); }
    if (!updates.length) return res.status(400).json({ message: 'لا توجد بيانات للتحديث' });
    params.push(req.params.id);
    const [result] = await db.query(`UPDATE universities SET ${updates.join(', ')} WHERE id = ?`, params);
    if (!result.affectedRows) return res.status(404).json({ message: 'الجامعة غير موجودة' });
    clearUniversitiesCache();
    // إعادة حساب المسافات المخزنة للعقارات التابعة
    if (latitude !== undefined) {
      const universities = await getUniversities();
      const [properties] = await db.query('SELECT id, latitude, longitude FROM properties WHERE latitude IS NOT NULL AND deleted_at IS NULL');
      for (const property of properties) {
        const nearest = universities
          .filter((item) => item.latitude !== null)
          .map((item) => ({ id: item.id, d: haversineKm(Number(property.latitude), Number(property.longitude), item.latitude, item.longitude) }))
          .sort((a, b) => a.d - b.d)[0];
        if (nearest) await db.query('UPDATE properties SET university_id = ?, distance_km = ? WHERE id = ?', [nearest.id, Math.round(nearest.d * 100) / 100, property.id]);
      }
    }
    await logAdminAction(req.user.id, 'update_university', 'university', Number(req.params.id), null, req.body);
    return res.json({ message: 'تم تحديث بيانات الجامعة' });
  } catch (error) {
    console.error('Error updating university:', error);
    return res.status(500).json({ message: 'تعذر تحديث الجامعة' });
  }
};
