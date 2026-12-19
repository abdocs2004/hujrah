import { z } from 'zod';

export const registerSchema = z.object({
  body: z.object({
    name: z.string({ message: 'الاسم مطلوب' }).trim().min(2, 'الاسم يجب ألا يقل عن حرفين').max(100, 'الاسم لا يتجاوز 100 حرف'),
    email: z.string({ message: 'البريد الإلكتروني مطلوب' }).trim().email('البريد الإلكتروني غير صالح').max(255, 'البريد الإلكتروني طويل جداً'),
    password: z.string({ message: 'كلمة المرور مطلوبة' }).min(8, 'كلمة المرور يجب أن تكون 8 أحرف على الأقل').max(128, 'كلمة المرور طويلة جدًا')
      .refine((value) => /[A-Za-z\u0600-\u06FF]/.test(value) && /\d/.test(value), 'كلمة المرور يجب أن تحتوي على حروف وأرقام'),
    gender: z.enum(['male', 'female']).optional(),
    phone: z.string({ message: 'رقم الهاتف مطلوب' }).trim().min(7, 'رقم الهاتف غير صالح').max(20, 'رقم الهاتف طويل جداً'),
    role: z.enum(['student', 'owner'], { message: 'نوع الحساب يجب أن يكون طالباً أو مالكاً' }),
    university_id: z.coerce.number().int().positive('الجامعة غير صالحة').optional(),
  }),
});

export const loginSchema = z.object({
  body: z.object({
    email: z.string({ message: 'البريد الإلكتروني مطلوب' }).trim().email('البريد الإلكتروني غير صالح'),
    password: z.string({ message: 'كلمة المرور مطلوبة' }).min(1, 'كلمة المرور مطلوبة'),
  }),
});

export const verifyEmailSchema = z.object({
  body: z.object({ code: z.string().regex(/^\d{6}$/, 'كود التفعيل يجب أن يتكون من 6 أرقام') }),
});
export const forgotPasswordSchema = z.object({
  body: z.object({ email: z.string().trim().email('البريد الإلكتروني غير صالح') }),
});
export const resetPasswordSchema = z.object({
  body: z.object({
    email: z.string().trim().email('البريد الإلكتروني غير صالح'),
    code: z.string().regex(/^\d{6}$/, 'كود الاستعادة يجب أن يتكون من 6 أرقام'),
    new_password: z.string().min(8, 'كلمة المرور يجب أن تكون 8 أحرف على الأقل').max(128)
      .refine((value) => /[A-Za-z\u0600-\u06FF]/.test(value) && /\d/.test(value), 'كلمة المرور يجب أن تحتوي على حروف وأرقام'),
  }),
});

const requiredNumber = (message) =>
  z.preprocess(
    (value) => (value === undefined || value === '' ? undefined : Number(value)),
    z.number({ message }).finite(message)
  );

const requiredPositiveInteger = (message) =>
  requiredNumber(message)
    .refine((value) => Number.isInteger(value), message)
    .refine((value) => value > 0, message);

const booleanInput = z.preprocess(
  (value) => (value === 'true' || value === true ? true : value === 'false' || value === false ? false : value),
  z.boolean()
);
const featuresInput = z.preprocess((value) => {
  if (typeof value !== 'string') return value;
  try {
    return JSON.parse(value);
  } catch {
    return value;
  }
}, z.array(z.string().max(100)).max(50, 'عدد المرافق يتجاوز الحد المسموح'));

