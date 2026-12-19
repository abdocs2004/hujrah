import db from '../config/db.js';

const COMMUNITY_FIELDS = `
  po.id, po.student_id, po.property_id, po.post_type, po.show_phone,
  po.spots_available, po.group_size, po.gender_preference, po.description, po.created_at,
  po.city, po.preferred_area, po.budget, po.rooms, po.bathrooms, po.area,
  po.status, po.approval_status, po.rejection_reason, po.university_id,
  university.name AS university, u.name AS student_name, u.profile_image AS student_image,
  CASE WHEN po.show_phone = 1 THEN u.phone ELSE NULL END AS student_phone,
  p.title AS property_title, p.city AS property_city
`;

const postQuery = `
  FROM posts po
  JOIN users u ON po.student_id = u.id
  LEFT JOIN properties p ON po.property_id = p.id
  LEFT JOIN universities university ON university.id = po.university_id
`;

const buildFilters = (queryParams) => {
  const { university_id: universityId, post_type: postType, budget_min: minBudget, budget_max: maxBudget, city, q } = queryParams;
  const clauses = ['po.status = ?', "po.approval_status = 'approved'", 'u.deleted_at IS NULL', 'u.is_suspended = 0'];
  const params = ['active'];

  if (universityId) {
    clauses.push('po.university_id = ?');
    params.push(Number(universityId));
  }
  if (postType) {
    clauses.push('po.post_type = ?');
    params.push(postType);
  }
  if (minBudget !== undefined && minBudget !== '') {
    clauses.push('po.budget >= ?');
    params.push(Number(minBudget));
  }
  if (maxBudget !== undefined && maxBudget !== '') {
    clauses.push('po.budget <= ?');
    params.push(Number(maxBudget));
  }
  if (['male', 'female'].includes(queryParams.gender)) {
    clauses.push("po.gender_preference IN ('any', ?)");
    params.push(queryParams.gender);
  }
  if (city?.trim()) {
    clauses.push('po.city LIKE ?');
    params.push(`%${city.trim()}%`);
  }
  if (q?.trim()) {
    clauses.push('po.description LIKE ?');
    params.push(`%${q.trim()}%`);
  }

  return { where: clauses.join(' AND '), params };
};

// رقم الهاتف لا يظهر إلا لمن فعّل بريده (أو صاحب المنشور/الأدمن).
const postForViewer = (post, user, favoriteIds = new Set()) => {
  const privileged = user?.id === post.student_id || user?.role === 'admin' || user?.email_verified;
  return {
    ...post,
    student_phone: privileged ? post.student_phone : null,
    is_favorite: favoriteIds.has(post.id),
    is_mine: user?.id === post.student_id,
  };
};

const loadFavoriteIds = async (user, posts) => {
  if (!user || !posts.length) return new Set();
  const [rows] = await db.query('SELECT post_id FROM favorites WHERE user_id = ? AND post_id IN (?)', [user.id, posts.map((post) => post.id)]);
  return new Set(rows.map((row) => row.post_id));
};

const getPost = async (id) => {
  const [rows] = await db.query(`SELECT ${COMMUNITY_FIELDS} ${postQuery} WHERE po.id = ?`, [id]);
  return rows[0] || null;
};

export const createPost = async (req, res) => {
  const { role, id: studentId } = req.user;
  if (role !== 'student') {
    return res.status(403).json({ message: 'النشر في المجتمع متاح للطلاب فقط' });
  }

  const {
    post_type: postType, university_id: universityId, city, preferred_area: preferredArea,
    budget, rooms, bathrooms, area, description, property_id: propertyId,
    spots_available: spotsAvailable, gender_preference: genderPreference, show_phone: showPhone,
    group_size: groupSize,
  } = req.body;

  try {
    const [[activeCount]] = await db.query(
      "SELECT COUNT(*) AS total FROM posts WHERE student_id = ? AND status = 'active'",
      [studentId]
    );
    if (Number(activeCount.total) >= 3) {
      return res.status(409).json({ message: 'لا يمكنك نشر أكثر من 3 منشورات نشطة' });
    }

    const [result] = await db.query(
      `INSERT INTO posts
       (student_id, property_id, post_type, show_phone, spots_available, group_size, gender_preference,
        university_id, city, preferred_area, budget, rooms, bathrooms, area, description,
        status, approval_status)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'active', 'approved')`,
      [
        studentId, propertyId || null, postType, showPhone ? 1 : 0,
        postType === 'have_room' ? spotsAvailable : null, postType === 'need_room' ? (groupSize || 1) : 1, genderPreference || 'any',
        universityId, city, preferredArea || null, budget, rooms || 1, bathrooms || 1,
        area || 0, description.trim(),
      ]
    );
    return res.status(201).json({ message: 'تم نشر المنشور بنجاح', postId: result.insertId });
  } catch (error) {
    console.error('Error creating community post:', error);
    return res.status(500).json({ message: 'حدث خطأ أثناء نشر المنشور' });
  }
};

