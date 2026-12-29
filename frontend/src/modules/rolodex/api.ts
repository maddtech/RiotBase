import { clearToken, getBrowserTimezone, getToken } from "../../api/client";

export type RolodexContactType =
  | "promoter"
  | "talent_buyer"
  | "sound_engineer"
  | "photographer"
  | "press"
  | "sister_band"
  | "other";

export type ContactMethod =
  | "email"
  | "instagram"
  | "phone"
  | "text"
  | "website"
  | "in_person";

export type OutreachStatus =
  | "not_contacted"
  | "reached_out"
  | "follow_up"
  | "confirmed"
  | "declined";

export interface RolodexContact {
  id: string;
  band_id: string;
  venue_id: string | null;
  venue_name: string | null;
  name: string;
  contact_type: RolodexContactType;
  organization: string | null;
  city: string | null;
  state: string | null;
  genre: string | null;
  email: string | null;
  phone: string | null;
  website: string | null;
  social_handle: string | null;
  preferred_contact_method: ContactMethod | null;
  draw_estimate: string | null;
  notes: string | null;
  is_favorite: boolean;
  created_by_user_id: string | null;
  created_by_name: string | null;
  outreach_count: number;
  created_at: string;
  updated_at: string;
}

export interface RolodexOutreach {
  id: string;
  band_id: string;
  contact_id: string | null;
  contact_name: string | null;
  contact_type: RolodexContactType | null;
  contact_email: string | null;
  venue_id: string | null;
  venue_name: string | null;
  event_id: string | null;
  event_title: string | null;
  title: string;
  target_city: string | null;
  target_state: string | null;
  target_date: string | null;
  status: OutreachStatus;
  channel: ContactMethod | null;
  last_contacted_at: string | null;
  follow_up_date: string | null;
  notes: string | null;
  owner_user_id: string | null;
  owner_display_name: string | null;
  created_by_user_id: string | null;
  created_by_name: string | null;
  created_at: string;
  updated_at: string;
}

export interface SceneMarketSummary {
  city: string;
  state: string | null;
  label: string;
  contact_count: number;
  sister_band_count: number;
  promoter_count: number;
  crew_press_count: number;
  venue_count: number;
  active_outreach_count: number;
  genres: string[];
}

export interface SceneVenue {
  id: string;
  name: string;
  city: string | null;
  state: string | null;
  website: string | null;
  booking_contact: string | null;
  payout_notes: string | null;
}

export interface SceneFinderResult {
  city: string | null;
  state: string | null;
  genre: string | null;
  sister_bands: RolodexContact[];
  promoters_and_buyers: RolodexContact[];
  crew_and_press: RolodexContact[];
  other_contacts: RolodexContact[];
  venues: SceneVenue[];
  outreach: RolodexOutreach[];
}

export interface RolodexSummary {
  total_contacts: number;
  favorite_contacts: number;
  sister_bands_count: number;
  promoters_and_buyers_count: number;
  crew_and_press_count: number;
  markets_count: number;
  outreach_total: number;
  outreach_by_status: Record<string, number>;
  overdue_follow_ups: number;
  markets: SceneMarketSummary[];
  genres: string[];
}

export interface RolodexContactCreatePayload {
  name: string;
  contact_type: RolodexContactType;
  organization?: string | null;
  venue_id?: string | null;
  city?: string | null;
  state?: string | null;
  genre?: string | null;
  email?: string | null;
  phone?: string | null;
  website?: string | null;
  social_handle?: string | null;
  preferred_contact_method?: ContactMethod | null;
  draw_estimate?: string | null;
  notes?: string | null;
  is_favorite?: boolean;
}

export type RolodexContactUpdatePayload = Partial<RolodexContactCreatePayload>;

export interface RolodexOutreachCreatePayload {
  title: string;
  contact_id?: string | null;
  venue_id?: string | null;
  event_id?: string | null;
  target_city?: string | null;
  target_state?: string | null;
  target_date?: string | null;
  status?: OutreachStatus;
  channel?: ContactMethod | null;
  last_contacted_at?: string | null;
  follow_up_date?: string | null;
  notes?: string | null;
  owner_user_id?: string | null;
}

export type RolodexOutreachUpdatePayload = Partial<RolodexOutreachCreatePayload>;

export const CONTACT_TYPE_ORDER: RolodexContactType[] = [
  "promoter",
  "talent_buyer",
  "sister_band",
  "sound_engineer",
  "photographer",
  "press",
  "other",
];

