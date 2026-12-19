export type Role = 'student' | 'owner' | 'admin';
export type Gender = 'male' | 'female';

export interface User {
  id: number;
  name: string;
  email: string;
  role: Role;
  phone?: string | null;
  university?: string | null;
  university_id?: number | null;
  bio?: string | null;
  profile_image?: string | null;
  gender?: Gender | null;
  verification_status?: 'pending' | 'verified' | 'rejected' | null;
  verification_note?: string | null;
  verification_requested_at?: string | null;
  email_verified?: boolean;
  email_notifications?: boolean;
  has_password?: boolean;
  google_linked?: boolean;
  created_at?: string;
}

export interface University {
  id: number;
  name: string;
  slug: string;
  city: string;
  latitude: number | null;
  longitude: number | null;
}

export interface NearbyUniversity { id: number; name: string; latitude: number; longitude: number; distance_km: number }

export interface Property {
  id: number;
  owner_id: number;
  title: string;
  description: string;
  city: string;
  address: string;
  rent: number | string;
  rooms: number;
  bathrooms: number;
  halls: number;
  size: number;
  latitude: number | null;
  longitude: number | null;
  distance_km: number | null;
  distance_university?: string | null;
  university_id: number | null;
  university_name?: string | null;
  rental_type: 'whole' | 'per_room' | 'per_bed';
  gender_policy: 'any' | 'male' | 'female';
  total_units: number;
  available_units: number;
  approval_status: 'pending' | 'approved' | 'rejected';
  availability_status: 'available' | 'paused' | 'rented' | 'needs_update';
  rejection_reason?: string | null;
  republish_count?: number;
  features: string[];
  views?: number;
  main_image?: string | null;
  images?: string[];
  image_rows?: Array<{ id: number; image_url: string }>;
  owner_name?: string;
  owner_phone?: string;
  owner_email?: string;
  owner_verified?: boolean;
  owner_joined_at?: string;
  average_rating: number | string;
  review_count: number | string;
  is_favorite?: boolean;
  my_rental?: { id: number; status: string; tenant_status: string } | null;
  my_request?: { id: number; status: string; start_date: string; end_date: string } | null;
  nearby_universities?: NearbyUniversity[];
  current_rentals?: Array<{ id: number; student_id: number | null; student_name: string | null; status: string; start_date: string | null; end_date: string | null; source: string }>;
  pending_requests?: number;
  favorites_count?: number;
  created_at?: string;
  edit_resubmitted_at?: string | null;
}

export interface Meta { page: number; limit: number; total: number; totalPages: number }

export interface Post {
  id: number;
  student_id: number;
  post_type: 'have_room' | 'need_room';
  university_id: number | null;
  university?: string | null;
  city: string;
  preferred_area?: string | null;
  budget: number | string;
  rooms: number;
  bathrooms: number;
  area: number;
  description: string;
  spots_available?: number | null;
  group_size: number;
  gender_preference: 'any' | 'male' | 'female';
  show_phone: number | boolean;
  student_name: string;
  student_image?: string | null;
  student_phone?: string | null;
  status: 'active' | 'closed' | 'hidden';
  created_at: string;
  is_favorite?: boolean;
  is_mine?: boolean;
}

export interface Conversation {
  id: number;
  user1_id: number;
  user2_id: number;
  property_id: number | null;
  post_id: number | null;
  other_user_id: number;
  other_user_name: string;
  other_user_role: Role;
  other_user_image?: string | null;
  property_title?: string | null;
  property_city?: string | null;
  last_message?: string | null;
  last_message_time?: string | null;
  unread_count: number;
  other_user?: { id: number; name: string; role: Role; profile_image?: string | null; verified: boolean; deleted: boolean } | null;
  blocked_by_me?: boolean;
  blocked_me?: boolean;
}

export interface Message {
  id: number;
  sender_id: number;
  receiver_id: number;
  conversation_id: number | null;
  message: string;
  is_read: number;
  created_at: string;
  client_id?: string;
}

export interface Rental {
  id: number;
  property_id: number;
  owner_id: number;
  source: 'platform' | 'external';
  status: 'pending' | 'active' | 'ended' | 'cancelled' | 'rejected' | 'expired';
  units_used: number;
  rent_amount?: number | string | null;
  notes?: string | null;
  start_date: string | null;
  end_date: string | null;
  expires_at?: string | null;
  created_at: string;
  ended_early_at?: string | null;
  end_reason?: string | null;
  review_window_ends_at?: string | null;
  reviews_revealed_at?: string | null;
  property_title: string;
  property_city?: string;
  property_address?: string;
  property_main_image?: string | null;
  rental_type: string;
  owner_name: string;
  student_id?: number | null;
  student_name?: string | null;
  tenant_status?: string | null;
  other_party_id?: number | null;
  other_party_name?: string | null;
  conversation_id?: number | null;
  ext_id?: number | null;
  ext_new_end_date?: string | null;
  ext_proposed_by?: number | null;
  pending_extension?: { id: number; proposed_by: number; new_end_date: string; expires_at: string } | null;
  tenants?: Array<{ student_id: number; status: string; student_name: string }>;
}

export interface RentalRequest {
  id: number;
  property_id: number;
  student_id?: number;
  status: 'pending' | 'approved' | 'declined' | 'cancelled' | 'expired';
  start_date: string;
  end_date: string;
  message?: string | null;
  decline_reason?: string | null;
  rental_id?: number | null;
  created_at: string;
  expires_at: string;
  property_title: string;
  property_city?: string;
  property_image?: string | null;
  rent: number | string;
  rental_type: string;
  owner_name?: string;
  student_name?: string;
  student_bio?: string | null;
  student_gender?: string | null;
  student_university?: string | null;
  student_image?: string | null;
  student_rating?: number | null;
  student_reviews?: number;
}

export interface AppNotification {
  id: number;
  title: string;
  body: string;
  type?: string | null;
  link?: string | null;
  is_read: boolean | number;
  created_at: string;
}

export interface Review {
  id: string;
  review_type: 'legacy' | 'rental';
  direction: 'student_to_owner' | 'owner_to_student';
  rating: number;
  comment: string | null;
  created_at: string;
  reviewer_name: string;
}

export interface ReviewsSummary { reviews: Review[]; averageRating: number; totalReviews: number }

export interface RentalReviewStatus {
  rental_id: number;
  eligible: boolean;
  deadline: string | null;
  days_remaining: number;
  reviews_revealed: boolean;
  pending_reviewers: string[];
  my_review: { id: number; direction: string; rating: number; comment: string | null; created_at: string } | null;
  waiting_for_other: boolean;
}