// ================= PROPERTY SCHEMAS =================
const coordinate = (min, max, message) => z.preprocess(
  (value) => (value === undefined || value === null || value === '' ? undefined : Number(value)),
  z.number({ message }).finite(message).min(min, message).max(max, message)
);
const rentalTypeEnum = z.enum(['whole', 'per_room', 'per_bed'], { message: 'نوع التأجير غير صالح' });
const genderPolicyEnum = z.enum(['any', 'male', 'female'], { message: 'تخصيص السكن غير صالح' });
const propertyTextFields = {
  title: z.string({ message: 'عنوان العقار مطلوب' }).trim().min(3, 'عنوان العقار يجب أن يكون 3 أحرف على الأقل').max(200, 'عنوان العقار لا يتجاوز 200 حرف'),
  description: z.string({ message: 'وصف العقار مطلوب' }).trim().min(10, 'وصف العقار يجب ألا يقل عن 10 أحرف').max(3000, 'وصف العقار لا يتجاوز 3000 حرف'),
  city: z.string({ message: 'المدينة مطلوبة' }).trim().min(2, 'اسم المدينة قصير جدًا').max(100, 'اسم المدينة لا يتجاوز 100 حرف'),
  address: z.string({ message: 'العنوان التفصيلي مطلوب' }).trim().min(3, 'العنوان قصير جدًا').max(255, 'العنوان لا يتجاوز 255 حرفًا'),
};
const propertyNumberFields = {
  rent: requiredNumber('قيمة الإيجار مطلوبة ويجب أن تكون رقمًا')
    .refine((value) => value > 0, 'قيمة الإيجار يجب أن تكون أكبر من صفر')
    .refine((value) => value <= 500000, 'قيمة الإيجار تتجاوز الحد المنطقي (500,000 ج.م)'),
  rooms: z.coerce.number().int('عدد الغرف يجب أن يكون عددًا صحيحًا').min(1, 'عدد الغرف لا يقل عن 1').max(50, 'عدد الغرف لا يتجاوز 50').default(1),
  bathrooms: z.coerce.number().int('عدد الحمامات يجب أن يكون عددًا صحيحًا').min(1, 'عدد الحمامات لا يقل عن 1').max(20, 'عدد الحمامات لا يتجاوز 20').default(1),
  halls: z.coerce.number().int('عدد الصالات يجب أن يكون عددًا صحيحًا').min(0, 'عدد الصالات لا يكون سالبًا').max(20, 'عدد الصالات لا يتجاوز 20').default(0),
  size: z.coerce.number().int('المساحة يجب أن تكون عددًا صحيحًا').min(0, 'المساحة لا تكون سالبة').max(5000, 'المساحة لا تتجاوز 5000 م²').default(0),
  rental_type: rentalTypeEnum.default('whole'),
  total_units: z.coerce.number().int().min(1, 'عدد الوحدات لا يقل عن 1').max(20, 'عدد الوحدات لا يتجاوز 20').default(1),
  gender_policy: genderPolicyEnum.default('any'),
};
const wholeUnitsCheck = (body, ctx) => {
  if (body.rental_type === 'whole' && body.total_units !== 1) {
    ctx.addIssue({ code: z.ZodIssueCode.custom, path: ['total_units'], message: 'العقار الكامل له وحدة واحدة' });
  }
};

// إنشاء عقار (multipart مع الصور). الجامعة تُحدد تلقائيًا من الموقع.
export const createPropertySchema = z.object({
  body: z.object({
    ...propertyTextFields,
    ...propertyNumberFields,
    latitude: coordinate(21.5, 31.9, 'حدّد موقع العقار على الخريطة'),
    longitude: coordinate(24.5, 36.9, 'حدّد موقع العقار على الخريطة'),
    features: featuresInput.optional(),
  }).superRefine(wholeUnitsCheck),
});

export const updatePropertySchema = z.object({
  params: z.object({ id: z.coerce.number().int().positive('معرّف العقار غير صالح') }),
  body: z.object({
    title: propertyTextFields.title.optional(),
    description: propertyTextFields.description.optional(),
    city: propertyTextFields.city.optional(),
    address: propertyTextFields.address.optional(),
    latitude: coordinate(21.5, 31.9, 'الموقع غير صالح').optional(),
    longitude: coordinate(24.5, 36.9, 'الموقع غير صالح').optional(),
    rent: propertyNumberFields.rent.optional(),
    rooms: z.coerce.number().int().min(1).max(50).optional(),
    bathrooms: z.coerce.number().int().min(1).max(20).optional(),
    halls: z.coerce.number().int().min(0).max(20).optional(),
    size: z.coerce.number().int().min(0).max(5000).optional(),
    features: z.array(z.string().max(100)).max(50).optional(),
    rental_type: rentalTypeEnum.optional(),
    total_units: z.coerce.number().int().min(1).max(20).optional(),
    gender_policy: genderPolicyEnum.optional(),
  }).superRefine((body, ctx) => {
    if (body.rental_type === 'whole' && body.total_units !== undefined && body.total_units !== 1) {
      ctx.addIssue({ code: z.ZodIssueCode.custom, path: ['total_units'], message: 'العقار الكامل له وحدة واحدة' });
    }
    if ((body.latitude === undefined) !== (body.longitude === undefined)) {
      ctx.addIssue({ code: z.ZodIssueCode.custom, path: ['latitude'], message: 'أرسل خط العرض وخط الطول معًا' });
    }
  }),
});

