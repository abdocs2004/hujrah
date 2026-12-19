import db from '../config/db.js';
import { notify } from '../services/notifyService.js';
import { getPropertyAvailability, refreshPropertyAvailability } from '../services/rentalService.js';

const today = () => new Date().toISOString().slice(0, 10);
const propertyLink = (id) => `/properties/${id}`;

const ensureOwner = async (propertyId, ownerId, connection = db) => {
  const [[property]] = await connection.query(
    'SELECT * FROM properties WHERE id = ? AND owner_id = ? AND deleted_at IS NULL',
    [propertyId, ownerId]
  );
  return property || null;
};

export const getRentalCandidates = async (req, res) => {
  try {
    const [[property]] = await db.query(
      'SELECT id FROM properties WHERE id = ? AND owner_id = ? AND deleted_at IS NULL',
      [req.params.id, req.user.id]
    );
    if (!property) return res.status(403).json({ message: 'العقار غير موجود أو لا تملكه' });
    const [students] = await db.query(
      `SELECT DISTINCT u.id, u.name, university.name AS university_name
       FROM conversations c
       JOIN users u ON u.id = CASE WHEN c.user1_id = ? THEN c.user2_id ELSE c.user1_id END
       LEFT JOIN universities university ON university.id = u.university_id
       WHERE c.property_id = ? AND ? IN (c.user1_id, c.user2_id)
         AND u.role = 'student'
       ORDER BY u.name ASC`,
      [req.user.id, req.params.id, req.user.id]
    );
    return res.json(students);
  } catch (error) {
    console.error('Error fetching rental candidates:', error instanceof Error ? error.message : 'Unknown error');
    return res.status(500).json({ message: 'تعذر جلب الطلاب المتاحين للتأجير' });
  }
};

export const getPendingRentalCount = async (req, res) => {
  try {
    const [[row]] = await db.query(
      req.user.role === 'owner'
        ? "SELECT COUNT(*) AS count FROM rentals WHERE owner_id = ? AND status = 'pending'"
        : `SELECT COUNT(*) AS count FROM rental_tenants
           JOIN rentals ON rentals.id = rental_tenants.rental_id
           WHERE rental_tenants.student_id = ? AND rental_tenants.status = 'pending' AND rentals.status = 'pending'`,
      [req.user.id]
    );
    return res.json({ count: Number(row.count) });
  } catch (error) {
    console.error('Error fetching pending rental count:', error instanceof Error ? error.message : 'Unknown error');
    return res.status(500).json({ message: 'تعذر جلب عدد طلبات الإيجار المعلقة' });
  }
};

export const ensureDates = (startDate, endDate) => {
  const currentDate = today();
  const earliest = new Date();
  earliest.setUTCHours(0, 0, 0, 0);
  earliest.setUTCDate(earliest.getUTCDate() - 30);
  const latest = new Date(`${startDate}T00:00:00Z`);
  latest.setUTCMonth(latest.getUTCMonth() + 24);
  if (startDate < earliest.toISOString().slice(0, 10)) {
    return 'تاريخ البداية لا يسبق اليوم بأكثر من 30 يوماً';
  }
  if (endDate <= startDate || new Date(`${endDate}T00:00:00Z`) > latest) {
    return 'تاريخ النهاية يجب أن يكون بعد البداية وبحد أقصى 24 شهراً';
  }
  if (startDate < '2000-01-01' || endDate < currentDate && endDate <= startDate) {
    return 'التواريخ غير صالحة';
  }
  return null;
};

const notifyStudents = async (studentIds, rentalId, propertyId) => {
  await Promise.all(studentIds.map((studentId) => notify(studentId, {
    type: 'rental_proposed',
    title: 'اقتراح إيجار جديد',
    body: 'أرسل لك مالك العقار اقتراح إيجار يحتاج إلى تأكيدك.',
    channels: ['in_app', 'email'],
    critical: true,
    eventKey: `rental_proposed:${rentalId}:${studentId}`,
    data: { link: `/rentals/${rentalId}`, propertyLink: propertyLink(propertyId) },
  })));
};

