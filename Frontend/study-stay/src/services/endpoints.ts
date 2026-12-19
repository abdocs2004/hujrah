import api from './api';
import type {
  AppNotification, Conversation, Message, Meta, Post, Property, Rental, RentalRequest, RentalReviewStatus,
  ReviewsSummary, University, User,
} from '../types';

type Params = Record<string, string | number | boolean | undefined | null>;
const clean = (params?: Params) => {
  const out: Record<string, string | number | boolean> = {};
  Object.entries(params || {}).forEach(([key, value]) => {
    if (value !== undefined && value !== null && value !== '') out[key] = value;
  });
  return out;
};

export interface Page<T> { items: T[]; meta?: Meta }
export const getPage = async <T,>(url: string, params?: Params): Promise<Page<T>> => {
  const response = await api.get<T[]>(url, { params: clean(params) });
  const meta = (response as typeof response & { meta?: Meta }).meta;
  return { items: Array.isArray(response.data) ? response.data : [], meta };
};

// ---------- auth ----------
export const authApi = {
  me: async () => (await api.get<User>('/auth/me')).data,
  login: async (email: string, password: string) => (await api.post<{ token: string; user: User }>('/auth/login', { email, password })).data,
  register: async (payload: Record<string, unknown>) => (await api.post<{ token: string; user: User; warning?: string }>('/auth/register', payload)).data,
  google: async (idToken: string, extra?: Record<string, unknown>) =>
    (await api.post<{ token?: string; user?: User; needs_registration?: boolean; google_profile?: { name: string; email: string; profile_image: string | null } }>('/auth/google', { id_token: idToken, ...extra })).data,
  verifyEmail: async (code: string) => (await api.post<{ user: User }>('/auth/verify-email', { code })).data,
  resendVerification: async () => (await api.post<{ message: string }>('/auth/resend-verification')).data,
  forgotPassword: async (email: string) => (await api.post('/auth/forgot-password', { email })).data,
  resetPassword: async (payload: { email: string; code: string; new_password: string }) => (await api.post('/auth/reset-password', payload)).data,
  changePassword: async (payload: { current_password?: string; new_password: string }) => (await api.post<{ token: string; message: string }>('/auth/change-password', payload)).data,
  logoutAll: async () => (await api.post('/auth/logout-all')).data,
  requestEmailChange: async (payload: { new_email: string; password: string }) => (await api.post<{ message: string }>('/auth/change-email/request', payload)).data,
  confirmEmailChange: async (code: string) => (await api.post<{ token: string; user: User }>('/auth/change-email/confirm', { code })).data,
  deleteAccount: async (payload: { confirmation: string; password?: string }) => (await api.post('/auth/delete-account', payload)).data,
  requestVerification: async (note: string) => (await api.post<{ message: string }>('/auth/request-verification', { note })).data,
  publicUser: async (id: number) => (await api.get<User & { verified?: boolean }>(`/auth/user/${id}`)).data,
};

export const profileApi = {
  update: async (payload: Record<string, unknown>) => (await api.put<User>('/profile', payload)).data,
  uploadImage: async (file: File) => {
    const form = new FormData();
    form.append('profile_image', file);
    return (await api.post<User>('/profile/image', form)).data;
  },
};

export const universitiesApi = {
  list: async () => (await api.get<University[]>('/universities')).data,
};

// ---------- properties ----------
export interface PropertyFilters extends Params {
  search?: string; university_id?: number | string; max_distance_km?: number | string; city?: string;
  min_rent?: string | number; max_rent?: string | number; rooms?: string | number; bathrooms?: string | number;
  rental_type?: string; gender?: string; verified_owner?: string; sort?: string; page?: number; limit?: number;
}