export const republishPropertySchema = z.object({
  params: z.object({ id: z.coerce.number().int().positive('معرّف العقار غير صالح') }),
  body: z.object({
    ...propertyTextFields,
    ...propertyNumberFields,
    latitude: coordinate(21.5, 31.9, 'حدّد موقع العقار على الخريطة'),
    longitude: coordinate(24.5, 36.9, 'حدّد موقع العقار على الخريطة'),
    features: featuresInput.optional(),
    confirm_reviewed: booleanInput,
  }).superRefine((body, ctx) => {
    wholeUnitsCheck(body, ctx);
    if (!body.confirm_reviewed) {
      ctx.addIssue({ code: z.ZodIssueCode.custom, path: ['confirm_reviewed'], message: 'أكد مراجعة بيانات العقار قبل إعادة النشر' });
    }
  }),
});

export const adminPropertyIdSchema = z.object({
  params: z.object({ id: z.coerce.number().int().positive('معرّف العقار غير صالح') }),
});

export const rejectPropertySchema = z.object({
  params: z.object({ id: z.coerce.number().int().positive('معرّف العقار غير صالح') }),
  body: z.object({
    reason: z.string({ message: 'سبب الرفض مطلوب' }).trim().min(5, 'اكتب سبب الرفض بوضوح (5 أحرف على الأقل)').max(1000, 'سبب الرفض طويل جدًا'),
  }),
});

const dateOnly = (message) => z.string({ message }).regex(/^\d{4}-\d{2}-\d{2}$/, 'التاريخ يجب أن يكون بصيغة YYYY-MM-DD');

export const createRentalSchema = z.object({
  body: z.object({
    property_id: requiredPositiveInteger('معرّف العقار مطلوب'),
    student_ids: z.array(requiredPositiveInteger('معرّف الطالب غير صالح')).min(1, 'اختر طالباً واحداً على الأقل').max(20, 'الحد الأقصى 20 طالباً'),
    start_date: dateOnly('تاريخ البداية مطلوب'),
    end_date: dateOnly('تاريخ النهاية مطلوب'),
    rent_amount: z.coerce.number().positive('قيمة الإيجار غير صالحة').max(500000).optional(),
    notes: z.string().trim().max(500, 'الملاحظات لا تتجاوز 500 حرف').optional(),
  }).superRefine((body, ctx) => {
    if (new Set(body.student_ids).size !== body.student_ids.length) {
      ctx.addIssue({ code: z.ZodIssueCode.custom, path: ['student_ids'], message: 'لا يمكن تكرار الطالب' });
    }
  }),
});

export const rentalResponseSchema = z.object({
  params: z.object({ id: z.coerce.number().int().positive() }),
  body: z.object({ accept: booleanInput }),
});

export const rentalIdSchema = z.object({
  params: z.object({ id: z.coerce.number().int().positive() }),
});

export const externalRentalSchema = z.object({
  params: z.object({ id: z.coerce.number().int().positive() }),
  body: z.object({
    units_used: requiredPositiveInteger('عدد الوحدات مطلوب').refine((value) => value <= 20, 'عدد الوحدات غير منطقي'),
    end_date: dateOnly('تاريخ النهاية غير صالح').optional().nullable(),
  }),
});