export const createRental = async (req, res) => {
  const { property_id: propertyId, student_ids: studentIds, start_date: startDate, end_date: endDate } = req.body;
  const connection = await db.getConnection();
  try {
    const dateError = ensureDates(startDate, endDate);
    if (dateError) return res.status(400).json({ message: dateError });
    await connection.beginTransaction();
    const property = await ensureOwner(propertyId, req.user.id, connection);
    if (!property) {
      await connection.rollback();
      return res.status(403).json({ message: 'العقار غير موجود أو لا تملكه' });
    }
    if (property.approval_status !== 'approved') {
      await connection.rollback();
      return res.status(400).json({ message: 'لا يمكن تأجير عقار غير معتمد' });
    }
    if (property.availability_status === 'paused' || property.availability_status === 'needs_update') {
      await connection.rollback();
      return res.status(400).json({ message: 'العقار متوقف عن استقبال الإيجارات' });
    }
    const [[lockedProperty]] = await connection.query('SELECT * FROM properties WHERE id = ? AND deleted_at IS NULL FOR UPDATE', [propertyId]);
    if (!lockedProperty) {
      await connection.rollback();
      return res.status(404).json({ message: 'العقار غير موجود' });
    }
    const availability = await getPropertyAvailability(propertyId, connection);
    if (lockedProperty.rental_type === 'whole' && studentIds.length !== 1) {
      await connection.rollback();
      return res.status(400).json({ message: 'الإيجار الكامل يتطلب اختيار طالب واحد فقط' });
    }
    const unitsUsed = lockedProperty.rental_type === 'whole' ? Number(lockedProperty.total_units) : studentIds.length;
    if (lockedProperty.rental_type !== 'whole' && studentIds.length > availability.availableUnits) {
      await connection.rollback();
      return res.status(400).json({ message: 'عدد الطلاب يتجاوز الوحدات المتاحة حالياً' });
    }
    if (unitsUsed > availability.availableUnits) {
      await connection.rollback();
      return res.status(400).json({ message: 'لا توجد وحدات كافية' });
    }
    for (const studentId of studentIds) {
      const [[student]] = await connection.query(
        `SELECT u.id FROM users u
         WHERE u.id = ? AND u.role = 'student' AND u.id <> ?`,
        [studentId, req.user.id]
      );
      if (!student) {
        await connection.rollback();
        return res.status(400).json({ message: 'أحد الطلاب غير صالح' });
      }
      const [[conversation]] = await connection.query(
        `SELECT c.id FROM conversations c
         WHERE c.property_id = ? AND ? IN (c.user1_id, c.user2_id)
         LIMIT 1`,
        [propertyId, studentId]
      );
      if (!conversation) {
        await connection.rollback();
        return res.status(400).json({ message: 'يجب أن توجد محادثة بين المالك وكل طالب على هذا العقار' });
      }
    }
    const rentalIds = [];
    for (const studentId of studentIds) {
      const [result] = await connection.query(
        `INSERT INTO rentals
         (property_id, owner_id, source, status, units_used, rent_amount, notes, start_date, end_date, expires_at)
         VALUES (?, ?, 'platform', 'pending', ?, ?, ?, ?, ?, DATE_ADD(NOW(), INTERVAL 7 DAY))`,
        [propertyId, req.user.id, lockedProperty.rental_type === 'whole' ? unitsUsed : 1,
          req.body.rent_amount ?? lockedProperty.rent, req.body.notes || null, startDate, endDate]
      );
      rentalIds.push(Number(result.insertId));
      await connection.query(
        'INSERT INTO rental_tenants (rental_id, student_id) VALUES (?, ?)',
        [result.insertId, studentId]
      );
    }
    await refreshPropertyAvailability(propertyId, connection);
    await connection.commit();
    await Promise.all(studentIds.map((studentId, index) => notifyStudents([studentId], rentalIds[index], propertyId)));
    return res.status(201).json({
      message: studentIds.length === 1 ? 'تم إرسال اقتراح الإيجار' : 'تم إرسال اقتراحات الإيجار',
      rental_ids: rentalIds,
      rental_id: rentalIds[0],
    });
  } catch (error) {
    await connection.rollback();
    console.error('Error creating rental:', error instanceof Error ? error.message : 'Unknown error');
    return res.status(500).json({ message: 'حدث خطأ أثناء إنشاء سجل الإيجار' });
  } finally {
    connection.release();
  }
};