export const propertiesApi = {
  search: (filters: PropertyFilters) => getPage<Property>('/properties', filters),
  get: async (id: number | string) => (await api.get<Property>(`/properties/${id}`)).data,
  mine: async () => (await api.get<Property[]>('/properties/owner/me')).data,
  stats: async () => (await api.get<OwnerStats>('/properties/owner/stats')).data,
  create: async (form: FormData) => (await api.post<{ propertyId: number; university_id: number; distance_km: number; message: string }>('/properties/with-images', form)).data,
  update: async (id: number, payload: Record<string, unknown>) => (await api.put<{ message: string; sent_to_review: boolean; approval_status: string }>(`/properties/${id}`, payload)).data,
  republish: async (id: number, form: FormData) => (await api.post<{ message: string }>(`/properties/${id}/republish`, form)).data,
  remove: async (id: number) => (await api.delete<{ message: string; mode: string }>(`/properties/${id}`)).data,
  addImages: async (id: number, files: File[]) => {
    const form = new FormData();
    files.forEach((file) => form.append('images', file));
    return (await api.post<{ message: string; sent_to_review: boolean; images: PropertyImage[] }>(`/properties/${id}/images`, form)).data;
  },
  removeImage: async (id: number, imageId: number) => (await api.delete<{ message: string; sent_to_review: boolean; images: PropertyImage[] }>(`/properties/${id}/images/${imageId}`)).data,
  imageRows: async (id: number) => (await api.get<Property>(`/properties/${id}`)).data.images ?? [],
  pause: async (id: number) => (await api.post(`/properties/${id}/pause`)).data,
  resume: async (id: number) => (await api.post(`/properties/${id}/resume`)).data,
  rentExternal: async (id: number, units: number, endDate?: string) => (await api.post(`/properties/${id}/rent-external`, { units_used: units, end_date: endDate || undefined })).data,
  endExternal: async (id: number) => (await api.post(`/properties/${id}/end-external`)).data,
  candidates: async (id: number) => (await api.get<Array<{ id: number; name: string; university_name: string | null }>>(`/properties/${id}/rental-candidates`)).data,
  reviews: async (id: number) => (await api.get<ReviewsSummary>(`/properties/${id}/reviews`)).data,
};

export interface PropertyImage { id: number; image_url: string }
export interface OwnerStats {
  properties: { total: number; approved: number; pending: number; rejected: number; needs_update: number; total_views: number };
  favorites: { total_favorites: number };
  messages: { total_messages: number; unread: number };
  reviews: { total_reviews: number; average_rating: number };
  rentals: { active_rentals: number; pending_rentals: number; pending_requests: number };
}

// ---------- favorites ----------
export const favoritesApi = {
  properties: async () => (await api.get<Property[]>('/favorites/properties')).data,
  addProperty: async (id: number) => (await api.post(`/favorites/property/${id}`)).data,
  removeProperty: async (id: number) => (await api.delete(`/favorites/property/${id}`)).data,
  posts: async () => (await api.get<Post[]>('/favorites/posts')).data,
  addPost: async (id: number) => (await api.post(`/favorites/post/${id}`)).data,
  removePost: async (id: number) => (await api.delete(`/favorites/post/${id}`)).data,
};

// ---------- community ----------
export interface PostFilters extends Params { university_id?: number | string; post_type?: string; budget_min?: string | number; budget_max?: string | number; city?: string; q?: string; gender?: string; page?: number; limit?: number }
export const postsApi = {
  list: (filters: PostFilters) => getPage<Post>('/posts', filters),
  get: async (id: number | string) => (await api.get<Post>(`/posts/${id}`)).data,
  mine: async () => (await api.get<Post[]>('/posts/mine')).data,
  create: async (payload: Record<string, unknown>) => (await api.post<{ postId: number }>('/posts', payload)).data,
  update: async (id: number, payload: Record<string, unknown>) => (await api.put(`/posts/${id}`, payload)).data,
  close: async (id: number) => (await api.patch(`/posts/${id}/close`)).data,
  remove: async (id: number) => (await api.delete(`/posts/${id}`)).data,
};

// ---------- chat ----------
export const chatApi = {
  conversations: async () => (await api.get<Conversation[]>('/chats', { params: { limit: 50 } })).data,
  conversation: async (id: number) => (await api.get<Conversation>(`/chats/${id}`)).data,
  start: async (payload: { user1_id: number; user2_id: number; property_id?: number | null; post_id?: number | null }) =>
    (await api.post<{ id: number }>('/chats/conversations', payload)).data,
  messages: async (id: number, beforeId?: number | null) =>
    (await api.get<{ messages: Message[]; next_before_id: number | null }>(`/chats/messages/${id}`, { params: clean({ before_id: beforeId, limit: 30 }) })).data,
  markRead: async (id: number) => (await api.post(`/chats/messages/read/${id}`)).data,
  send: async (payload: { conversation_id: number; message: string; client_id?: string }) => (await api.post<Message>('/chats', payload)).data,
  block: async (userId: number) => (await api.post(`/chats/block/${userId}`)).data,
  unblock: async (userId: number) => (await api.delete(`/chats/block/${userId}`)).data,
  blocked: async () => (await api.get<Array<{ id: number; name: string }>>('/chats/blocks/list')).data,
};