// ================= POST SCHEMAS =================
export const createPostSchema = z.object({
  body: z.object({
    post_type: z.enum(['have_room', 'need_room'], { message: 'نوع المنشور غير صالح' }),
    university_id: requiredPositiveInteger('الجامعة مطلوبة'),
    city: z
      .string({ message: 'المدينة مطلوبة' })
      .trim()
      .min(2, 'اسم المدينة قصير جداً')
      .max(100, 'اسم المدينة لا يتجاوز 100 حرف'),
    preferred_area: z.string().trim().max(150, 'المنطقة لا تتجاوز 150 حرف').optional().or(z.literal('')),
    budget: requiredNumber('الميزانية مطلوبة ويجب أن تكون رقماً')
      .refine((value) => value > 0, 'الميزانية يجب أن تكون أكبر من صفر')
      .refine((value) => value <= 500000, 'الميزانية تتجاوز الحد الأقصى المنطقي (500,000 ج.م)'),
    rooms: z.coerce.number().int().min(1, 'عدد الغرف لا يقل عن 1').max(20).default(1),
    bathrooms: z.coerce.number().int().min(1, 'عدد الحمامات لا يقل عن 1').max(10).default(1),
    area: z.coerce.number().int().min(0).max(2000).default(0),
    description: z
      .string({ message: 'وصف الطلب مطلوب' })
      .trim()
      .min(10, 'وصف الطلب يجب ألا يقل عن 10 أحرف')
      .max(3000, 'وصف الطلب لا يمكن أن يتجاوز 3000 حرف'),
    spots_available: z.coerce.number().int().min(1, 'عدد الأماكن يجب أن يكون أكبر من صفر').max(50).optional(),
    group_size: z.coerce.number().int().min(1, 'حجم المجموعة لا يقل عن 1').max(20, 'حجم المجموعة لا يتجاوز 20').default(1),
    gender_preference: z.enum(['any', 'male', 'female'], { message: 'تفضيل النوع غير صالح' }).default('any'),
    show_phone: booleanInput.default(false),
    property_id: z.coerce.number().int().positive().nullable().optional(),
  }).superRefine((body, context) => {
    if (body.post_type === 'have_room' && !body.spots_available) {
      context.addIssue({ code: 'custom', path: ['spots_available'], message: 'عدد الأماكن مطلوب لمنشور لدي سكن' });
    }
  }),
});

export const updatePostSchema = z.object({
  params: z.object({
    id: z.coerce.number().int().positive('معرّف المنشور غير صالح'),
  }),
  body: z.object({
    university_id: z.coerce.number().int().positive().optional().nullable(),
    post_type: z.enum(['have_room', 'need_room']).optional(),
    city: z.string().trim().min(2).max(100).optional(),
    preferred_area: z.string().trim().max(150).optional(),
    budget: z.coerce.number().positive().max(500000).optional(),
    rooms: z.coerce.number().int().min(1).max(20).optional(),
    bathrooms: z.coerce.number().int().min(1).max(10).optional(),
    area: z.coerce.number().int().min(0).max(2000).optional(),
    description: z.string().trim().min(10).max(3000).optional(),
    property_id: z.coerce.number().int().positive().nullable().optional(),
    status: z.enum(['active', 'closed'], {
      message: "حالة الطلب يجب أن تكون 'active' أو 'closed'",
    }).optional(),
    spots_available: z.coerce.number().int().min(1).max(50).nullable().optional(),
    group_size: z.coerce.number().int().min(1).max(20).optional(),
    gender_preference: z.enum(['any', 'male', 'female']).optional(),
    show_phone: booleanInput.optional(),
  }),
});

export const postQuerySchema = z.object({
  query: z.object({
    university_id: z.coerce.number().int().positive('الجامعة غير صالحة').optional(),
    post_type: z.enum(['have_room', 'need_room'], { message: 'نوع المنشور غير صالح' }).optional(),
    budget_min: z.coerce.number().finite().min(0, 'الميزانية الدنيا غير صالحة').optional(),
    budget_max: z.coerce.number().finite().min(0, 'الميزانية القصوى غير صالحة').optional(),
    city: z.string().trim().max(100, 'اسم المدينة طويل جداً').optional(),
    q: z.string().trim().max(200, 'نص البحث طويل جداً').optional(),
    gender: z.enum(['male', 'female']).optional(),
  }),
});

export const reportSchema = z.object({
  body: z.object({
    target_type: z.enum(['post', 'property', 'user', 'review'], { message: 'نوع البلاغ غير صالح' }),
    target_id: requiredPositiveInteger('معرّف الهدف مطلوب'),
    review_type: z.enum(['legacy', 'rental'], { message: 'نوع التقييم غير صالح' }).optional(),
    reason: z.enum(['spam', 'fake', 'inappropriate', 'scam', 'other'], { message: 'سبب البلاغ غير صالح' }),
    details: z.string().trim().max(1000, 'تفاصيل البلاغ لا تتجاوز 1000 حرف').optional(),
  }),
});

export const reviewReportSchema = z.object({
  params: z.object({ id: z.coerce.number().int().positive('معرّف البلاغ غير صالح') }),
  body: z.object({
    action: z.enum(['dismiss', 'remove_target', 'suspend_user'], { message: 'إجراء البلاغ غير صالح' }),
  }),
});