export const respondToRental = async (req, res) => {
  const connection = await db.getConnection();
  try {
    await connection.beginTransaction();
    const [[tenant]] = await connection.query(
      `SELECT rt.id AS tenant_id, rt.status AS tenant_status, r.*, p.title AS property_title
       FROM rental_tenants rt
       JOIN rentals r ON r.id = rt.rental_id
       JOIN properties p ON p.id = r.property_id
       WHERE rt.rental_id = ? AND rt.student_id = ? FOR UPDATE`,
      [req.params.id, req.user.id]
    );
    if (!tenant) {
      await connection.rollback();
      return res.status(403).json({ message: 'لا تملك صلاحية الرد على هذا الإيجار' });
    }
    if (tenant.tenant_status !== 'pending') {
      await connection.rollback();
      return res.status(400).json({ message: 'تم الرد على هذا الطلب من قبل' });
    }
    if (tenant.tenant_status === 'pending' && tenant.expires_at && new Date(tenant.expires_at) < new Date()) {
      await connection.rollback();
      return res.status(400).json({ message: 'انتهت صلاحية طلب الإيجار' });
    }
    const accepted = req.body.accept;
    await connection.query(
      'UPDATE rental_tenants SET status = ?, responded_at = NOW() WHERE id = ?',
      [accepted ? 'accepted' : 'rejected', tenant.tenant_id]
    );
    let rentalStatus = tenant.tenant_status;
    let notificationType;
    if (!accepted) {
      rentalStatus = 'rejected';
      notificationType = 'rental_rejected';
    } else {
      const [[pending]] = await connection.query(
        "SELECT COUNT(*) AS count FROM rental_tenants WHERE rental_id = ? AND status = 'pending'",
        [req.params.id]
      );
      if (Number(pending.count) === 0) {
        rentalStatus = 'active';
        notificationType = 'rental_accepted';
      }
    }
    if (rentalStatus !== tenant.tenant_status) {
      await connection.query('UPDATE rentals SET status = ?, expires_at = NULL WHERE id = ?', [rentalStatus, req.params.id]);
      await refreshPropertyAvailability(tenant.property_id, connection);
    }
    await connection.commit();
    if (notificationType) await notify(tenant.owner_id, {
      type: notificationType || 'rental_accepted',
      title: notificationType === 'rental_rejected' ? 'تم رفض اقتراح الإيجار' : 'تم قبول اقتراح الإيجار',
      body: notificationType === 'rental_rejected' ? 'رفض أحد الطلاب اقتراح الإيجار.' : 'تم قبول اقتراح الإيجار من جميع الطلاب.',
      channels: ['in_app', 'email'],
      critical: true,
      eventKey: `${notificationType || 'rental_accepted'}:${req.params.id}`,
      data: { link: `/rentals/${req.params.id}` },
    });
    return res.json({ message: accepted ? 'تم تسجيل قبولك' : 'تم تسجيل رفضك', status: rentalStatus });
  } catch (error) {
    await connection.rollback();
    console.error('Error responding to rental:', error instanceof Error ? error.message : 'Unknown error');
    return res.status(500).json({ message: 'حدث خطأ أثناء الرد على الإيجار' });
  } finally {
    connection.release();
  }
};