// ---------- rentals ----------
export const rentalsApi = {
  mine: async () => (await api.get<Rental[]>('/rentals/mine', { params: { limit: 50 } })).data,
  get: async (id: number | string) => (await api.get<Rental>(`/rentals/${id}`)).data,
  create: async (payload: { property_id: number; student_ids: number[]; start_date: string; end_date: string; rent_amount?: number; notes?: string }) =>
    (await api.post<{ rental_ids: number[] }>('/rentals', payload)).data,
  respond: async (id: number, accept: boolean) => (await api.post(`/rentals/${id}/respond`, { accept })).data,
  cancel: async (id: number) => (await api.post(`/rentals/${id}/cancel`)).data,
  endEarly: async (id: number, reason: string) => (await api.post(`/rentals/${id}/end-early`, { reason })).data,
  proposeExtension: async (id: number, newEndDate: string) => (await api.post(`/rentals/${id}/extensions`, { new_end_date: newEndDate })).data,
  respondExtension: async (extensionId: number, accept: boolean) => (await api.post(`/rentals/extensions/${extensionId}/respond`, { accept })).data,
  endExternal: async (propertyRentalId: number) => (await api.post(`/rentals/${propertyRentalId}/end-external`)).data,
  pendingCount: async () => (await api.get<{ count: number }>('/rentals/pending-count')).data.count,
  reviewStatus: async (id: number) => (await api.get<RentalReviewStatus>(`/rentals/${id}/reviews-status`)).data,
  submitReview: async (id: number, payload: { rating: number; comment?: string }) => (await api.post(`/rentals/${id}/reviews`, payload)).data,
  requestCreate: async (payload: { property_id: number; start_date: string; end_date: string; message?: string }) =>
    (await api.post<{ request_id: number; message: string }>('/rentals/requests', payload)).data,
  myRequests: async () => (await api.get<RentalRequest[]>('/rentals/requests/mine')).data,
  incomingRequests: async (params?: Params) => (await api.get<RentalRequest[]>('/rentals/requests/incoming', { params: clean(params) })).data,
  respondRequest: async (id: number, payload: { approve: boolean; reason?: string; rent_amount?: number }) => (await api.post(`/rentals/requests/${id}/respond`, payload)).data,
  cancelRequest: async (id: number) => (await api.post(`/rentals/requests/${id}/cancel`)).data,
};

// ---------- notifications / reviews / reports ----------
export const notificationsApi = {
  list: async () => (await api.get<AppNotification[]>('/notifications', { params: { limit: 50 } })).data,
  unread: async () => (await api.get<{ unread_count: number }>('/notifications/unread-count')).data.unread_count,
  read: async (id: number) => (await api.post(`/notifications/${id}/read`)).data,
  readAll: async () => (await api.post('/notifications/read-all')).data,
  remove: async (id: number) => (await api.delete(`/notifications/${id}`)).data,
};

export const reviewsApi = {
  forUser: async (id: number) => (await api.get<ReviewsSummary>(`/users/${id}/reviews`)).data,
};

export const reportsApi = {
  create: async (payload: { target_type: 'post' | 'property' | 'user' | 'review'; target_id: number; reason: string; details?: string; review_type?: 'legacy' | 'rental' }) =>
    (await api.post('/reports', payload)).data,
};

// ---------- admin ----------
export interface AdminStats {
  users: { total_users: number; students: number; owners: number; admins: number };
  properties: { total_properties: number; pending_properties: number; approved_properties: number; rejected_properties: number };
  posts: { total_posts: number; active_posts: number; hidden_posts: number; closed_posts: number };
  reports: { pending_reports: number };
  messages: { total_messages: number; today_messages: number };
  rentals: { active_rentals: number; ended_rentals: number; pending_rentals: number; properties_needing_update: number; ending_in_7_days: number; pending_rental_requests: number };
  moderation: { pending_verifications: number; edited_waiting: number };
  by_university: Array<{ id: number; name: string; properties: number }>;
}

