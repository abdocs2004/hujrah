import db from '../config/db.js';
import { createNotification } from './notificationController.js';

const getFavoriteProperties = async (req, res) => {
  const { role, id: userId } = req.user;
  if (role !== 'student' && role !== 'admin') {
    return res.status(403).json({ message: 'غير مصرح، فقط الطلاب يمكنهم مشاهدة المفضلة' });
  }

  try {
    const [rows] = await db.query(
      `SELECT p.*, university.name AS university_name,
              (p.total_units - IFNULL((SELECT SUM(r.units_used) FROM rentals r
               WHERE r.property_id = p.id AND r.status IN ('pending', 'active')), 0)) AS available_units,
              IFNULL((SELECT image_url FROM property_images
               WHERE property_id = p.id AND archived_at IS NULL ORDER BY id LIMIT 1), p.image) AS main_image
       FROM favorites f
       JOIN properties p ON f.property_id = p.id
       LEFT JOIN universities university ON university.id = p.university_id
       WHERE f.user_id = ? AND f.property_id IS NOT NULL AND p.deleted_at IS NULL
       ORDER BY f.created_at DESC`
      , [userId]
    );
    const parseFeatures = (value) => { if (Array.isArray(value)) return value; try { const parsed = JSON.parse(value || '[]'); return Array.isArray(parsed) ? parsed : []; } catch { return []; } };
    return res.json(rows.map((row) => ({
      ...row,
      features: parseFeatures(row.features),
      latitude: row.latitude === null ? null : Number(row.latitude),
      longitude: row.longitude === null ? null : Number(row.longitude),
      distance_km: row.distance_km === null ? null : Number(row.distance_km),
      is_available: row.approval_status === 'approved' && row.availability_status === 'available' && Number(row.available_units) > 0,
      is_favorite: true,
    })));
  } catch (error) {
    console.error('Error fetching favorite properties:', error);
    return res.status(500).json({ message: 'حدث خطأ أثناء جلب المفضلات' });
  }
};

const addFavoriteProperty = async (req, res) => {
  const { role, id: userId } = req.user;
  const { propertyId } = req.params;

  if (role !== 'student' && role !== 'admin') {
    return res.status(403).json({ message: 'غير مصرح، فقط الطلاب يمكنهم حفظ العقارات' });
  }

  try {
    const [existingProperty] = await db.query("SELECT id, owner_id, title FROM properties WHERE id = ? AND deleted_at IS NULL AND approval_status = 'approved'", [propertyId]);
    if (existingProperty.length === 0) {
      return res.status(404).json({ message: 'العقار غير موجود' });
    }

    const [existingFavorite] = await db.query(
      'SELECT id FROM favorites WHERE user_id = ? AND property_id = ? AND post_id IS NULL',
      [userId, propertyId]
    );

    if (existingFavorite.length > 0) {
      return res.status(200).json({ message: 'هذا العقار موجود بالفعل في المفضلة' });
    }

    await db.query(
      'INSERT INTO favorites (user_id, property_id, post_id) VALUES (?, ?, NULL)',
      [userId, propertyId]
    );

    const property = existingProperty[0];
    if (property.owner_id !== userId) {
      await createNotification(
        property.owner_id,
        'إعجاب جديد بعقارك',
        `أضاف أحد الطلاب عقارك "${property.title}" إلى المفضلة.`
      );
    }

    return res.status(201).json({ message: 'تم حفظ العقار في المفضلة' });
  } catch (error) {
    console.error('Error adding favorite property:', error);
    return res.status(500).json({ message: 'حدث خطأ أثناء حفظ العقار' });
  }
};

const removeFavoriteProperty = async (req, res) => {
  const { role, id: userId } = req.user;
  const { propertyId } = req.params;

  if (role !== 'student' && role !== 'admin') {
    return res.status(403).json({ message: 'غير مصرح، فقط الطلاب يمكنهم حذف العقارات من المفضلة' });
  }

  try {
    await db.query('DELETE FROM favorites WHERE user_id = ? AND property_id = ? AND post_id IS NULL', [userId, propertyId]);
    return res.json({ message: 'تمت إزالة العقار من المفضلة' });
  } catch (error) {
    console.error('Error removing favorite property:', error);
    return res.status(500).json({ message: 'حدث خطأ أثناء إزالة العقار من المفضلة' });
  }
};

