import db from '../config/db.js';
import { notify } from '../services/notifyService.js';
import { getPropertyAvailability, refreshPropertyAvailability } from '../services/rentalService.js';
import { ensureDates } from './rentalController.js';

const MAX_PENDING_REQUESTS = 5;
const fail = (res, status, message, extra = {}) => res.status(status).json({ message, ...extra });
const notice = (userId, type, title, body, link, { email = false, key } = {}) => notify(userId, {
  type, title, body, link,
  channels: email ? ['in_app', 'email'] : ['in_app'],
  critical: email,
  eventKey: key || `${type}:${userId}:${Date.now()}`,
  data: { link },
});

// ===================== طلبات الإيجار من الطالب =====================
export const createRentalRequest = async (req, res) => {
  const { property_id: propertyId, start_date: startDate, end_date: endDate, message } = req.body;
  const dateError = ensureDates(startDate, endDate);
  if (dateError) return fail(res, 400, dateError);
  const connection = await db.getConnection();
  try {
    await connection.beginTransaction();
    const [[property]] = await connection.query('SELECT * FROM properties WHERE id = ? AND deleted_at IS NULL FOR UPDATE', [propertyId]);
    if (!property || property.approval_status !== 'approved') {
      await connection.rollback();
      return fail(res, 404, 'العقار غير موجود');
    }
    if (property.availability_status !== 'available') {
      await connection.rollback();
      return fail(res, 400, 'العقار غير متاح للطلب حاليًا');
    }
    const [[student]] = await connection.query('SELECT gender, name FROM users WHERE id = ?', [req.user.id]);
    if (property.gender_policy !== 'any') {
      if (!student.gender) {
        await connection.rollback();
        return fail(res, 400, 'حدّد نوعك (ذكر/أنثى) من الإعدادات أولًا لأن هذا السكن مخصص لنوع محدد', { code: 'GENDER_REQUIRED' });
      }
      if (student.gender !== property.gender_policy) {
        await connection.rollback();
        return fail(res, 400, property.gender_policy === 'male' ? 'هذا السكن مخصص للطلاب الذكور' : 'هذا السكن مخصص للطالبات');
      }
    }
    const availability = await getPropertyAvailability(propertyId, connection);
    if (availability.availableUnits < 1) {
      await connection.rollback();
      return fail(res, 400, 'لا توجد أماكن متاحة حاليًا');
    }
    const [[existingRental]] = await connection.query(
      `SELECT r.id FROM rentals r JOIN rental_tenants rt ON rt.rental_id = r.id
       WHERE r.property_id = ? AND rt.student_id = ? AND r.status IN ('pending', 'active') LIMIT 1`,
      [propertyId, req.user.id]
    );
    if (existingRental) {
      await connection.rollback();
      return fail(res, 409, 'لديك إيجار قائم أو معلق على هذا العقار بالفعل');
    }
    const [[existingRequest]] = await connection.query(
      "SELECT id FROM rental_requests WHERE property_id = ? AND student_id = ? AND status = 'pending' LIMIT 1",
      [propertyId, req.user.id]
    );
    if (existingRequest) {
      await connection.rollback();
      return fail(res, 409, 'أرسلت طلبًا لهذا العقار بالفعل وهو قيد الانتظار');
    }
    const [[pending]] = await connection.query(
      "SELECT COUNT(*) AS count FROM rental_requests WHERE student_id = ? AND status = 'pending'",
      [req.user.id]
    );
    if (Number(pending.count) >= MAX_PENDING_REQUESTS) {
      await connection.rollback();
      return fail(res, 409, `لا يمكن أن يكون لديك أكثر من ${MAX_PENDING_REQUESTS} طلبات معلقة. ألغِ طلبًا قبل إرسال آخر`);
    }
    const [result] = await connection.query(
      `INSERT INTO rental_requests (property_id, student_id, units_requested, start_date, end_date, message, expires_at)
       VALUES (?, ?, 1, ?, ?, ?, DATE_ADD(NOW(), INTERVAL 7 DAY))`,
      [propertyId, req.user.id, startDate, endDate, message || null]
    );
    await connection.commit();
    await notice(property.owner_id, 'rental_request_received', 'طلب إيجار جديد',
      `${student.name} يريد استئجار «${property.title}».`, '/owner/requests', { email: true, key: `rental_request_received:${result.insertId}` });
    return res.status(201).json({ message: 'تم إرسال طلبك للمالك. سنخبرك فور رده', request_id: result.insertId });
  } catch (error) {
    await connection.rollback();
    console.error('createRentalRequest failed:', error instanceof Error ? error.message : error);
    return fail(res, 500, 'تعذر إرسال الطلب');
  } finally {
    connection.release();
  }
};