export const cancelRental = async (req, res) => {
  const connection = await db.getConnection();
  try {
    await connection.beginTransaction();
    const [[rental]] = await connection.query(
      'SELECT id, property_id FROM rentals WHERE id = ? AND owner_id = ? FOR UPDATE',
      [req.params.id, req.user.id]
    );
    if (!rental) {
      await connection.rollback();
      return res.status(403).json({ message: 'لا تملك صلاحية إلغاء هذا الإيجار' });
    }
    const [[current]] = await connection.query('SELECT status FROM rentals WHERE id = ?', [rental.id]);
    if (current.status !== 'pending') {
      await connection.rollback();
      return res.status(400).json({ message: 'يمكن إلغاء الطلبات المعلقة فقط' });
    }
    await connection.query("UPDATE rentals SET status = 'cancelled', expires_at = NULL WHERE id = ?", [rental.id]);
    await refreshPropertyAvailability(rental.property_id, connection);
    await connection.commit();
    return res.json({ message: 'تم إلغاء سجل الإيجار' });
  } catch (error) {
    await connection.rollback();
    console.error('Error cancelling rental:', error instanceof Error ? error.message : 'Unknown error');
    return res.status(500).json({ message: 'حدث خطأ أثناء إلغاء الإيجار' });
  } finally {
    connection.release();
  }
};

export const createExternalRental = async (req, res) => {
  const connection = await db.getConnection();
  try {
    await connection.beginTransaction();
    const [[property]] = await connection.query(
      'SELECT * FROM properties WHERE id = ? AND owner_id = ? AND deleted_at IS NULL FOR UPDATE',
      [req.params.id, req.user.id]
    );
    if (!property) {
      await connection.rollback();
      return res.status(403).json({ message: 'العقار غير موجود أو لا تملكه' });
    }
    if (
      property.approval_status !== 'approved'
      || ['paused', 'rented', 'needs_update'].includes(property.availability_status)
    ) {
      await connection.rollback();
      return res.status(400).json({ message: 'العقار غير متاح للتأجير الخارجي' });
    }
    const availability = await getPropertyAvailability(property.id, connection);
    if (req.body.units_used > availability.availableUnits) {
      await connection.rollback();
      return res.status(400).json({ message: 'لا توجد وحدات كافية' });
    }
    const [result] = await connection.query(
      `INSERT INTO rentals (property_id, owner_id, source, status, units_used, start_date, end_date)
       VALUES (?, ?, 'external', 'active', ?, CURDATE(), ?)`,
      [property.id, req.user.id, req.body.units_used, req.body.end_date || null]
    );
    await refreshPropertyAvailability(property.id, connection);
    await connection.commit();
    return res.status(201).json({ message: 'تم تسجيل التأجير الخارجي', rental_id: result.insertId });
  } catch (error) {
    await connection.rollback();
    console.error('Error creating external rental:', error instanceof Error ? error.message : 'Unknown error');
    return res.status(500).json({ message: 'حدث خطأ أثناء تسجيل التأجير الخارجي' });
  } finally {
    connection.release();
  }
};

export const endExternalRental = async (req, res) => {
  const connection = await db.getConnection();
  try {
    await connection.beginTransaction();
    const [[rental]] = await connection.query(
      `SELECT id, property_id FROM rentals
       WHERE id = ? AND owner_id = ? AND source = 'external' AND status = 'active' FOR UPDATE`,
      [req.params.id, req.user.id]
    );
    if (!rental) {
      await connection.rollback();
      return res.status(404).json({ message: 'التأجير الخارجي غير موجود أو منتهٍ' });
    }
    await connection.query("UPDATE rentals SET status = 'ended', end_date = COALESCE(end_date, CURDATE()) WHERE id = ?", [rental.id]);
    await refreshPropertyAvailability(rental.property_id, connection);
    await connection.commit();
    return res.json({ message: 'تم إنهاء التأجير الخارجي' });
  } catch (error) {
    await connection.rollback();
    console.error('Error ending external rental:', error instanceof Error ? error.message : 'Unknown error');
    return res.status(500).json({ message: 'حدث خطأ أثناء إنهاء التأجير الخارجي' });
  } finally {
    connection.release();
  }
};