// ================= PROFILE SCHEMAS =================
export const updateProfileSchema = z.object({
  body: z.object({
    name: z
      .string({ message: 'الاسم مطلوب' })
      .trim()
      .min(2, 'الاسم يجب ألا يقل عن حرفين')
      .max(100, 'الاسم لا يمكن أن يتجاوز 100 حرف'),
    phone: z
      .string({ message: 'رقم الهاتف مطلوب' })
      .trim()
      .regex(/^(\+?\d{1,4}[\s-]?)?\(?\d{1,4}\)?[\s-]?\d{3,14}$/, 'صيغة رقم الهاتف غير صالحة')
      .max(20, 'رقم الهاتف لا يتجاوز 20 حرفاً'),
    university_id: z.coerce.number().int().positive().optional().nullable(),
    bio: z.string().trim().max(1000, 'النبذة التعريفية لا تتجاوز 1000 حرف').optional().nullable(),
    gender: z.enum(['male', 'female']).optional().nullable(),
    email_notifications: z.boolean().optional(),
  }),
});

export const deviceTokenSchema = z.object({
  body: z.object({
    fcm_token: z.string().trim().min(1, 'رمز الجهاز مطلوب').max(512, 'رمز الجهاز طويل جداً'),
    device_type: z.enum(['android', 'ios', 'web'], { message: 'نوع الجهاز غير صالح' }),
  }),
});

// ================= CHAT SCHEMAS =================
export const sendMessageSchema = z.object({
  body: z.object({
    message: z
      .string({ message: 'نص الرسالة مطلوب' })
      .trim()
      .min(1, 'الرسالة لا يمكن أن تكون فارغة')
      .max(2000, 'الرسالة لا يمكن أن تتجاوز 2000 حرف'),
    conversation_id: z.coerce.number().int().positive().optional().nullable(),
    receiver_id: z.coerce.number().int().positive().optional().nullable(),
    client_id: z.string().trim().min(1).max(100).optional(),
  }),
});

export const createConversationSchema = z.object({
  body: z.object({
    user1_id: requiredPositiveInteger('معرّف الطرف الأول مطلوب'),
    user2_id: requiredPositiveInteger('معرّف الطرف الثاني مطلوب'),
    property_id: z.coerce.number().int().positive().optional().nullable(),
    post_id: z.coerce.number().int().positive().optional().nullable(),
  }),
});

// ================= REVIEW SCHEMAS =================
export const createReviewSchema = z.object({
  body: z.object({
    owner_id: requiredPositiveInteger('معرّف المالك مطلوب'),
    property_id: z.coerce.number().int().positive().optional().nullable(),
    rating: requiredNumber('التقييم مطلوب ويجب أن يكون رقماً')
      .refine((value) => Number.isInteger(value), 'التقييم يجب أن يكون عدداً صحيحاً')
      .refine((value) => value >= 1, 'التقييم لا يقل عن نجمة واحدة')
      .refine((value) => value <= 5, 'التقييم لا يزيد عن 5 نجوم'),
    comment: z.string().trim().max(1000, 'التعليق لا يمكن أن يتجاوز 1000 حرف').optional().nullable(),
  }),
});

export const rentalReviewSchema = z.object({
  params: z.object({
    id: z.coerce.number().int().positive('معرّف الإيجار غير صالح'),
  }),
  body: z.object({
    rating: z.coerce.number()
      .int('التقييم يجب أن يكون عددًا صحيحًا')
      .min(1, 'التقييم لا يقل عن نجمة واحدة')
      .max(5, 'التقييم لا يزيد عن 5 نجوم'),
    comment: z.string().trim().max(1000, 'التعليق لا يمكن أن يتجاوز 1000 حرف').optional().nullable(),
  }),
});

export const rentalReviewIdSchema = z.object({
  params: z.object({
    id: z.coerce.number().int().positive('معرّف الإيجار غير صالح'),
  }),
});

export const userReviewsSchema = z.object({
  params: z.object({
    id: z.coerce.number().int().positive('معرّف المستخدم غير صالح'),
  }),
});

export const propertyReviewsSchema = z.object({
  params: z.object({
    id: z.coerce.number().int().positive('معرّف العقار غير صالح'),
  }),
});

export const adminRentalReviewsSchema = z.object({
  query: z.object({
    status: z.enum(['hidden', 'visible', 'removed'], { message: 'حالة التقييم غير صالحة' }).optional(),
  }),
});

export const adminRentalReviewIdSchema = z.object({
  params: z.object({
    id: z.coerce.number().int().positive('معرّف التقييم غير صالح'),
  }),
  body: z.object({
    review_type: z.enum(['legacy', 'rental']).optional(),
  }).optional(),
});

