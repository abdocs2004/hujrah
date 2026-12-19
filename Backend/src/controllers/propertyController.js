import db from '../config/db.js';
import { uploadBufferToCloudinary, deleteFromCloudinary } from '../config/cloudinary.js';
import { imageUpload, verifyUploadedImagesMagicBytes } from '../middleware/uploadMiddleware.js';
import { createHash } from 'node:crypto';
import {
  distancesToUniversities,
  getUniversities,
  haversineSql,
  resolveLocation,
  MAX_UNIVERSITY_DISTANCE_KM,
} from '../services/geoService.js';
import { AVAILABLE_UNITS_SQL, removeProperty } from '../services/propertyService.js';

const MIN_PROPERTY_IMAGES = 3;
const MAX_PROPERTY_IMAGES = 8;
const PUBLIC_CONDITION = `p.approval_status = 'approved' AND p.availability_status = 'available' AND ${AVAILABLE_UNITS_SQL} > 0`;
const HEAVY_FIELDS = ['title', 'description', 'city', 'address'];

const reviewSummaryJoin = `
    LEFT JOIN (
      SELECT property_reviews.property_id,
             ROUND(SUM(property_reviews.rating_sum) / NULLIF(SUM(property_reviews.review_count), 0), 1) AS average_rating,
             SUM(property_reviews.review_count) AS review_count
      FROM (
        SELECT property_id, SUM(rating) AS rating_sum, COUNT(*) AS review_count
        FROM reviews
        GROUP BY property_id
        UNION ALL
        SELECT rental.property_id, SUM(review.rating) AS rating_sum, COUNT(*) AS review_count
        FROM rental_reviews review
        JOIN rentals rental ON rental.id = review.rental_id
        WHERE review.status = 'visible' AND review.direction = 'student_to_owner'
        GROUP BY rental.property_id
      ) property_reviews
      GROUP BY property_reviews.property_id
    ) review_summary ON review_summary.property_id = p.id
`;