export const getPosts = async (req, res) => {
  const { where, params } = buildFilters(req.query);
  try {
    const [rows] = await db.query(
      `SELECT ${COMMUNITY_FIELDS} ${postQuery} WHERE ${where} ORDER BY po.created_at DESC LIMIT ? OFFSET ?`,
      [...params, req.pagination.limit, (req.pagination.page - 1) * req.pagination.limit]
    );
    const [[totalRow]] = await db.query(`SELECT COUNT(*) AS total ${postQuery} WHERE ${where}`, params);
    const favoriteIds = await loadFavoriteIds(req.user, rows);
    return res.json(Object.assign(rows.map((post) => postForViewer(post, req.user, favoriteIds)), {
      paginationMeta: {
        page: req.pagination.page,
        limit: req.pagination.limit,
        total: Number(totalRow.total),
        totalPages: Math.ceil(Number(totalRow.total) / req.pagination.limit),
      },
    }));
  } catch (error) {
    console.error('Error fetching community posts:', error);
    return res.status(500).json({ message: 'حدث خطأ أثناء جلب منشورات المجتمع' });
  }
};

export const getPostById = async (req, res) => {
  try {
    const post = await getPost(req.params.id);
    const privileged = post && (req.user?.id === post.student_id || req.user?.role === 'admin');
    if (!post || (!privileged && post.status !== 'active')) {
      return res.status(404).json({ message: 'المنشور غير موجود' });
    }
    const favoriteIds = await loadFavoriteIds(req.user, [post]);
    return res.json(postForViewer(post, req.user, favoriteIds));
  } catch (error) {
    console.error('Error fetching community post:', error);
    return res.status(500).json({ message: 'حدث خطأ أثناء جلب المنشور' });
  }
};

export const getMyPosts = async (req, res) => {
  try {
    const [rows] = await db.query(
      `SELECT ${COMMUNITY_FIELDS} ${postQuery} WHERE po.student_id = ? ORDER BY po.created_at DESC`,
      [req.user.id]
    );
    return res.json(rows);
  } catch (error) {
    console.error('Error fetching my community posts:', error);
    return res.status(500).json({ message: 'حدث خطأ أثناء جلب منشوراتك' });
  }
};

export const updatePost = async (req, res) => {
  const { role, id: userId } = req.user;
  try {
    const [existingRows] = await db.query('SELECT * FROM posts WHERE id = ?', [req.params.id]);
    if (!existingRows[0]) return res.status(404).json({ message: 'المنشور غير موجود' });
    if (existingRows[0].student_id !== userId && role !== 'admin') {
      return res.status(403).json({ message: 'لا يمكنك تعديل منشور لا تملكه' });
    }

    const post = existingRows[0];
    if (req.body.status !== undefined && role !== 'admin') {
      if (post.status === 'hidden') {
        return res.status(403).json({ message: 'هذا المنشور مخفي من الإدارة ولا يمكنك إعادة فتحه. تواصل مع الدعم' });
      }
      if (req.body.status === 'active' && post.status !== 'active') {
        const [[activeCount]] = await db.query("SELECT COUNT(*) AS total FROM posts WHERE student_id = ? AND status = 'active'", [userId]);
        if (Number(activeCount.total) >= 3) {
          return res.status(409).json({ message: 'لا يمكنك نشر أكثر من 3 منشورات نشطة' });
        }
      }
    }
    if (req.body.property_id) {
      const [[linked]] = await db.query("SELECT id FROM properties WHERE id = ? AND deleted_at IS NULL AND approval_status = 'approved'", [req.body.property_id]);
      if (!linked) return res.status(400).json({ message: 'العقار المرتبط غير موجود' });
    }
    const allowed = ['post_type', 'university_id', 'city', 'preferred_area', 'budget', 'rooms',
      'bathrooms', 'area', 'description', 'property_id', 'spots_available', 'group_size', 'gender_preference', 'show_phone', 'status'];
    const updates = [];
    const params = [];
    for (const field of allowed) {
      if (req.body[field] !== undefined) {
        updates.push(`${field} = ?`);
        params.push(field === 'show_phone' ? (req.body[field] ? 1 : 0) : req.body[field]);
      }
    }
    if (!updates.length) return res.json({ message: 'لم توجد تغييرات للحفظ' });
    params.push(req.params.id);
    await db.query(`UPDATE posts SET ${updates.join(', ')} WHERE id = ?`, params);
    return res.json({ message: 'تم تحديث المنشور بنجاح' });
  } catch (error) {
    console.error('Error updating community post:', error);
    return res.status(500).json({ message: 'حدث خطأ أثناء تحديث المنشور' });
  }
};

export const closePost = async (req, res) => {
  const { role, id: userId } = req.user;
  const [rows] = await db.query('SELECT student_id FROM posts WHERE id = ?', [req.params.id]);
  if (!rows[0]) return res.status(404).json({ message: 'المنشور غير موجود' });
  if (rows[0].student_id !== userId && role !== 'admin') {
    return res.status(403).json({ message: 'لا يمكنك إغلاق منشور لا تملكه' });
  }
  await db.query("UPDATE posts SET status = 'closed' WHERE id = ?", [req.params.id]);
  return res.json({ message: 'تم إغلاق المنشور' });
};

export const deletePost = async (req, res) => {
  const { role, id: userId } = req.user;
  const [rows] = await db.query('SELECT student_id FROM posts WHERE id = ?', [req.params.id]);
  if (!rows[0]) return res.status(404).json({ message: 'المنشور غير موجود' });
  if (rows[0].student_id !== userId && role !== 'admin') {
    return res.status(403).json({ message: 'لا يمكنك حذف منشور لا تملكه' });
  }
  await db.query('DELETE FROM posts WHERE id = ?', [req.params.id]);
  return res.json({ message: 'تم حذف المنشور بنجاح' });
};

export const getStudentPosts = getMyPosts;