export const CONTACT_TYPE_META: Record<
  RolodexContactType,
  { label: string; shortLabel: string; badgeClass: string }
> = {
  promoter: {
    label: "Promoter",
    shortLabel: "Promoter",
    badgeClass: "bg-amber-500/15 text-amber-300 border border-amber-500/30",
  },
  talent_buyer: {
    label: "Talent Buyer",
    shortLabel: "Talent Buyer",
    badgeClass: "bg-orange-500/15 text-orange-300 border border-orange-500/30",
  },
  sister_band: {
    label: "Sister Band",
    shortLabel: "Sister Band",
    badgeClass: "bg-violet-500/15 text-violet-300 border border-violet-500/30",
  },
  sound_engineer: {
    label: "Sound Engineer",
    shortLabel: "Sound / FOH",
    badgeClass: "bg-sky-500/15 text-sky-300 border border-sky-500/30",
  },
  photographer: {
    label: "Photographer / Video",
    shortLabel: "Photo / Video",
    badgeClass:
      "bg-emerald-500/15 text-emerald-300 border border-emerald-500/30",
  },
  press: {
    label: "Press / Radio / Zine",
    shortLabel: "Press",
    badgeClass: "bg-pink-500/15 text-pink-300 border border-pink-500/30",
  },
  other: {
    label: "Other Scene Contact",
    shortLabel: "Other",
    badgeClass: "bg-zinc-700/50 text-zinc-300 border border-zinc-600/50",
  },
};

export const CONTACT_METHOD_OPTIONS: Array<{
  value: ContactMethod;
  label: string;
}> = [
  { value: "email", label: "Email" },
  { value: "instagram", label: "Instagram DM" },
  { value: "text", label: "Text / SMS" },
  { value: "phone", label: "Phone Call" },
  { value: "website", label: "Booking Form / Website" },
  { value: "in_person", label: "In Person" },
];

export const OUTREACH_STATUS_ORDER: OutreachStatus[] = [
  "not_contacted",
  "reached_out",
  "follow_up",
  "confirmed",
  "declined",
];

export const OUTREACH_STATUS_META: Record<
  OutreachStatus,
  { label: string; badgeClass: string; nextStatus: OutreachStatus | null }
> = {
  not_contacted: {
    label: "Not Contacted",
    badgeClass: "bg-zinc-800 text-zinc-300 border border-zinc-700",
    nextStatus: "reached_out",
  },
  reached_out: {
    label: "Reached Out",
    badgeClass: "bg-sky-500/15 text-sky-300 border border-sky-500/30",
    nextStatus: "follow_up",
  },
  follow_up: {
    label: "Follow Up",
    badgeClass: "bg-amber-500/15 text-amber-300 border border-amber-500/30",
    nextStatus: "confirmed",
  },
  confirmed: {
    label: "Confirmed",
    badgeClass:
      "bg-emerald-500/15 text-emerald-300 border border-emerald-500/30",
    nextStatus: null,
  },
  declined: {
    label: "Passed / Declined",
    badgeClass: "bg-rose-500/15 text-rose-300 border border-rose-500/30",
    nextStatus: null,
  },
};