const parseFeatures = (features) => {
  if (!features) return [];
  if (Array.isArray(features)) return features;
  try {
    const parsed = JSON.parse(features);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
};

const number = (value) => {
  if (value === undefined || value === null || String(value).trim() === '') return null;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : null;
};

const SORTS = {
  price_asc: 'p.rent ASC',
  price_desc: 'p.rent DESC',
  area_asc: 'p.size ASC',
  area_desc: 'p.size DESC',
  rooms_asc: 'p.rooms ASC',
  rooms_desc: 'p.rooms DESC',
  newest: 'p.created_at DESC',
  oldest: 'p.created_at ASC',
};

const getPropertyImages = async (propertyId) => {
  const [imageRows] = await db.query(
    'SELECT image_url FROM property_images WHERE property_id = ? AND archived_at IS NULL ORDER BY id ASC',
    [propertyId]
  );
  return imageRows.map((row) => row.image_url);
};

const getPropertyImageRows = async (propertyId) => {
  const [rows] = await db.query(
    'SELECT id, image_url, public_id, image_hash FROM property_images WHERE property_id = ? AND archived_at IS NULL ORDER BY id ASC',
    [propertyId]
  );
  return rows;
};

const getCurrentRentalsByProperty = async (propertyIds) => {
  if (propertyIds.length === 0) return {};
  const [rows] = await db.query(
    `SELECT r.id, r.property_id, r.source, r.status, r.units_used, r.start_date, r.end_date,
            rt.student_id, u.name AS student_name, university.name AS student_university
     FROM rentals r
     LEFT JOIN rental_tenants rt ON rt.rental_id = r.id
     LEFT JOIN users u ON u.id = rt.student_id
     LEFT JOIN universities university ON university.id = u.university_id
     WHERE r.property_id IN (?) AND r.status IN ('pending', 'active')
     ORDER BY r.start_date ASC, r.id ASC`,
    [propertyIds]
  );
  return rows.reduce((grouped, rental) => {
    if (!grouped[rental.property_id]) grouped[rental.property_id] = [];
    grouped[rental.property_id].push(rental);
    return grouped;
  }, {});
};

const stripContact = (property) => {
  const { owner_email: _email, owner_phone: _phone, ...rest } = property;
  return rest;
};

// ===== البحث =====
export const getProperties = async (req, res) => {
  try {
    const q = req.query;
    const user = req.user;
    const where = ['p.deleted_at IS NULL'];
    const whereParams = [];
    const selectParams = [];
    const orderParams = [];
    let distanceSelect = 'NULL';

    if (user?.role === 'admin') {
      // الأدمن يستعرض كل شيء
    } else if (user?.role === 'owner') {
      where.push(`(p.owner_id = ? OR (${PUBLIC_CONDITION}))`);
      whereParams.push(user.id);
    } else {
      where.push(`(${PUBLIC_CONDITION})`);
    }
    if (user?.role === 'student') {
      where.push(`NOT EXISTS (
        SELECT 1 FROM rentals r JOIN rental_tenants rt ON rt.rental_id = r.id
        WHERE r.property_id = p.id AND r.status IN ('pending', 'active') AND rt.student_id = ?)`);
      whereParams.push(user.id);
    }

    const universityId = number(q.university_id);
    let selectedUniversity = null;
    if (universityId) {
      selectedUniversity = (await getUniversities()).find((item) => item.id === universityId) || null;
      const radius = Math.min(Math.max(number(q.max_distance_km) ?? MAX_UNIVERSITY_DISTANCE_KM, 0.5), 50);
      if (selectedUniversity?.latitude !== null && selectedUniversity?.latitude !== undefined) {
        const dist = haversineSql('p.latitude', 'p.longitude', selectedUniversity.latitude, selectedUniversity.longitude);
        distanceSelect = `CASE WHEN p.latitude IS NULL THEN NULL ELSE ROUND(${dist.sql}, 2) END`;
        selectParams.push(...dist.params);
        where.push(`((p.latitude IS NOT NULL AND ${dist.sql} <= ?) OR (p.latitude IS NULL AND p.university_id = ?))`);
        whereParams.push(...dist.params, radius, universityId);
        if (q.sort === 'distance') {
          orderParams.push(...dist.params);
        }
      } else {
        where.push('p.university_id = ?');
        whereParams.push(universityId);
      }
    }

    const city = typeof q.city === 'string' ? q.city.trim() : '';
    if (city) { where.push('p.city LIKE ?'); whereParams.push(`%${city}%`); }
    const minRent = number(q.min_rent); if (minRent !== null) { where.push('p.rent >= ?'); whereParams.push(minRent); }
    const maxRent = number(q.max_rent); if (maxRent !== null) { where.push('p.rent <= ?'); whereParams.push(maxRent); }
    const rooms = number(q.rooms); if (rooms) { where.push('p.rooms >= ?'); whereParams.push(rooms); }
    const bathrooms = number(q.bathrooms); if (bathrooms) { where.push('p.bathrooms >= ?'); whereParams.push(bathrooms); }
    const minArea = number(q.min_area); if (minArea !== null) { where.push('p.size >= ?'); whereParams.push(minArea); }
    const maxArea = number(q.max_area); if (maxArea !== null) { where.push('p.size <= ?'); whereParams.push(maxArea); }
    if (['whole', 'per_room', 'per_bed'].includes(q.rental_type)) { where.push('p.rental_type = ?'); whereParams.push(q.rental_type); }
    if (['male', 'female'].includes(q.gender)) { where.push("p.gender_policy IN ('any', ?)"); whereParams.push(q.gender); }
    if (q.verified_owner === '1' || q.verified_owner === 'true') where.push("u.verification_status = 'verified'");
    const search = typeof q.search === 'string' ? q.search.trim().slice(0, 100) : '';
    if (search) {
      where.push('(p.title LIKE ? OR p.description LIKE ? OR p.city LIKE ? OR p.address LIKE ? OR university.name LIKE ?)');
      const pattern = `%${search}%`;
      whereParams.push(pattern, pattern, pattern, pattern, pattern);
    }

    let orderBy = 'p.created_at DESC';
    if (q.sort === 'distance') {
      orderBy = selectedUniversity?.latitude !== null && selectedUniversity?.latitude !== undefined
        ? `(p.latitude IS NULL) ASC, ${haversineSql('p.latitude', 'p.longitude', selectedUniversity.latitude, selectedUniversity.longitude).sql} ASC`
        : '(p.distance_km IS NULL) ASC, p.distance_km ASC';
    } else if (SORTS[q.sort]) {
      orderBy = SORTS[q.sort];
    }

    const page = Math.max(parseInt(q.page, 10) || 1, 1);
    const limit = Math.min(Math.max(parseInt(q.limit, 10) || 12, 1), 50);
    const from = `FROM properties p
      JOIN users u ON p.owner_id = u.id
      LEFT JOIN universities university ON university.id = p.university_id`;
    const whereSql = `WHERE ${where.join(' AND ')}`;

    const [[{ total }]] = await db.query(`SELECT COUNT(*) AS total ${from} ${whereSql}`, whereParams);
    const [rows] = await db.query(
      `SELECT p.*, university.name AS university_name, u.name AS owner_name,
              (u.verification_status = 'verified') AS owner_verified,
              ${distanceSelect} AS uni_distance_km,
              IFNULL(review_summary.average_rating, 0) AS average_rating,
              IFNULL(review_summary.review_count, 0) AS review_count,
              ${AVAILABLE_UNITS_SQL} AS available_units,
              IFNULL((SELECT image_url FROM property_images WHERE property_id = p.id AND archived_at IS NULL ORDER BY id LIMIT 1), p.image) AS main_image
       ${from}
       ${reviewSummaryJoin}
       ${whereSql}
       ORDER BY ${orderBy}
       LIMIT ? OFFSET ?`,
      [...selectParams, ...whereParams, ...orderParams, limit, (page - 1) * limit]
    );

    let favoriteIds = new Set();
    if (user && rows.length && ['student', 'admin'].includes(user.role)) {
      const [favorites] = await db.query(
        'SELECT property_id FROM favorites WHERE user_id = ? AND property_id IN (?)',
        [user.id, rows.map((row) => row.id)]
      );
      favoriteIds = new Set(favorites.map((row) => row.property_id));
    }

    const data = rows.map(({ uni_distance_km: uniDistance, ...row }) => ({
      ...row,
      owner_verified: Boolean(row.owner_verified),
      features: parseFeatures(row.features),
      latitude: row.latitude === null ? null : Number(row.latitude),
      longitude: row.longitude === null ? null : Number(row.longitude),
      distance_km: uniDistance !== null && uniDistance !== undefined ? Number(uniDistance) : (row.distance_km === null ? null : Number(row.distance_km)),
      distance_university: selectedUniversity?.name || row.university_name || null,
      is_favorite: favoriteIds.has(row.id),
    }));
    return res.json(Object.assign(data, {
      paginationMeta: { page, limit, total: Number(total), totalPages: Math.ceil(Number(total) / limit) },
    }));
  } catch (error) {
    console.error('Error fetching properties:', error);
    return res.status(500).json({ message: 'حدث خطأ أثناء جلب العقارات' });
  }
};

// ===== تفاصيل عقار =====
export const getPropertyById = async (req, res) => {
  const { id } = req.params;
  try {
    const [rows] = await db.query(
      `SELECT p.*, university.name AS university_name,
              u.name AS owner_name, u.email AS owner_email, u.phone AS owner_phone,
              u.created_at AS owner_joined_at, (u.verification_status = 'verified') AS owner_verified,
              IFNULL(review_summary.average_rating, 0) AS average_rating,
              IFNULL(review_summary.review_count, 0) AS review_count
       FROM properties p
       JOIN users u ON p.owner_id = u.id
       LEFT JOIN universities university ON university.id = p.university_id
       ${reviewSummaryJoin}
       WHERE p.id = ? AND p.deleted_at IS NULL`,
      [id]
    );
    if (rows.length === 0) return res.status(404).json({ message: 'العقار غير موجود' });

    const property = rows[0];
    const isOwner = req.user && req.user.id === property.owner_id;
    const isAdmin = req.user && req.user.role === 'admin';
    let myRental = null;
    let myRequest = null;
    if (req.user?.role === 'student') {
      const [[rental]] = await db.query(
        `SELECT r.id, r.status, rt.status AS tenant_status
         FROM rentals r JOIN rental_tenants rt ON rt.rental_id = r.id
         WHERE r.property_id = ? AND rt.student_id = ? AND r.status IN ('pending', 'active')
           AND rt.status IN ('pending', 'accepted')
         ORDER BY r.created_at DESC LIMIT 1`,
        [id, req.user.id]
      );
      myRental = rental || null;
      const [[request]] = await db.query(
        "SELECT id, status, start_date, end_date, units_requested FROM rental_requests WHERE property_id = ? AND student_id = ? AND status = 'pending' LIMIT 1",
        [id, req.user.id]
      );
      myRequest = request || null;
    }
    const [[availability]] = await db.query(
      `SELECT p.total_units - IFNULL(SUM(CASE WHEN r.status IN ('pending', 'active') THEN r.units_used ELSE 0 END), 0) AS available_units
       FROM properties p LEFT JOIN rentals r ON r.property_id = p.id WHERE p.id = ? GROUP BY p.id`,
      [property.id]
    );
    property.available_units = Number(availability?.available_units || 0);
    property.my_rental = myRental;
    property.my_request = myRequest;

    const publiclyRented = property.approval_status === 'approved' && property.availability_status === 'rented';
    const hiddenRented = publiclyRented && !isOwner && !isAdmin && !myRental;
    if ((property.approval_status !== 'approved'
      || (property.availability_status !== 'available' && !publiclyRented && !myRental)
      || (property.available_units <= 0 && !publiclyRented && !myRental))
      && !isOwner && !isAdmin) {
      return res.status(404).json({ message: 'العقار غير موجود' });
    }
    if (isOwner) {
      const currentRentals = await getCurrentRentalsByProperty([property.id]);
      property.current_rentals = currentRentals[property.id] || [];
    }

    const images = await getPropertyImages(property.id);
    property.images = images.length > 0 ? images : property.image ? [property.image] : [];
    if (isOwner || isAdmin) {
      property.image_rows = (await getPropertyImageRows(property.id)).map((row) => ({ id: row.id, image_url: row.image_url }));
    }
    property.main_image = property.images[0] || null;
    property.features = parseFeatures(property.features);
    property.owner_verified = Boolean(property.owner_verified);
    property.latitude = property.latitude === null ? null : Number(property.latitude);
    property.longitude = property.longitude === null ? null : Number(property.longitude);
    property.distance_km = property.distance_km === null ? null : Number(property.distance_km);
    property.nearby_universities = property.latitude !== null
      ? await distancesToUniversities(property.latitude, property.longitude)
      : [];

    if (req.user && ['student', 'admin'].includes(req.user.role)) {
      const [[favorite]] = await db.query('SELECT id FROM favorites WHERE user_id = ? AND property_id = ? LIMIT 1', [req.user.id, property.id]);
      property.is_favorite = Boolean(favorite);
    }
    // بيانات التواصل لا تظهر إلا لحساب موثق البريد (أو المالك/الأدمن)
    const canSeeContact = Boolean(req.user) && !hiddenRented && (req.user.email_verified || isOwner || isAdmin);
    if (!canSeeContact) {
      delete property.owner_email;
      delete property.owner_phone;
    }
    if (!isOwner) {
      db.query('UPDATE properties SET views = views + 1 WHERE id = ?', [property.id]).catch((viewError) =>
        console.error('Error incrementing property views:', viewError)
      );
    }
    return res.json(property);
  } catch (error) {
    console.error('Error fetching property details:', error);
    return res.status(500).json({ message: 'حدث خطأ أثناء جلب تفاصيل العقار' });
  }
};

const ensureOwnerCanPublish = async (req, res) => {
  const { role, id: ownerId } = req.user;
  if (role !== 'owner' && role !== 'admin') {
    res.status(403).json({ message: 'غير مصرح، أصحاب العقارات فقط يمكنهم إضافة عقار' });
    return false;
  }
  if (role === 'owner') {
    const [owners] = await db.query('SELECT phone FROM users WHERE id = ? LIMIT 1', [ownerId]);
    if (!owners[0]?.phone) {
      res.status(400).json({ message: 'أضف رقم هاتفك من الإعدادات قبل نشر عقار' });
      return false;
    }
  }
  return true;
};

const validateImagesRequest = (req, res) => {
  const files = Array.isArray(req.files) ? req.files : [];
  if (files.length < MIN_PROPERTY_IMAGES || files.length > MAX_PROPERTY_IMAGES) {
    res.status(400).json({ message: `يجب إرفاق من ${MIN_PROPERTY_IMAGES} إلى ${MAX_PROPERTY_IMAGES} صور للعقار` });
    return null;
  }
  try {
    verifyUploadedImagesMagicBytes(req);
  } catch (error) {
    res.status(400).json({ message: error.message });
    return null;
  }
  return files;
};

export const createPropertyWithImages = async (req, res) => {
  if (!(await ensureOwnerCanPublish(req, res))) return undefined;
  const files = validateImagesRequest(req, res);
  if (!files) return undefined;

  const {
    title, description, city, address, rent, rooms, bathrooms, halls, size,
    latitude, longitude, rental_type: rentalType, total_units: totalUnits, gender_policy: genderPolicy,
  } = req.body;
  const location = await resolveLocation(latitude, longitude);
  if (location.error) return res.status(400).json({ message: location.error, field: 'latitude' });

  const uploaded = [];
  const connection = await db.getConnection();
  try {
    await connection.beginTransaction();
    const [result] = await connection.query(
      `INSERT INTO properties
       (owner_id, title, description, city, address, university_id, rent, rooms, bathrooms, halls, size,
        latitude, longitude, distance_km, features, rental_type, total_units, gender_policy)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        req.user.id, title, description, city, address, location.universityId, rent, rooms, bathrooms, halls, size,
        latitude, longitude, location.distanceKm, JSON.stringify(req.body.features || []),
        rentalType, rentalType === 'whole' ? 1 : totalUnits, genderPolicy,
      ]
    );
    for (let index = 0; index < files.length; index += 1) {
      const image = await uploadBufferToCloudinary(files[index].buffer, 'properties');
      uploaded.push(image);
      await connection.query(
        'INSERT INTO property_images (property_id, image_url, public_id, image_hash) VALUES (?, ?, ?, ?)',
        [result.insertId, image.url, image.publicId, createHash('sha256').update(files[index].buffer).digest('hex')]
      );
    }
    await connection.query('UPDATE properties SET image = ?, image_public_id = ? WHERE id = ?', [uploaded[0].url, uploaded[0].publicId, result.insertId]);
    await connection.commit();
    return res.status(201).json({
      message: 'تم إرسال العقار للمراجعة، وسيظهر للطلاب بعد اعتماده',
      propertyId: result.insertId,
      university_id: location.universityId,
      distance_km: location.distanceKm,
    });
  } catch (error) {
    await connection.rollback();
    await Promise.all(uploaded.map((image) => deleteFromCloudinary(image.publicId)));
    console.error('Error creating property with images:', error);
    return res.status(500).json({ message: 'فشل رفع صور العقار، لم يتم إنشاء العقار. حاول مرة أخرى.' });
  } finally {
    connection.release();
  }
};

export const republishProperty = async (req, res) => {
  if (req.user.role !== 'owner') {
    return res.status(403).json({ message: 'إعادة النشر متاحة لمالك العقار فقط' });
  }
  const files = validateImagesRequest(req, res);
  if (!files) return undefined;
  const values = req.body;
  const location = await resolveLocation(values.latitude, values.longitude);
  if (location.error) return res.status(400).json({ message: location.error, field: 'latitude' });

  const hashes = files.map((file) => createHash('sha256').update(file.buffer).digest('hex'));
  const uploaded = [];
  let connection;
  try {
    connection = await db.getConnection();
    await connection.beginTransaction();
    const [[property]] = await connection.query('SELECT * FROM properties WHERE id = ? AND deleted_at IS NULL FOR UPDATE', [req.params.id]);
    if (!property) {
      await connection.rollback();
      return res.status(404).json({ message: 'العقار غير موجود' });
    }
    if (Number(property.owner_id) !== Number(req.user.id)) {
      await connection.rollback();
      return res.status(403).json({ message: 'غير مصرح لك بإعادة نشر هذا العقار' });
    }
    const firstRepublish = property.approval_status === 'approved' && property.availability_status === 'needs_update';
    const rejectedRepublish = property.approval_status === 'rejected' && Number(property.republish_count) > 0;
    if (!firstRepublish && !rejectedRepublish) {
      await connection.rollback();
      return res.status(400).json({ message: 'لا يمكن إعادة نشر العقار في حالته الحالية' });
    }

    const [archived] = await connection.query(
      `SELECT image_hash FROM property_images
       WHERE property_id = ? AND image_hash IS NOT NULL
         AND (archived_at IS NOT NULL OR (? = 1 AND archived_at IS NULL))`,
      [property.id, firstRepublish ? 1 : 0]
    );
    const archivedHashes = new Set(archived.map(({ image_hash: imageHash }) => String(imageHash)));
    const duplicateIndex = hashes.findIndex((hash) => archivedHashes.has(hash));
    if (duplicateIndex >= 0) {
      await connection.rollback();
      return res.status(400).json({
        message: `الصورة ${files[duplicateIndex].originalname} مستخدمة سابقًا في هذا العقار، اختر صورة جديدة`,
        field: 'images',
      });
    }

    const [currentImages] = await connection.query(
      'SELECT id, public_id FROM property_images WHERE property_id = ? AND archived_at IS NULL FOR UPDATE',
      [property.id]
    );
    const snapshot = {
      rent: property.rent, description: property.description, rooms: property.rooms,
      bathrooms: property.bathrooms, size: property.size, features: parseFeatures(property.features),
      rental_type: property.rental_type, total_units: property.total_units,
    };

    if (firstRepublish) {
      await connection.query('UPDATE property_images SET archived_at = NOW() WHERE property_id = ? AND archived_at IS NULL', [property.id]);
      if (property.image) {
        const [[primaryImage]] = await connection.query(
          'SELECT id FROM property_images WHERE property_id = ? AND image_url = ? LIMIT 1',
          [property.id, property.image]
        );
        if (!primaryImage) {
          await connection.query(
            'INSERT INTO property_images (property_id, image_url, public_id, archived_at) VALUES (?, ?, ?, NOW())',
            [property.id, property.image, property.image_public_id]
          );
        }
      }
    } else {
      await connection.query('DELETE FROM property_images WHERE property_id = ? AND archived_at IS NULL', [property.id]);
    }

    for (let index = 0; index < files.length; index += 1) {
      const image = await uploadBufferToCloudinary(files[index].buffer, 'properties');
      uploaded.push(image);
      await connection.query(
        'INSERT INTO property_images (property_id, image_url, public_id, image_hash) VALUES (?, ?, ?, ?)',
        [property.id, image.url, image.publicId, hashes[index]]
      );
    }

    await connection.query(
      `UPDATE properties SET
         title = ?, description = ?, city = ?, address = ?, university_id = ?, latitude = ?, longitude = ?, distance_km = ?,
         rent = ?, rooms = ?, bathrooms = ?, halls = ?, size = ?, features = ?, rental_type = ?, total_units = ?,
         gender_policy = ?, image = ?, image_public_id = ?, republish_snapshot = ?,
         republish_count = republish_count + 1, republish_requested_at = NOW(),
         approval_status = 'pending', rejection_reason = NULL
       WHERE id = ?`,
      [
        values.title, values.description, values.city, values.address, location.universityId,
        values.latitude, values.longitude, location.distanceKm,
        values.rent, values.rooms, values.bathrooms, values.halls, values.size,
        JSON.stringify(values.features || []), values.rental_type,
        values.rental_type === 'whole' ? 1 : values.total_units, values.gender_policy,
        uploaded[0].url, uploaded[0].publicId, JSON.stringify(snapshot), property.id,
      ]
    );
    await connection.commit();
    if (rejectedRepublish) {
      await Promise.all(currentImages.map(({ public_id: publicId }) => deleteFromCloudinary(publicId)));
    }
    return res.status(202).json({
      message: 'تم إرسال العقار لإعادة المراجعة، وسيظل مخفيًا حتى اعتماده',
      property_id: Number(property.id),
      approval_status: 'pending',
      republish_count: Number(property.republish_count) + 1,
    });
  } catch (error) {
    if (connection) await connection.rollback();
    await Promise.all(uploaded.map(({ publicId }) => deleteFromCloudinary(publicId)));
    console.error('Error republishing property:', error instanceof Error ? error.message : 'Unknown error');
    return res.status(500).json({ message: 'تعذر إعادة نشر العقار. لم تُحفظ التغييرات، حاول مرة أخرى.' });
  } finally {
    connection?.release();
  }
};

// ===== تعديل عقار =====
// تعديل الحقول الحساسة (العنوان/الوصف/العنوان التفصيلي/الموقع/الصور) على عقار معتمد
// يعيده لقائمة المراجعة. الحقول الخفيفة (السعر/الغرف/المرافق...) تُطبق فورًا.
export const updateProperty = async (req, res) => {
  const { role, id: userId } = req.user;
  const { id } = req.params;
  if (role !== 'owner' && role !== 'admin') {
    return res.status(403).json({ message: 'غير مصرح، أصحاب العقارات فقط يمكنهم تعديل العقار' });
  }
  const body = req.body;
  try {
    const [[property]] = await db.query('SELECT * FROM properties WHERE id = ? AND deleted_at IS NULL', [id]);
    if (!property) return res.status(404).json({ message: 'العقار غير موجود' });
    if (Number(property.owner_id) !== Number(userId) && role !== 'admin') {
      return res.status(403).json({ message: 'غير مصرح، لا يمكنك تعديل هذا العقار' });
    }
    if (role !== 'admin' && property.availability_status === 'needs_update') {
      return res.status(400).json({ message: 'العقار يحتاج تحديثًا كاملًا. استخدم «تحديث وإعادة النشر» مع صور جديدة' });
    }
    if (role !== 'admin' && Number(property.republish_count) > 0 && property.approval_status === 'rejected') {
      return res.status(400).json({ message: 'أعد الإرسال من نموذج «تحديث وإعادة النشر» لإرفاق صور جديدة' });
    }

    const updates = [];
    const params = [];
    const set = (column, value) => { updates.push(`${column} = ?`); params.push(value); };
    let heavyChanged = false;

    for (const field of HEAVY_FIELDS) {
      if (body[field] !== undefined && body[field] !== property[field]) { set(field, body[field]); heavyChanged = true; }
    }
    if (body.latitude !== undefined) {
      const changed = Number(body.latitude) !== Number(property.latitude) || Number(body.longitude) !== Number(property.longitude);
      if (changed) {
        const location = await resolveLocation(body.latitude, body.longitude);
        if (location.error) return res.status(400).json({ message: location.error, field: 'latitude' });
        set('latitude', body.latitude);
        set('longitude', body.longitude);
        set('distance_km', location.distanceKm);
        set('university_id', location.universityId);
        heavyChanged = true;
      }
    }
    for (const field of ['rent', 'rooms', 'bathrooms', 'halls', 'size', 'gender_policy']) {
      if (body[field] !== undefined) set(field, body[field]);
    }
    if (body.features !== undefined) set('features', JSON.stringify(body.features));
    if (body.rental_type !== undefined || body.total_units !== undefined) {
      const nextType = body.rental_type || property.rental_type;
      const nextUnits = nextType === 'whole' ? 1 : (body.total_units ?? Number(property.total_units));
      const [[usage]] = await db.query(
        "SELECT COALESCE(SUM(units_used), 0) AS used_units FROM rentals WHERE property_id = ? AND status IN ('pending', 'active')",
        [id]
      );
      if (nextUnits < Number(usage.used_units) || (nextType !== property.rental_type && Number(usage.used_units) > 0)) {
        return res.status(400).json({ message: 'لا يمكن تغيير نوع التأجير أو تقليل الوحدات أثناء وجود إيجارات سارية' });
      }
      set('rental_type', nextType);
      set('total_units', nextUnits);
    }

    if (role !== 'admin') {
      if (property.approval_status === 'rejected') {
        set('approval_status', 'pending');
        updates.push('rejection_reason = NULL');
        updates.push('edit_resubmitted_at = NOW()');
      } else if (property.approval_status === 'approved' && heavyChanged) {
        set('approval_status', 'pending');
        updates.push('edit_resubmitted_at = NOW()');
      }
    }
    if (updates.length === 0) return res.json({ message: 'لا توجد تغييرات لحفظها', approval_status: property.approval_status });
    updates.push('last_edited_at = NOW()');
    params.push(id);
    await db.query(`UPDATE properties SET ${updates.join(', ')} WHERE id = ?`, params);

    const sentToReview = role !== 'admin' && (property.approval_status === 'rejected' || (property.approval_status === 'approved' && heavyChanged));
    return res.json({
      message: sentToReview
        ? 'تم حفظ التعديلات وإرسالها للمراجعة. سيعود العقار للظهور بعد اعتماده'
        : 'تم تحديث بيانات العقار',
      approval_status: sentToReview ? 'pending' : property.approval_status,
      sent_to_review: sentToReview,
    });
  } catch (error) {
    console.error('Error updating property:', error);
    return res.status(500).json({ message: 'حدث خطأ أثناء تحديث العقار' });
  }
};

export const deleteProperty = async (req, res) => {
  const { role, id: userId } = req.user;
  if (role !== 'owner' && role !== 'admin') {
    return res.status(403).json({ message: 'غير مصرح، أصحاب العقارات فقط يمكنهم حذف العقار' });
  }
  try {
    const [[property]] = await db.query('SELECT owner_id FROM properties WHERE id = ? AND deleted_at IS NULL', [req.params.id]);
    if (!property) return res.status(404).json({ message: 'العقار غير موجود' });
    if (Number(property.owner_id) !== Number(userId) && role !== 'admin') {
      return res.status(403).json({ message: 'غير مصرح، لا يمكنك حذف هذا العقار' });
    }
    const result = await removeProperty(req.params.id, { force: false });
    if (result.status === 'blocked') {
      return res.status(409).json({ message: 'لا يمكن حذف عقار عليه إيجارات سارية أو معلقة. أنهِها أو ألغِها أولًا' });
    }
    if (result.status === 'not_found') return res.status(404).json({ message: 'العقار غير موجود' });
    return res.json({ message: 'تم حذف العقار', mode: result.mode });
  } catch (error) {
    console.error('Error deleting property:', error);
    return res.status(500).json({ message: 'حدث خطأ أثناء حذف العقار' });
  }
};

const markEditedForReview = async (property, actorRole) => {
  if (actorRole === 'admin' || property.approval_status === 'pending') return false;
  await db.query(
    `UPDATE properties SET approval_status = 'pending', rejection_reason = NULL,
            edit_resubmitted_at = NOW(), last_edited_at = NOW() WHERE id = ?`,
    [property.id]
  );
  return true;
};

export const uploadPropertyImages = async (req, res) => {
  const uploadMultiple = imageUpload.array('images', MAX_PROPERTY_IMAGES);
  uploadMultiple(req, res, async (err) => {
    if (err) {
      console.error('Property image upload error:', err);
      return res.status(400).json({ message: err.message || 'حدث خطأ أثناء رفع الصور' });
    }
    const { role, id: userId } = req.user;
    const { id: propertyId } = req.params;
    if (!req.files || req.files.length === 0) {
      return res.status(400).json({ message: 'الرجاء رفع صورة واحدة على الأقل' });
    }
    try {
      verifyUploadedImagesMagicBytes(req);
      const [[property]] = await db.query('SELECT * FROM properties WHERE id = ? AND deleted_at IS NULL', [propertyId]);
      if (!property) return res.status(404).json({ message: 'العقار غير موجود' });
      if (Number(property.owner_id) !== Number(userId) && role !== 'admin') {
        return res.status(403).json({ message: 'غير مصرح، لا يمكنك تعديل صور هذا العقار' });
      }
      const existingImages = await getPropertyImageRows(propertyId);
      const totalAfterUpload = existingImages.length + req.files.length;
      if (totalAfterUpload > MAX_PROPERTY_IMAGES) {
        return res.status(400).json({ message: `الحد الأقصى ${MAX_PROPERTY_IMAGES} صور لكل عقار (يوجد حاليًا ${existingImages.length})` });
      }
      const uploaded = [];
      try {
        for (const file of req.files) {
          const image = await uploadBufferToCloudinary(file.buffer, 'properties');
          uploaded.push({ ...image, imageHash: createHash('sha256').update(file.buffer).digest('hex') });
        }
        const placeholders = uploaded.map(() => '(?, ?, ?, ?)').join(', ');
        const values = uploaded.flatMap(({ url, publicId, imageHash }) => [propertyId, url, publicId, imageHash]);
        await db.query(`INSERT INTO property_images (property_id, image_url, public_id, image_hash) VALUES ${placeholders}`, values);
      } catch (error) {
        await Promise.all(uploaded.map((image) => deleteFromCloudinary(image.publicId)));
        throw error;
      }
      const sentToReview = await markEditedForReview(property, role);
      const updatedImages = await getPropertyImageRows(propertyId);
      return res.status(totalAfterUpload < MIN_PROPERTY_IMAGES ? 200 : 201).json({
        message: totalAfterUpload < MIN_PROPERTY_IMAGES
          ? `تم الرفع، لكن يجب أن يحتوي العقار على ${MIN_PROPERTY_IMAGES} صور على الأقل (${totalAfterUpload}/${MIN_PROPERTY_IMAGES})`
          : sentToReview ? 'تم رفع الصور وإرسال العقار للمراجعة' : 'تم رفع الصور بنجاح',
        sent_to_review: sentToReview,
        images: updatedImages,
      });
    } catch (error) {
      console.error('Error uploading property images:', error);
      return res.status(500).json({ message: 'حدث خطأ أثناء رفع الصور' });
    }
  });
};

export const deletePropertyImage = async (req, res) => {
  const { role, id: userId } = req.user;
  const { id: propertyId, imageId } = req.params;
  try {
    const [[property]] = await db.query('SELECT * FROM properties WHERE id = ? AND deleted_at IS NULL', [propertyId]);
    if (!property) return res.status(404).json({ message: 'العقار غير موجود' });
    if (Number(property.owner_id) !== Number(userId) && role !== 'admin') {
      return res.status(403).json({ message: 'غير مصرح، لا يمكنك تعديل صور هذا العقار' });
    }
    const existingImages = await getPropertyImageRows(propertyId);
    if (existingImages.length <= MIN_PROPERTY_IMAGES) {
      return res.status(400).json({ message: `يجب أن يحتوي العقار على ${MIN_PROPERTY_IMAGES} صور على الأقل. أضف صورًا بديلة قبل الحذف.` });
    }
    const target = existingImages.find((row) => row.id === Number(imageId));
    if (!target) return res.status(404).json({ message: 'الصورة غير موجودة' });
    await db.query('DELETE FROM property_images WHERE id = ?', [imageId]);
    await deleteFromCloudinary(target.public_id);
    const sentToReview = await markEditedForReview(property, role);
    return res.json({ message: sentToReview ? 'تم حذف الصورة وإرسال العقار للمراجعة' : 'تم حذف الصورة', sent_to_review: sentToReview, images: await getPropertyImageRows(propertyId) });
  } catch (error) {
    console.error('Error deleting property image:', error);
    return res.status(500).json({ message: 'حدث خطأ أثناء حذف الصورة' });
  }
};

export const getOwnerStats = async (req, res) => {
  const ownerId = req.user.id;
  try {
    const [[propertyCounts]] = await db.query(
      `SELECT COUNT(*) AS total,
              COALESCE(SUM(approval_status = 'approved'), 0) AS approved,
              COALESCE(SUM(approval_status = 'pending'), 0) AS pending,
              COALESCE(SUM(approval_status = 'rejected'), 0) AS rejected,
              COALESCE(SUM(availability_status = 'needs_update'), 0) AS needs_update,
              COALESCE(SUM(views), 0) AS total_views
       FROM properties WHERE owner_id = ? AND deleted_at IS NULL`,
      [ownerId]
    );
    const [[favoritesCount]] = await db.query(
      `SELECT COUNT(*) AS total_favorites FROM favorites f JOIN properties p ON f.property_id = p.id
       WHERE p.owner_id = ? AND p.deleted_at IS NULL`,
      [ownerId]
    );
    const [[messagesCount]] = await db.query(
      'SELECT COUNT(*) AS total_messages FROM messages WHERE receiver_id = ?',
      [ownerId]
    );
    const [[reviewStats]] = await db.query(
      `SELECT COUNT(*) AS total_reviews, COALESCE(AVG(rating), 0) AS average_rating
       FROM (
         SELECT rating FROM reviews WHERE owner_id = ?
         UNION ALL
         SELECT rating FROM rental_reviews
         WHERE reviewee_id = ? AND direction = 'student_to_owner' AND status = 'visible'
       ) owner_reviews`,
      [ownerId, ownerId]
    );
    const [[rentalStats]] = await db.query(
      `SELECT COALESCE(SUM(status = 'active'), 0) AS active_rentals,
              COALESCE(SUM(status = 'pending'), 0) AS pending_rentals
       FROM rentals WHERE owner_id = ?`,
      [ownerId]
    );
    const [[requestStats]] = await db.query(
      `SELECT COUNT(*) AS pending_requests FROM rental_requests rr
       JOIN properties p ON p.id = rr.property_id
       WHERE p.owner_id = ? AND rr.status = 'pending'`,
      [ownerId]
    );
    const [[unreadChats]] = await db.query(
      'SELECT COUNT(*) AS unread FROM messages WHERE receiver_id = ? AND is_read = 0',
      [ownerId]
    );
    return res.json({
      properties: propertyCounts,
      favorites: favoritesCount,
      messages: { ...messagesCount, unread: Number(unreadChats.unread) },
      reviews: { total_reviews: reviewStats.total_reviews, average_rating: Math.round(reviewStats.average_rating * 10) / 10 },
      rentals: { ...rentalStats, pending_requests: Number(requestStats.pending_requests) },
    });
  } catch (error) {
    console.error('Error fetching owner stats:', error);
    return res.status(500).json({ message: 'حدث خطأ أثناء جلب إحصائيات المالك' });
  }
};

export const getOwnerProperties = async (req, res) => {
  const { role, id: ownerId } = req.user;
  if (role !== 'owner' && role !== 'admin') {
    return res.status(403).json({ message: 'غير مصرح، أصحاب العقارات فقط' });
  }
  try {
    const [rows] = await db.query(
      `SELECT p.*, university.name AS university_name,
              IFNULL(review_summary.average_rating, 0) AS average_rating,
              IFNULL(review_summary.review_count, 0) AS review_count,
              ${AVAILABLE_UNITS_SQL} AS available_units,
              (SELECT COUNT(*) FROM rental_requests rr WHERE rr.property_id = p.id AND rr.status = 'pending') AS pending_requests,
              (SELECT COUNT(*) FROM favorites f WHERE f.property_id = p.id) AS favorites_count,
              IFNULL((SELECT image_url FROM property_images WHERE property_id = p.id AND archived_at IS NULL ORDER BY id LIMIT 1), p.image) AS main_image
       FROM properties p
       LEFT JOIN universities university ON university.id = p.university_id
       ${reviewSummaryJoin}
       WHERE p.owner_id = ? AND p.deleted_at IS NULL
       ORDER BY p.created_at DESC`,
      [ownerId]
    );
    const currentRentalsByProperty = await getCurrentRentalsByProperty(rows.map((row) => row.id));
    return res.json(rows.map((row) => ({
      ...row,
      features: parseFeatures(row.features),
      latitude: row.latitude === null ? null : Number(row.latitude),
      longitude: row.longitude === null ? null : Number(row.longitude),
      distance_km: row.distance_km === null ? null : Number(row.distance_km),
      current_rentals: currentRentalsByProperty[row.id] || [],
    })));
  } catch (error) {
    console.error('Error fetching owner properties:', error);
    return res.status(500).json({ message: 'حدث خطأ أثناء جلب عقارات المالك' });
  }
};

export const pauseProperty = async (req, res) => {
  const [result] = await db.query(
    "UPDATE properties SET availability_status = 'paused' WHERE id = ? AND owner_id = ? AND deleted_at IS NULL AND availability_status IN ('available', 'rented')",
    [req.params.id, req.user.id]
  );
  if (!result.affectedRows) return res.status(400).json({ message: 'لا يمكن إيقاف هذا العقار حاليًا' });
  return res.json({ message: 'تم إيقاف العقار مؤقتًا' });
};

export const resumeProperty = async (req, res) => {
  const [[property]] = await db.query(
    'SELECT availability_status, approval_status FROM properties WHERE id = ? AND owner_id = ? AND deleted_at IS NULL',
    [req.params.id, req.user.id]
  );
  if (!property) return res.status(404).json({ message: 'العقار غير موجود' });
  if (property.availability_status === 'needs_update') {
    return res.status(400).json({ message: 'يحتاج العقار إلى تحديث قبل إعادة تشغيله' });
  }
  const [[availability]] = await db.query(
    `SELECT p.total_units - IFNULL(SUM(CASE WHEN r.status IN ('pending', 'active') THEN r.units_used ELSE 0 END), 0) AS available_units
     FROM properties p LEFT JOIN rentals r ON r.property_id = p.id WHERE p.id = ? GROUP BY p.id`,
    [req.params.id]
  );
  const status = Number(availability.available_units) > 0 ? 'available' : 'rented';
  await db.query('UPDATE properties SET availability_status = ? WHERE id = ? AND owner_id = ?', [status, req.params.id, req.user.id]);
  return res.json({ message: 'تم استئناف العقار' });
};