export const getMyRentalRequests = async (req, res) => {
  try {
    const [rows] = await db.query(
      `SELECT rr.id, rr.property_id, rr.status, rr.start_date, rr.end_date, rr.message, rr.decline_reason,
              rr.rental_id, rr.created_at, rr.expires_at, p.title AS property_title, p.city AS property_city,
              p.rent, p.rental_type, p.distance_km, owner.name AS owner_name,
              IFNULL((SELECT image_url FROM property_images WHERE property_id = p.id AND archived_at IS NULL ORDER BY id LIMIT 1), p.image) AS property_image
       FROM rental_requests rr
       JOIN properties p ON p.id = rr.property_id
       JOIN users owner ON owner.id = p.owner_id
       WHERE rr.student_id = ? ORDER BY rr.created_at DESC LIMIT 100`,
      [req.user.id]
    );
    return res.json(rows);
  } catch (error) {
    console.error('getMyRentalRequests failed:', error);
    return fail(res, 500, 'تعذر جلب طلباتك');
  }
};

export const getIncomingRentalRequests = async (req, res) => {
  try {
    const params = [req.user.id];
    let sql = `SELECT rr.id, rr.property_id, rr.student_id, rr.status, rr.start_date, rr.end_date, rr.message,
                      rr.decline_reason, rr.rental_id, rr.created_at, rr.expires_at,
                      p.title AS property_title, p.rent, p.rental_type, p.total_units,
                      student.name AS student_name, student.bio AS student_bio, student.gender AS student_gender,
                      student.profile_image AS student_image, university.name AS student_university,
                      (SELECT COUNT(*) FROM rental_reviews rv WHERE rv.reviewee_id = student.id AND rv.status = 'visible') AS student_reviews,
                      (SELECT ROUND(AVG(rv.rating), 1) FROM rental_reviews rv WHERE rv.reviewee_id = student.id AND rv.status = 'visible') AS student_rating
               FROM rental_requests rr
               JOIN properties p ON p.id = rr.property_id
               JOIN users student ON student.id = rr.student_id
               LEFT JOIN universities university ON university.id = student.university_id
               WHERE p.owner_id = ?`;
    if (['pending', 'approved', 'declined', 'cancelled', 'expired'].includes(req.query.status)) { sql += ' AND rr.status = ?'; params.push(req.query.status); }
    if (req.query.property_id) { sql += ' AND rr.property_id = ?'; params.push(Number(req.query.property_id)); }
    sql += " ORDER BY (rr.status = 'pending') DESC, rr.created_at DESC LIMIT 200";
    const [rows] = await db.query(sql, params);
    return res.json(rows);
  } catch (error) {
    console.error('getIncomingRentalRequests failed:', error);
    return fail(res, 500, 'تعذر جلب الطلبات الواردة');
  }
};

const declineOthersIfFull = async (connection, propertyId, title) => {
  const availability = await getPropertyAvailability(propertyId, connection);
  if (!availability || availability.availableUnits > 0) return [];
  const [others] = await connection.query("SELECT id, student_id FROM rental_requests WHERE property_id = ? AND status = 'pending' FOR UPDATE", [propertyId]);
  if (others.length) {
    await connection.query(
      "UPDATE rental_requests SET status = 'declined', decline_reason = 'اكتملت الأماكن المتاحة في هذا العقار', responded_at = NOW() WHERE property_id = ? AND status = 'pending'",
      [propertyId]
    );
  }
  return others.map((row) => ({ ...row, title }));
};

