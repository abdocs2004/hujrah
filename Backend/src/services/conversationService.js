import db from '../config/db.js';

const findConversation = async ({ user1Id, user2Id, propertyId, postId }) => {
  const [rows] = await db.query(
    `SELECT * FROM conversations
     WHERE user1_id = LEAST(?, ?) AND user2_id = GREATEST(?, ?)
       AND property_context_id = ? AND post_context_id = ?
     LIMIT 1`,
    [user1Id, user2Id, user1Id, user2Id, Number(propertyId) || 0, Number(postId) || 0]
  );
  return rows[0] || null;
};

const fail = (message, status = 400) => {
  const error = new Error(message);
  error.status = status;
  return error;
};

export const getBlockState = async (userId, otherId) => {
  const [rows] = await db.query(
    'SELECT blocker_id FROM user_blocks WHERE (blocker_id = ? AND blocked_id = ?) OR (blocker_id = ? AND blocked_id = ?)',
    [userId, otherId, otherId, userId]
  );
  return {
    blockedByMe: rows.some((row) => Number(row.blocker_id) === Number(userId)),
    blockedMe: rows.some((row) => Number(row.blocker_id) === Number(otherId)),
  };
};

// قواعد من يحق له مراسلة من: طالب↔مالك (بسياق عقار أو منشور)، وطالب↔طالب عبر منشور فقط.
const assertCanConverse = async ({ userId, otherId, propertyId, postId }) => {
  const [users] = await db.query(
    'SELECT id, role, is_suspended, deleted_at FROM users WHERE id IN (?, ?)',
    [userId, otherId]
  );
  const me = users.find((user) => Number(user.id) === Number(userId));
  const other = users.find((user) => Number(user.id) === Number(otherId));
  if (!me || !other || other.deleted_at || other.is_suspended) throw fail('هذا المستخدم غير متاح للمراسلة', 404);
  if (other.role === 'admin' || me.role === 'admin') throw fail('لا يمكن بدء محادثة مع حساب الإدارة. استخدم صفحة الدعم', 403);
  if (me.role === 'owner' && other.role === 'owner') throw fail('المراسلة بين الملاك غير متاحة', 403);
  if (!propertyId && !postId) throw fail('ابدأ المحادثة من صفحة عقار أو منشور في المجتمع', 400);

  const blocks = await getBlockState(userId, otherId);
  if (blocks.blockedByMe) throw fail('أنت حاظر هذا المستخدم. ألغِ الحظر لتتمكن من مراسلته', 403);
  if (blocks.blockedMe) throw fail('لا يمكنك مراسلة هذا المستخدم', 403);

  if (propertyId) {
    const [[property]] = await db.query(
      'SELECT owner_id, approval_status, availability_status, deleted_at FROM properties WHERE id = ?',
      [propertyId]
    );
    if (!property || property.deleted_at) throw fail('العقار غير موجود', 404);
    if (![Number(userId), Number(otherId)].includes(Number(property.owner_id))) {
      throw fail('هذا العقار لا يخص أحد طرفي المحادثة', 400);
    }
    if (me.role === 'student' && other.role !== 'owner') throw fail('محادثات العقارات تكون بين الطالب والمالك', 400);
    if (me.role === 'student' && (property.approval_status !== 'approved' || property.availability_status === 'rented')) {
      throw fail('هذا العقار مؤجر حاليًا أو غير متاح ولا يمكن بدء محادثة جديدة', 400);
    }
  }
  if (postId) {
    const [[post]] = await db.query('SELECT student_id, status FROM posts WHERE id = ?', [postId]);
    if (!post) throw fail('المنشور غير موجود', 404);
    if (![Number(userId), Number(otherId)].includes(Number(post.student_id))) {
      throw fail('هذا المنشور لا يخص أحد طرفي المحادثة', 400);
    }
    if (post.status !== 'active' && Number(post.student_id) !== Number(userId)) throw fail('هذا المنشور لم يعد متاحًا', 400);
  }
};

const isConversationContextDuplicate = (error) =>
  error?.code === 'ER_DUP_ENTRY'
  && /uq_conversation_context(?![a-z0-9_])/i.test(String(error.sqlMessage || error.message || ''));

export const getOrCreateConversation = async ({ user1Id, user2Id, propertyId = null, postId = null, actorId = null }) => {
  const existing = await findConversation({ user1Id, user2Id, propertyId, postId });
  if (existing) return { conversation: existing, created: false };
  if (!actorId) throw fail('تعذر تحديد منشئ المحادثة', 400);
  await assertCanConverse({
    userId: actorId,
    otherId: Number(actorId) === Number(user1Id) ? user2Id : user1Id,
    propertyId,
    postId,
  });

  let result;
  try {
    [result] = await db.query(
      `INSERT INTO conversations
       (user1_id, user2_id, property_id, post_id, property_context_id, post_context_id)
       VALUES (LEAST(?, ?), GREATEST(?, ?), ?, ?, ?, ?)`,
      [
        user1Id,
        user2Id,
        user1Id,
        user2Id,
        propertyId || null,
        postId || null,
        Number(propertyId) || 0,
        Number(postId) || 0,
      ]
    );
  } catch (error) {
    if (!isConversationContextDuplicate(error)) throw error;
    const racedConversation = await findConversation({ user1Id, user2Id, propertyId, postId });
    if (!racedConversation) throw error;
    return { conversation: racedConversation, created: false };
  }

  const [rows] = await db.query('SELECT * FROM conversations WHERE id = ?', [result.insertId]);
  if (!rows[0]) throw new Error('تعذر استرجاع المحادثة بعد إنشائها');
  return { conversation: rows[0], created: true };
};
