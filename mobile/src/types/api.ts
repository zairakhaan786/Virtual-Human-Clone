export interface TokenPair {
  access_token: string;
  refresh_token: string;
  token_type: string;
  expires_in: number;
}

export interface UserProfile {
  id: string;
  email: string | null;
  phone: string | null;
  full_name: string | null;
  auth_provider: string;
  role: string;
  is_verified: boolean;
  is_mfa_enabled: boolean;
  consent_given: boolean;
  created_at: string;
}

export interface CloneProfile {
  id: string;
  user_id: string;
  display_name: string | null;
  gender: string | null;
  height_cm: number | null;
  weight_kg: number | null;
  bmi: number | null;
  body_type: string | null;
  chest_cm: number | null;
  waist_cm: number | null;
  hip_cm: number | null;
  shoulder_width_cm: number | null;
  inseam_cm: number | null;
  foot_size_eu: number | null;
  skin_tone: string | null;
  profile_completeness: number;
  version: number;
}

export interface MeasurementHistoryItem {
  id: string;
  recorded_at: string;
  height_cm?: number | null;
  weight_kg?: number | null;
  chest_cm?: number | null;
  waist_cm?: number | null;
  hip_cm?: number | null;
  source?: string | null;
}

export interface SizeRecommendation {
  top_size?: string;
  bottom_size?: string;
  footwear_eu?: number | null;
  confidence?: number;
  notes?: string;
  detail?: string;
}

export interface WardrobeItem {
  id: string;
  name: string;
  category: string;
  brand?: string | null;
  size?: string | null;
  color?: string | null;
  fabric?: string | null;
  fit_rating?: number | null;
}

export interface BrandComparisonRow {
  brand: string;
  category: string;
  recommended_size: string;
  fit_score: number;
  price_converted?: number;
  currency?: string;
  notes?: string;
}

export interface MedicalRecord {
  id: string;
  record_type: string;
  title: string;
  description?: string | null;
  file_name: string;
  file_size_bytes: number;
  mime_type?: string | null;
  report_date?: string | null;
  doctor_name?: string | null;
  hospital_name?: string | null;
  ai_summary?: string | null;
  extracted_data?: Record<string, unknown> | null;
  body_locations?: string[] | null;
  created_at: string;
}

export interface ConversationSummary {
  id: string;
  title: string;
  created_at: string;
}

export interface ChatMessage {
  id: string;
  role: 'user' | 'assistant' | string;
  content: string;
  created_at: string;
}

export interface DashboardData {
  clone: {
    display_name: string | null;
    completeness: number;
    version: number;
    bmi: number | null;
    body_type: string | null;
    height_cm: number | null;
    weight_kg: number | null;
  } | null;
  health: {
    active_medications: number;
    allergies: number;
    conditions: number;
    medical_records: number;
    recent_records: Array<{
      id: string;
      title: string;
      type: string;
      has_summary: boolean;
      created_at: string;
    }>;
  };
  fashion: {
    wardrobe_items: number;
    brands_saved: number;
    size_recommendation: SizeRecommendation | null;
    style_vibes: string[];
  };
  knowledge_counts: Record<string, number>;
}