export const respondRentalRequest = async (req, res) => {
  const { approve, reason, rent_amount: rentAmount } = req.body;
  const connection = await db.getConnection();
  let outcome = null;
  let autoDeclined = [];
  try {
    await connection.beginTransaction();
    const [[request]] = await connection.query(
      `SELECT rr.*, p.owner_id, p.title, p.rent, p.rental_type, p.total_units, p.deleted_at, p.approval_status, p.availability_status
       FROM rental_requests rr JOIN properties p ON p.id = rr.property_id
       WHERE rr.id = ? FOR UPDATE`,
      [req.params.id]
    );
    if (!request || Number(request.owner_id) !== Number(req.user.id)) {
      await connection.rollback();
      return fail(res, 404, 'الطلب غير موجود');
    }
    if (request.status !== 'pending') {
      await connection.rollback();
      return fail(res, 400, 'تم الرد على هذا الطلب من قبل');
    }
    if (new Date(request.expires_at) < new Date()) {
      await connection.rollback();
      return fail(res, 400, 'انتهت صلاحية هذا الطلب');
    }

    if (!approve) {
      await connection.query(
        "UPDATE rental_requests SET status = 'declined', decline_reason = ?, responded_at = NOW() WHERE id = ?",
        [reason || null, request.id]
      );
      outcome = 'declined';
    } else {
      if (request.deleted_at || request.approval_status !== 'approved' || request.availability_status === 'paused' || request.availability_status === 'needs_update') {
        await connection.rollback();
        return fail(res, 400, 'العقار غير متاح للتأجير حاليًا');
      }
      await connection.query('SELECT id FROM properties WHERE id = ? FOR UPDATE', [request.property_id]);
      const availability = await getPropertyAvailability(request.property_id, connection);
      const units = request.rental_type === 'whole' ? Number(request.total_units) : 1;
      if (units > availability.availableUnits) {
        await connection.rollback();
        return fail(res, 400, 'لا توجد أماكن كافية لقبول هذا الطلب');
      }
      const [dupe] = await connection.query(
        `SELECT r.id FROM rentals r JOIN rental_tenants rt ON rt.rental_id = r.id
         WHERE r.property_id = ? AND rt.student_id = ? AND r.status IN ('pending', 'active') LIMIT 1`,
        [request.property_id, request.student_id]
      );
      if (dupe.length) {
        await connection.rollback();
        return fail(res, 409, 'هذا الطالب لديه إيجار قائم على العقار بالفعل');
      }
      const [rental] = await connection.query(
        `INSERT INTO rentals (property_id, owner_id, source, status, units_used, rent_amount, start_date, end_date)
         VALUES (?, ?, 'platform', 'active', ?, ?, ?, ?)`,
        [request.property_id, req.user.id, units, rentAmount ?? request.rent, request.start_date, request.end_date]
      );
      await connection.query(
        "INSERT INTO rental_tenants (rental_id, student_id, status, responded_at) VALUES (?, ?, 'accepted', NOW())",
        [rental.insertId, request.student_id]
      );
      await connection.query(
        "UPDATE rental_requests SET status = 'approved', rental_id = ?, responded_at = NOW() WHERE id = ?",
        [rental.insertId, request.id]
      );
      await refreshPropertyAvailability(request.property_id, connection);
      autoDeclined = await declineOthersIfFull(connection, request.property_id, request.title);
      outcome = 'approved';
    }
    await connection.commit();

    if (outcome === 'approved') {
      await notice(request.student_id, 'rental_request_approved', 'تمت الموافقة على طلبك',
        `وافق المالك على طلبك في «${request.title}». راجع تفاصيل الإيجار.`, '/rentals', { email: true, key: `rental_request_approved:${request.id}` });
    } else {
      await notice(request.student_id, 'rental_request_declined', 'تعذر قبول طلبك',
        `اعتذر المالك عن طلبك في «${request.title}»${reason ? `: ${reason}` : '.'}`, '/search', { email: true, key: `rental_request_declined:${request.id}` });
    }
    await Promise.all(autoDeclined.map((other) => notice(other.student_id, 'rental_request_declined', 'اكتمل العقار',
      `اكتملت الأماكن في «${other.title}» وتعذر قبول طلبك. جرّب عقارًا آخر قريبًا من جامعتك.`, '/search')));
    return res.json({ message: outcome === 'approved' ? 'تم قبول الطلب وإنشاء سجل الإيجار' : 'تم رفض الطلب', status: outcome });
  } catch (error) {
    await connection.rollback();
    console.error('respondRentalRequest failed:', error instanceof Error ? error.message : error);
    return fail(res, 500, 'تعذر معالجة الطلب');
  } finally {
    connection.release();
  }
};

export const cancelRentalRequest = async (req, res) => {
  try {
    const [result] = await db.query(
      "UPDATE rental_requests SET status = 'cancelled', responded_at = NOW() WHERE id = ? AND student_id = ? AND status = 'pending'",
      [req.params.id, req.user.id]
    );
    if (!result.affectedRows) return fail(res, 404, 'لا يوجد طلب معلق لإلغائه');
    return res.json({ message: 'تم إلغاء الطلب' });
  } catch (error) {
    console.error('cancelRentalRequest failed:', error);
    return fail(res, 500, 'تعذر إلغاء الطلب');
  }
};