export const getMyRentals = async (req, res) => {
  try {
    const { page, limit } = req.pagination;
    const offset = (page - 1) * limit;
    const isOwner = req.user.role === 'owner';
    const tenantJoin = isOwner
      ? 'LEFT JOIN rental_tenants rt ON rt.rental_id = r.id'
      : 'JOIN rental_tenants rt ON rt.rental_id = r.id AND rt.student_id = ?';
    const where = isOwner ? 'r.owner_id = ?' : 'rt.student_id = ?';
    const rentalParams = isOwner
      ? [req.user.id, limit, offset]
      : [req.user.id, req.user.id, limit, offset];
    const [rows] = await db.query(
      `SELECT r.id, r.property_id, r.owner_id, r.source, r.status, r.units_used,
              r.review_window_ends_at, r.reviews_revealed_at,
              r.start_date, r.end_date, r.expires_at, r.created_at, r.updated_at,
              r.rent_amount, r.notes, r.ended_early_at, r.end_reason,
              (SELECT e.id FROM rental_extensions e WHERE e.rental_id = r.id AND e.status = 'pending' LIMIT 1) AS ext_id,
              (SELECT e.new_end_date FROM rental_extensions e WHERE e.rental_id = r.id AND e.status = 'pending' LIMIT 1) AS ext_new_end_date,
              (SELECT e.proposed_by FROM rental_extensions e WHERE e.rental_id = r.id AND e.status = 'pending' LIMIT 1) AS ext_proposed_by,
              p.title AS property_title, p.city AS property_city, p.address AS property_address,
              p.rental_type, p.total_units, p.image AS property_image,
              IFNULL((SELECT image_url FROM property_images
               WHERE property_id = p.id AND archived_at IS NULL ORDER BY id LIMIT 1), p.image) AS property_main_image,
              owner.name AS owner_name,
              rt.student_id, rt.status AS tenant_status,
              student.name AS student_name, student_university.name AS student_university,
              ${isOwner ? 'rt.student_id' : 'r.owner_id'} AS other_party_id,
              ${isOwner ? 'student.name' : 'owner.name'} AS other_party_name,
              ${isOwner ? 'student_university.name' : 'NULL'} AS other_party_university,
              (SELECT c.id FROM conversations c
               WHERE c.property_id = r.property_id
                 AND ((c.user1_id = r.owner_id AND c.user2_id = rt.student_id)
                   OR (c.user2_id = r.owner_id AND c.user1_id = rt.student_id))
               ORDER BY c.id DESC LIMIT 1) AS conversation_id
       FROM rentals r
       JOIN properties p ON p.id = r.property_id
       JOIN users owner ON owner.id = r.owner_id
       ${tenantJoin}
       LEFT JOIN users student ON student.id = rt.student_id
       LEFT JOIN universities student_university ON student_university.id = student.university_id
       WHERE ${where}
       ORDER BY r.created_at DESC LIMIT ? OFFSET ?`,
      rentalParams
    );
    const [[total]] = await db.query(
      `SELECT COUNT(DISTINCT r.id) AS count FROM rentals r
       ${isOwner ? '' : 'JOIN rental_tenants rt ON rt.rental_id = r.id'}
       WHERE ${where}`,
      [req.user.id]
    );
    return res.json(Object.assign(rows, {
      paginationMeta: { page, limit, total: Number(total.count), totalPages: Math.ceil(Number(total.count) / limit) },
    }));
  } catch (error) {
    console.error('Error fetching rentals:', error instanceof Error ? error.message : 'Unknown error');
    return res.status(500).json({ message: 'حدث خطأ أثناء جلب الإيجارات' });
  }
};