export const adminApi = {
  stats: async () => (await api.get<AdminStats>('/admin/stats')).data,
  activity: async () => (await api.get<{ recentUsers: Array<{ id: number; name: string; role: string; created_at: string }>; recentProperties: Array<{ id: number; title: string; approval_status: string; created_at: string }> }>('/admin/activity')).data,
  users: (params: Params) => getPage<AdminUser>('/admin/users', params),
  user: async (id: number) => (await api.get<AdminUser>(`/admin/users/${id}`)).data,
  suspend: async (id: number, reason: string) => (await api.post(`/admin/users/${id}/suspend`, { reason })).data,
  activate: async (id: number) => (await api.post(`/admin/users/${id}/activate`)).data,
  removeUser: async (id: number) => (await api.delete(`/admin/users/${id}`)).data,
  decideVerification: async (id: number, decision: 'verified' | 'rejected' | 'pending', note?: string) => (await api.post(`/admin/users/${id}/verification`, { decision, note })).data,
  properties: (params: Params) => getPage<AdminProperty>('/admin/properties', params),
  property: async (id: number) => (await api.get<AdminPropertyDetail>(`/admin/properties/${id}`)).data,
  approve: async (id: number) => (await api.post(`/admin/properties/${id}/approve`)).data,
  reject: async (id: number, reason: string) => (await api.post(`/admin/properties/${id}/reject`, { reason })).data,
  removeProperty: async (id: number, reason: string) => (await api.delete(`/admin/properties/${id}`, { data: { reason } })).data,
  posts: (params: Params) => getPage<AdminPost>('/admin/posts', params),
  hidePost: async (id: number, reason: string) => (await api.post(`/admin/posts/${id}/hide`, { reason })).data,
  showPost: async (id: number) => (await api.post(`/admin/posts/${id}/show`)).data,
  removePost: async (id: number, reason: string) => (await api.delete(`/admin/posts/${id}`, { data: { reason } })).data,
  reports: (params: Params) => getPage<AdminReport>('/admin/reports', params),
  reviewReport: async (id: number, action: 'dismiss' | 'remove_target' | 'suspend_user') => (await api.post(`/admin/reports/${id}/review`, { action })).data,
  reviews: (params: Params) => getPage<AdminReview>('/admin/reviews', params),
  removeReview: async (id: string, reviewType?: string) => (await api.post(`/admin/reviews/${id}/remove`, { review_type: reviewType })).data,
  rentals: (params: Params) => getPage<AdminRental>('/admin/rentals', params),
  conversations: (params: Params) => getPage<AdminConversation>('/admin/conversations', params),
  conversationMessages: async (id: number, reason: string) =>
    (await api.get<Array<{ id: number; sender_id: number; sender_name: string; message: string; created_at: string }>>(`/admin/conversations/${id}/messages`, { params: { reason } })).data,
  universities: async () => (await api.get<Array<University & { properties: number }>>('/admin/universities')).data,
  updateUniversity: async (id: number, payload: Record<string, unknown>) => (await api.put(`/admin/universities/${id}`, payload)).data,
  auditLog: (params: Params) => getPage<AuditRow>('/admin/audit-log', params),
  emailQueue: (params: Params) => getPage<EmailRow>('/admin/email-queue', params),
};

export interface AdminUser {
  id: number; name: string; email: string; role: string; phone: string | null; university: string | null; is_suspended: number;
  suspension_reason: string | null; verification_status: string; verification_note?: string | null; verification_requested_at: string | null;
  email_verified: number; created_at: string; bio?: string | null; properties?: number; posts?: number; reports_against?: number; rentals?: number;
}
export interface AdminProperty {
  id: number; title: string; city: string; address: string; rent: number | string; rental_type: string; total_units: number;
  approval_status: string; availability_status: string; rejection_reason: string | null; republish_count: number; created_at: string;
  is_republish: number; is_edit: number; image_count: number; main_image: string | null; university_name: string | null; distance_km: number | null;
  owner_id: number; owner_name: string; owner_email: string; owner_verified: number;
}
export interface AdminPropertyDetail extends AdminProperty {
  description: string; rooms: number; bathrooms: number; size: number; features: string[] | string | null; latitude: number | null; longitude: number | null;
  owner_phone: string | null; republish_snapshot: Record<string, unknown> | null; current_images: Array<{ id: number; image_url: string }>; archived_images: Array<{ id: number; image_url: string }>;
  gender_policy: string;
  current_data?: Record<string, unknown>;
}
export interface AdminPost { id: number; student_id: number; post_type: string; status: string; city: string; budget: number | string; group_size: number; spots_available: number | null; description: string; created_at: string; student_name: string; university: string | null }
export interface AdminReport {
  id: number; reporter_name: string; target_type: string; target_key: string; reason: string; details: string | null; status: string; created_at: string;
  post_description?: string | null; property_title?: string | null; reported_user_name?: string | null; review_rating?: number | null; review_comment?: string | null;
  review_author_name?: string | null; review_target_name?: string | null; property_id?: number | null; post_id?: number | null; reported_user_id?: number | null;
}
export interface AdminReview { id: string; review_type: string; rating: number; comment: string | null; status: string; reviewer_name: string; reviewee_name: string; created_at: string; direction?: string }
export interface AdminRental { id: number; property_id: number; property_title: string; owner_name: string; students: string | null; source: string; status: string; rent_amount: number | string | null; start_date: string | null; end_date: string | null; ended_early_at: string | null; end_reason: string | null; created_at: string }
export interface AdminConversation { id: number; user1_name: string; user2_name: string; property_title: string | null; message_count: number; created_at: string }
export interface AuditRow { id: number; action: string; target_type: string; target_id: number | null; reason: string | null; admin_name: string | null; created_at: string; meta: unknown }
export interface EmailRow { id: number; to_email: string; template: string; status: string; attempts: number; last_error: string | null; created_at: string; sent_at: string | null }