const getFavoritePosts = async (req, res) => {
  const { role, id: userId } = req.user;
  if (!['student', 'owner', 'admin'].includes(role)) {
    return res.status(403).json({ message: 'غير مصرح لك بمشاهدة المفضلة' });
  }

  try {
    const [rows] = await db.query(
      `SELECT po.*, u.name as student_name,
              CASE WHEN po.show_phone = 1 THEN u.phone ELSE NULL END AS student_phone,
              university.name as student_university, p.title as property_title, p.city as property_city
       FROM favorites f
       JOIN posts po ON f.post_id = po.id
       JOIN users u ON po.student_id = u.id
       LEFT JOIN universities university ON university.id = u.university_id
       LEFT JOIN properties p ON po.property_id = p.id
       WHERE f.user_id = ? AND f.post_id IS NOT NULL AND po.status <> 'hidden' AND po.approval_status = 'approved'
       ORDER BY f.created_at DESC`
      , [userId]
    );
    return res.json(rows);
  } catch (error) {
    console.error('Error fetching favorite posts:', error);
    return res.status(500).json({ message: 'حدث خطأ أثناء جلب الطلبات المحفوظة' });
  }
};

const addFavoritePost = async (req, res) => {
  const { role, id: userId } = req.user;
  const { postId } = req.params;

  if (!['student', 'owner', 'admin'].includes(role)) {
    return res.status(403).json({ message: 'غير مصرح لك بحفظ المنشورات' });
  }

  try {
    const [existingPost] = await db.query("SELECT id, student_id FROM posts WHERE id = ? AND status = 'active' AND approval_status = 'approved'", [postId]);
    if (existingPost.length === 0) {
      return res.status(404).json({ message: 'الطلب غير موجود' });
    }

    const [existingFavorite] = await db.query(
      'SELECT id FROM favorites WHERE user_id = ? AND post_id = ? AND property_id IS NULL',
      [userId, postId]
    );

    if (existingFavorite.length > 0) {
      return res.status(200).json({ message: 'هذا الطلب موجود بالفعل في المفضلة' });
    }

    await db.query(
      'INSERT INTO favorites (user_id, property_id, post_id) VALUES (?, NULL, ?)',
      [userId, postId]
    );

    const post = existingPost[0];
    if (post.student_id !== userId) {
      await createNotification(
        post.student_id,
        'إعجاب مالك بطلبك',
        'أضاف أحد الملاك طلب السكن الخاص بك إلى المفضلة، وقد يتواصل معك قريبًا.',
        { type: 'post_saved', link: '/community' }
      );
    }

    return res.status(201).json({ message: 'تم حفظ الطلب في المفضلة' });
  } catch (error) {
    console.error('Error adding favorite post:', error);
    return res.status(500).json({ message: 'حدث خطأ أثناء حفظ الطلب' });
  }
};

const removeFavoritePost = async (req, res) => {
  const { role, id: userId } = req.user;
  const { postId } = req.params;

  if (!['student', 'owner', 'admin'].includes(role)) {
    return res.status(403).json({ message: 'غير مصرح لك بحذف المنشورات من المفضلة' });
  }

  try {
    await db.query('DELETE FROM favorites WHERE user_id = ? AND post_id = ? AND property_id IS NULL', [userId, postId]);
    return res.json({ message: 'تمت إزالة الطلب من المفضلة' });
  } catch (error) {
    console.error('Error removing favorite post:', error);
    return res.status(500).json({ message: 'حدث خطأ أثناء إزالة الطلب من المفضلة' });
  }
};

export {
  getFavoriteProperties,
  addFavoriteProperty,
  removeFavoriteProperty,
  getFavoritePosts,
  addFavoritePost,
  removeFavoritePost,
};