export const getRentalById = async (req, res) => {
  try {
    const [[rental]] = await db.query(
      `SELECT r.id, r.property_id, r.owner_id, r.source, r.status, r.units_used,
             r.review_window_ends_at, r.reviews_revealed_at,
              r.start_date, r.end_date, r.expires_at, r.created_at, r.updated_at,
              r.rent_amount, r.notes, r.ended_early_at, r.end_reason,
              (SELECT e.id FROM rental_extensions e WHERE e.rental_id = r.id AND e.status = 'pending' LIMIT 1) AS ext_id,
              (SELECT e.new_end_date FROM rental_extensions e WHERE e.rental_id = r.id AND e.status = 'pending' LIMIT 1) AS ext_new_end_date,
              (SELECT e.proposed_by FROM rental_extensions e WHERE e.rental_id = r.id AND e.status = 'pending' LIMIT 1) AS ext_proposed_by,
              p.title AS property_title, p.city AS property_city, p.address AS property_address,
              p.rental_type, p.total_units, p.image AS property_image,
              IFNULL((SELECT image_url FROM property_images
               WHERE property_id = p.id AND archived_at IS NULL ORDER BY id LIMIT 1), p.image) AS property_main_image,
              owner.name AS owner_name
       FROM rentals r
       JOIN properties p ON p.id = r.property_id
       JOIN users owner ON owner.id = r.owner_id
       WHERE r.id = ?`,
      [req.params.id]
    );
    if (!rental) return res.status(404).json({ message: 'سجل الإيجار غير موجود' });
    const isParty = Number(rental.owner_id) === Number(req.user.id);
    const [[tenant]] = await db.query(
      'SELECT id, student_id FROM rental_tenants WHERE rental_id = ? AND student_id = ?',
      [rental.id, req.user.id]
    );
    if (!isParty && req.user.role !== 'admin' && !tenant) {
      return res.status(403).json({ message: 'غير مصرح لك بعرض سجل الإيجار' });
    }
    const [tenants] = await db.query(
      `SELECT rt.student_id, rt.status, rt.responded_at,
              student.name AS student_name, university.name AS student_university
       FROM rental_tenants rt
       JOIN users student ON student.id = rt.student_id
       LEFT JOIN universities university ON university.id = student.university_id
       WHERE rt.rental_id = ?`,
      [rental.id]
    );
    const [[extension]] = await db.query(
      "SELECT id, proposed_by, new_end_date, expires_at FROM rental_extensions WHERE rental_id = ? AND status = 'pending' LIMIT 1",
      [rental.id]
    );
    const student = req.user.role === 'owner'
      ? tenants[0]
      : tenants.find((item) => Number(item.student_id) === Number(tenant?.student_id));
    let conversation = null;
    if (student) {
      const [[conversationRow]] = await db.query(
        `SELECT id FROM conversations
         WHERE property_id = ? AND user1_id = LEAST(?, ?) AND user2_id = GREATEST(?, ?)
         ORDER BY id DESC LIMIT 1`,
        [rental.property_id, rental.owner_id, student.student_id, rental.owner_id, student.student_id]
      );
      conversation = conversationRow || null;
    }
    return res.json({
      ...rental,
      other_party_id: req.user.role === 'owner' ? student?.student_id ?? null : rental.owner_id,
      other_party_name: req.user.role === 'owner' ? student?.student_name ?? null : rental.owner_name,
      other_party_university: req.user.role === 'owner' ? student?.student_university ?? null : null,
      conversation_id: conversation?.id ?? null,
      pending_extension: extension || null,
      tenants,
    });
  } catch (error) {
    console.error('Error fetching rental:', error instanceof Error ? error.message : 'Unknown error');
    return res.status(500).json({ message: 'حدث خطأ أثناء جلب سجل الإيجار' });
  }
};