// ===================== الإنهاء المبكر =====================
export const endRentalEarly = async (req, res) => {
  const connection = await db.getConnection();
  try {
    await connection.beginTransaction();
    const [[rental]] = await connection.query(
      `SELECT r.*, p.title FROM rentals r JOIN properties p ON p.id = r.property_id WHERE r.id = ? FOR UPDATE`,
      [req.params.id]
    );
    if (!rental) { await connection.rollback(); return fail(res, 404, 'سجل الإيجار غير موجود'); }
    const [tenants] = await connection.query("SELECT student_id FROM rental_tenants WHERE rental_id = ? AND status = 'accepted'", [rental.id]);
    const isOwner = Number(rental.owner_id) === Number(req.user.id);
    const isTenant = tenants.some((tenant) => Number(tenant.student_id) === Number(req.user.id));
    if (!isOwner && !isTenant) { await connection.rollback(); return fail(res, 403, 'غير مصرح لك بإنهاء هذا الإيجار'); }
    if (rental.source !== 'platform' || rental.status !== 'active') {
      await connection.rollback();
      return fail(res, 400, 'يمكن إنهاء الإيجارات النشطة فقط');
    }
    await connection.query(
      `UPDATE rentals SET status = 'ended', ended_early_at = NOW(), ended_by = ?, end_reason = ?,
              end_date = GREATEST(CURDATE(), start_date),
              review_window_ends_at = DATE_ADD(GREATEST(CURDATE(), start_date), INTERVAL 30 DAY)
       WHERE id = ?`,
      [req.user.id, req.body.reason, rental.id]
    );
    await connection.query("UPDATE rental_extensions SET status = 'cancelled', responded_at = NOW() WHERE rental_id = ? AND status = 'pending'", [rental.id]);
    const availability = await refreshPropertyAvailability(rental.property_id, connection, { markNeedsUpdate: true });
    await connection.commit();

    const others = [Number(rental.owner_id), ...tenants.map((tenant) => Number(tenant.student_id))].filter((id) => id !== Number(req.user.id));
    await Promise.all(others.map((userId) => notice(userId, 'rental_ended_early', 'تم إنهاء الإيجار مبكرًا',
      `أنهى الطرف الآخر إيجار «${rental.title}». السبب: ${req.body.reason}`, `/rentals/${rental.id}`, { email: true, key: `rental_ended_early:${rental.id}:${userId}` })));
    if (availability?.usedUnits === 0 && !availability.skipped) {
      await notice(rental.owner_id, 'property_needs_update', 'العقار يحتاج إلى تحديث',
        'انتهى آخر إيجار للعقار. حدّث بياناته وصوره وأعد نشره ليظهر للطلاب.', `/owner/properties/${rental.property_id}/edit`);
    }
    return res.json({ message: 'تم إنهاء الإيجار. يمكنك إضافة تقييمك بعد انتهاء المدة المحددة' });
  } catch (error) {
    await connection.rollback();
    console.error('endRentalEarly failed:', error instanceof Error ? error.message : error);
    return fail(res, 500, 'تعذر إنهاء الإيجار');
  } finally {
    connection.release();
  }
};

// ===================== التمديد / التجديد =====================
const loadRentalForParty = async (connection, rentalId, userId) => {
  const [[rental]] = await connection.query(
    `SELECT r.*, p.title FROM rentals r JOIN properties p ON p.id = r.property_id WHERE r.id = ? FOR UPDATE`,
    [rentalId]
  );
  if (!rental) return { error: [404, 'سجل الإيجار غير موجود'] };
  const [tenants] = await connection.query("SELECT student_id FROM rental_tenants WHERE rental_id = ? AND status = 'accepted'", [rental.id]);
  const isOwner = Number(rental.owner_id) === Number(userId);
  const isTenant = tenants.some((tenant) => Number(tenant.student_id) === Number(userId));
  if (!isOwner && !isTenant) return { error: [403, 'غير مصرح لك'] };
  return { rental, tenants, isOwner };
};