export function todayIsoDate(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, "0");
  const d = String(now.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

export function isFollowUpOverdue(item: RolodexOutreach): boolean {
  if (
    !item.follow_up_date ||
    (item.status !== "reached_out" && item.status !== "follow_up")
  ) {
    return false;
  }
  return item.follow_up_date <= todayIsoDate();
}

export function normalizeExternalUrl(raw: string | null | undefined): string {
  if (!raw) return "";
  const trimmed = raw.trim();
  if (/^https?:\/\//i.test(trimmed)) return trimmed;
  return `https://${trimmed}`;
}

export function splitGenres(raw: string | null | undefined): string[] {
  if (!raw) return [];
  return raw
    .split(/[,/;]+/)
    .map((s) => s.trim())
    .filter(Boolean);
}

async function rolodexRequest<T>(
  path: string,
  options: RequestInit = {},
): Promise<T> {
  const token = getToken();
  const headers: Record<string, string> = {
    "Content-Type": "application/json",
    "X-Timezone": getBrowserTimezone(),
    ...(options.headers as Record<string, string>),
  };
  if (token) {
    headers["Authorization"] = `Bearer ${token}`;
  }

  const res = await fetch(`/api/v1${path}`, { ...options, headers });
  if (!res.ok) {
    if (res.status === 401 && token) {
      clearToken();
    }
    const errBody = await res.json().catch(() => ({}));
    throw new Error(errBody.detail || `Request failed (${res.status})`);
  }
  if (res.status === 204) {
    return undefined as T;
  }
  return res.json();
}

export const rolodexApi = {
  getSummary: (bandId: string) =>
    rolodexRequest<RolodexSummary>(`/bands/${bandId}/rolodex/summary`),

  findScene: (
    bandId: string,
    params?: { city?: string; state?: string; genre?: string; q?: string },
  ) => {
    const query = new URLSearchParams();
    if (params?.city?.trim()) query.set("city", params.city.trim());
    if (params?.state?.trim()) query.set("state", params.state.trim());
    if (params?.genre?.trim()) query.set("genre", params.genre.trim());
    if (params?.q?.trim()) query.set("q", params.q.trim());
    const qs = query.toString() ? `?${query.toString()}` : "";
    return rolodexRequest<SceneFinderResult>(
      `/bands/${bandId}/rolodex/scene${qs}`,
    );
  },

  listContacts: (
    bandId: string,
    params?: {
      contact_type?: RolodexContactType | "";
      city?: string;
      state?: string;
      genre?: string;
      favorites_only?: boolean;
      q?: string;
    },
  ) => {
    const query = new URLSearchParams();
    if (params?.contact_type) query.set("contact_type", params.contact_type);
    if (params?.city?.trim()) query.set("city", params.city.trim());
    if (params?.state?.trim()) query.set("state", params.state.trim());
    if (params?.genre?.trim()) query.set("genre", params.genre.trim());
    if (params?.favorites_only) query.set("favorites_only", "true");
    if (params?.q?.trim()) query.set("q", params.q.trim());
    const qs = query.toString() ? `?${query.toString()}` : "";
    return rolodexRequest<RolodexContact[]>(
      `/bands/${bandId}/rolodex/contacts${qs}`,
    );
  },

  createContact: (bandId: string, data: RolodexContactCreatePayload) =>
    rolodexRequest<RolodexContact>(`/bands/${bandId}/rolodex/contacts`, {
      method: "POST",
      body: JSON.stringify(data),
    }),

  updateContact: (
    bandId: string,
    contactId: string,
    data: RolodexContactUpdatePayload,
  ) =>
    rolodexRequest<RolodexContact>(
      `/bands/${bandId}/rolodex/contacts/${contactId}`,
      {
        method: "PATCH",
        body: JSON.stringify(data),
      },
    ),

  deleteContact: (bandId: string, contactId: string) =>
    rolodexRequest<void>(`/bands/${bandId}/rolodex/contacts/${contactId}`, {
      method: "DELETE",
    }),

  listOutreach: (
    bandId: string,
    params?: {
      status?: OutreachStatus | "";
      city?: string;
      state?: string;
      overdue_only?: boolean;
      q?: string;
    },
  ) => {
    const query = new URLSearchParams();
    if (params?.status) query.set("status", params.status);
    if (params?.city?.trim()) query.set("city", params.city.trim());
    if (params?.state?.trim()) query.set("state", params.state.trim());
    if (params?.overdue_only) query.set("overdue_only", "true");
    if (params?.q?.trim()) query.set("q", params.q.trim());
    const qs = query.toString() ? `?${query.toString()}` : "";
    return rolodexRequest<RolodexOutreach[]>(
      `/bands/${bandId}/rolodex/outreach${qs}`,
    );
  },

  createOutreach: (bandId: string, data: RolodexOutreachCreatePayload) =>
    rolodexRequest<RolodexOutreach>(`/bands/${bandId}/rolodex/outreach`, {
      method: "POST",
      body: JSON.stringify(data),
    }),

  updateOutreach: (
    bandId: string,
    outreachId: string,
    data: RolodexOutreachUpdatePayload,
  ) =>
    rolodexRequest<RolodexOutreach>(
      `/bands/${bandId}/rolodex/outreach/${outreachId}`,
      {
        method: "PATCH",
        body: JSON.stringify(data),
      },
    ),

  deleteOutreach: (bandId: string, outreachId: string) =>
    rolodexRequest<void>(`/bands/${bandId}/rolodex/outreach/${outreachId}`, {
      method: "DELETE",
    }),
};