// ================= ADMIN SCHEMAS =================
const reasonField = (min = 5) => z.string({ message: 'السبب مطلوب' }).trim().min(min, `اكتب سببًا واضحًا (${min} أحرف على الأقل)`).max(500, 'السبب طويل جدًا');
const idParam = z.object({ id: z.coerce.number().int().positive('المعرّف غير صالح') });

export const adminReasonSchema = z.object({ params: idParam, body: z.object({ reason: reasonField() }) });
export const adminOptionalReasonSchema = z.object({ params: idParam, body: z.object({ reason: z.string().trim().max(500).optional() }).optional().default({}) });
export const adminConversationSchema = z.object({
  params: idParam,
  query: z.object({ reason: reasonField(8) }),
});
export const adminVerificationDecisionSchema = z.object({
  params: idParam,
  body: z.object({
    decision: z.enum(['verified', 'rejected', 'pending'], { message: 'القرار غير صالح' }),
    note: z.string().trim().max(500).optional(),
  }),
});
export const adminUniversitySchema = z.object({
  params: idParam,
  body: z.object({
    name: z.string().trim().min(2).max(150).optional(),
    city: z.string().trim().min(2).max(100).optional(),
    latitude: coordinate(21.5, 31.9, 'خط العرض غير صالح').optional(),
    longitude: coordinate(24.5, 36.9, 'خط الطول غير صالح').optional(),
  }),
});

// ================= RENTAL REQUEST / LIFECYCLE SCHEMAS =================
export const createRentalRequestSchema = z.object({
  body: z.object({
    property_id: requiredPositiveInteger('معرّف العقار مطلوب'),
    units_requested: z.coerce.number().int().min(1, 'عدد الأماكن لا يقل عن 1').max(20).default(1),
    start_date: dateOnly('تاريخ البداية مطلوب'),
    end_date: dateOnly('تاريخ النهاية مطلوب'),
    message: z.string().trim().max(500, 'الرسالة لا تتجاوز 500 حرف').optional(),
  }),
});
export const respondRentalRequestSchema = z.object({
  params: idParam,
  body: z.object({
    approve: booleanInput,
    reason: z.string().trim().max(300, 'السبب لا يتجاوز 300 حرف').optional(),
    rent_amount: z.coerce.number().positive().max(500000).optional(),
  }),
});
export const endRentalEarlySchema = z.object({
  params: idParam,
  body: z.object({ reason: reasonField(3) }),
});
export const proposeExtensionSchema = z.object({
  params: idParam,
  body: z.object({ new_end_date: dateOnly('تاريخ النهاية الجديد مطلوب') }),
});
export const respondExtensionSchema = z.object({
  params: idParam,
  body: z.object({ accept: booleanInput }),
});

// ================= ACCOUNT SCHEMAS =================
const strongPassword = z.string({ message: 'كلمة المرور مطلوبة' })
  .min(8, 'كلمة المرور يجب أن تكون 8 أحرف على الأقل')
  .max(128, 'كلمة المرور طويلة جدًا')
  .refine((value) => /[A-Za-z\u0600-\u06FF]/.test(value) && /\d/.test(value), 'كلمة المرور يجب أن تحتوي على حروف وأرقام');
export { strongPassword };
export const changePasswordSchema = z.object({
  body: z.object({ current_password: z.string().optional(), new_password: strongPassword }),
});
export const changeEmailRequestSchema = z.object({
  body: z.object({
    new_email: z.string().trim().toLowerCase().email('البريد الإلكتروني غير صالح').max(100),
    password: z.string().min(1, 'كلمة المرور مطلوبة'),
  }),
});
export const changeEmailConfirmSchema = z.object({
  body: z.object({ code: z.string().regex(/^\d{6}$/, 'الكود يجب أن يتكون من 6 أرقام') }),
});
export const deleteAccountSchema = z.object({
  body: z.object({
    confirmation: z.literal('حذف حسابي', { message: 'اكتب العبارة «حذف حسابي» للتأكيد' }),
    password: z.string().optional(),
  }),
});
export const blockUserSchema = z.object({ params: z.object({ userId: z.coerce.number().int().positive() }) });
export const verificationRequestSchema = z.object({
  body: z.object({ note: z.string().trim().min(10, 'اكتب نبذة تثبت ملكيتك أو إدارتك للعقارات (10 أحرف على الأقل)').max(500) }),
});