export const proposeExtension = async (req, res) => {
  const connection = await db.getConnection();
  try {
    await connection.beginTransaction();
    const context = await loadRentalForParty(connection, req.params.id, req.user.id);
    if (context.error) { await connection.rollback(); return fail(res, ...context.error); }
    const { rental, tenants } = context;
    if (rental.source !== 'platform' || rental.status !== 'active' || !rental.end_date) {
      await connection.rollback();
      return fail(res, 400, 'يمكن تمديد الإيجارات النشطة ذات التاريخ المحدد فقط');
    }
    const current = new Date(rental.end_date).toISOString().slice(0, 10);
    const limit = new Date(rental.start_date);
    limit.setUTCMonth(limit.getUTCMonth() + 24);
    if (req.body.new_end_date <= current) { await connection.rollback(); return fail(res, 400, 'تاريخ النهاية الجديد يجب أن يكون بعد التاريخ الحالي'); }
    if (new Date(`${req.body.new_end_date}T00:00:00Z`) > limit) { await connection.rollback(); return fail(res, 400, 'الحد الأقصى لمدة الإيجار 24 شهرًا من تاريخ البداية'); }
    const [[open]] = await connection.query("SELECT id FROM rental_extensions WHERE rental_id = ? AND status = 'pending' LIMIT 1", [rental.id]);
    if (open) { await connection.rollback(); return fail(res, 409, 'يوجد اقتراح تمديد معلق بالفعل'); }
    const [result] = await connection.query(
      "INSERT INTO rental_extensions (rental_id, proposed_by, new_end_date, expires_at) VALUES (?, ?, ?, DATE_ADD(NOW(), INTERVAL 7 DAY))",
      [rental.id, req.user.id, req.body.new_end_date]
    );
    await connection.commit();
    const recipients = context.isOwner ? tenants.map((tenant) => Number(tenant.student_id)) : [Number(rental.owner_id)];
    await Promise.all(recipients.map((userId) => notice(userId, 'rental_extension_proposed', 'اقتراح تمديد إيجار',
      `يوجد اقتراح بتمديد إيجار «${rental.title}» حتى ${req.body.new_end_date}.`, `/rentals/${rental.id}`, { email: true, key: `rental_extension_proposed:${result.insertId}:${userId}` })));
    return res.status(201).json({ message: 'تم إرسال اقتراح التمديد للطرف الآخر', extension_id: result.insertId });
  } catch (error) {
    await connection.rollback();
    console.error('proposeExtension failed:', error instanceof Error ? error.message : error);
    return fail(res, 500, 'تعذر إرسال اقتراح التمديد');
  } finally {
    connection.release();
  }
};

export const respondExtension = async (req, res) => {
  const connection = await db.getConnection();
  try {
    await connection.beginTransaction();
    const [[extension]] = await connection.query('SELECT * FROM rental_extensions WHERE id = ? FOR UPDATE', [req.params.id]);
    if (!extension) { await connection.rollback(); return fail(res, 404, 'اقتراح التمديد غير موجود'); }
    const context = await loadRentalForParty(connection, extension.rental_id, req.user.id);
    if (context.error) { await connection.rollback(); return fail(res, ...context.error); }
    if (Number(extension.proposed_by) === Number(req.user.id)) {
      if (req.body.accept) { await connection.rollback(); return fail(res, 400, 'لا يمكنك الموافقة على اقتراحك أنت'); }
    }
    const isProposer = Number(extension.proposed_by) === Number(req.user.id);
    if (extension.status !== 'pending') { await connection.rollback(); return fail(res, 400, 'تم الرد على هذا الاقتراح من قبل'); }
    if (new Date(extension.expires_at) < new Date()) { await connection.rollback(); return fail(res, 400, 'انتهت صلاحية الاقتراح'); }
    if (context.rental.status !== 'active') { await connection.rollback(); return fail(res, 400, 'الإيجار لم يعد نشطًا'); }

    const accepted = Boolean(req.body.accept);
    const status = isProposer ? 'cancelled' : accepted ? 'accepted' : 'rejected';
    await connection.query('UPDATE rental_extensions SET status = ?, responded_at = NOW() WHERE id = ?', [status, extension.id]);
    if (status === 'accepted') {
      await connection.query('UPDATE rentals SET end_date = ? WHERE id = ?', [extension.new_end_date, extension.rental_id]);
      await connection.query("DELETE FROM rental_reminders WHERE rental_id = ? AND kind = 'rental_ending_soon'", [extension.rental_id]);
    }
    await connection.commit();
    if (!isProposer) {
      await notice(extension.proposed_by, 'rental_extension_accepted',
        accepted ? 'تم قبول التمديد' : 'تم رفض التمديد',
        accepted ? `تم تمديد إيجار «${context.rental.title}».` : `رفض الطرف الآخر تمديد إيجار «${context.rental.title}».`,
        `/rentals/${extension.rental_id}`, { email: accepted, key: `rental_extension_resp:${extension.id}` });
    }
    return res.json({ message: status === 'accepted' ? 'تم تمديد الإيجار' : status === 'rejected' ? 'تم رفض التمديد' : 'تم إلغاء الاقتراح', status });
  } catch (error) {
    await connection.rollback();
    console.error('respondExtension failed:', error instanceof Error ? error.message : error);
    return fail(res, 500, 'تعذر معالجة الاقتراح');
  } finally {
    connection.release();
  }
};
