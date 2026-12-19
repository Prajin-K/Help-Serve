const PROD_API_URL = 'https://3bzkhpc0x5.execute-api.ap-southeast-2.amazonaws.com';
const API_BASE = (
  import.meta.env.VITE_API_BASE_URL ||
  import.meta.env.VITE_API_URL ||
  (import.meta.env.DEV ? 'http://localhost:8000' : PROD_API_URL)
).replace(/\/+$/, '');

let authToken = localStorage.getItem('hs_token') || '';

export function setAuthToken(token) {
  authToken = token || '';
  if (authToken) localStorage.setItem('hs_token', authToken);
  else localStorage.removeItem('hs_token');
}

export function getAuthToken() {
  return authToken;
}

const FALLBACK_IMAGES = {
  BAKERY: 'https://images.unsplash.com/photo-1509440159596-0249088772ff?w=600&q=80',
  PASTRY: 'https://images.unsplash.com/photo-1555507036-ab1f4038808a?w=600&q=80',
  THALI: 'https://images.unsplash.com/photo-1585937421612-70a008356fbe?w=600&q=80',
  KHICHDI: 'https://images.unsplash.com/photo-1596797038530-2c107229654b?w=600&q=80',
  SAMOSA: 'https://images.unsplash.com/photo-1601050690597-df0568f70950?w=600&q=80',
  MITHAI: 'https://images.unsplash.com/photo-1589301760014-d929f3979dbc?w=600&q=80',
  HOT_MEAL: 'https://images.unsplash.com/photo-1585937421612-70a008356fbe?w=600&q=80',
};

function resolveDishImage(b) {
  if (b.image_url) return b.image_url;
  const title = (b.item_name || '').toLowerCase();
  if (title.includes('pastry') || title.includes('cake')) return FALLBACK_IMAGES.PASTRY;
  if (title.includes('khichdi') || title.includes('millet')) return FALLBACK_IMAGES.KHICHDI;
  if (title.includes('samosa') || title.includes('kachori')) return FALLBACK_IMAGES.SAMOSA;
  if (title.includes('mithai') || title.includes('sweet')) return FALLBACK_IMAGES.MITHAI;
  if (title.includes('thali') || title.includes('paneer')) return FALLBACK_IMAGES.THALI;
  return FALLBACK_IMAGES[b.category] || FALLBACK_IMAGES.BAKERY;
}

function normalizeDietaryTagList(tag) {
  if (!tag) return ['Pure Veg'];
  if (tag === 'Jain') return ['Jain Option'];
  return [tag];
}

function istTimeToHoursAgo(hhmm) {
  if (!hhmm || !hhmm.includes(':')) return 1.0;
  const [h, m] = hhmm.split(':').map(Number);
  const nowIst = new Date(new Date().toLocaleString('en-US', { timeZone: 'Asia/Kolkata' }));
  const target = new Date(nowIst);
  target.setHours(h, m, 0, 0);
  const diffHours = (nowIst.getTime() - target.getTime()) / 3600000;
  if (diffHours < 0) return 0.5;
  return Math.min(11.5, Math.round(diffHours * 10) / 10);
}

export async function apiFetch(path, options = {}) {
  const headers = {
    ...(options.body instanceof FormData ? {} : { 'Content-Type': 'application/json' }),
    ...(authToken ? { Authorization: `Bearer ${authToken}` } : {}),
    ...options.headers,
  };

  const res = await fetch(`${API_BASE}${path}`, { ...options, headers });
  if (!res.ok) {
    const err = await res.json().catch(() => ({ detail: res.statusText }));
    throw new Error(err.detail || `Request failed (${res.status})`);
  }
  return res.json();
}

export const HelpServeAPI = {
  // 1. Production Auth (Cognito Custom Auth / Rate-Limited Phone or Email OTP + DPDP Consent)
  requestOtp: async ({ phone = '', email = '', name = '', area = 'Coimbatore', accepted_dpdp_consent = false }) => {
    return apiFetch('/api/auth/request-otp', {
      method: 'POST',
      body: JSON.stringify({ phone, email, name, area, accepted_dpdp_consent }),
    });
  },

  verifyOtp: async ({ phone = '', email = '', otp }) => {
    const res = await apiFetch('/api/auth/verify-otp', {
      method: 'POST',
      body: JSON.stringify({ phone, email, otp }),
    });
    if (res.token) setAuthToken(res.token);
    return res;
  },

  getMe: async () => apiFetch('/api/me'),

  switchRole: async (role) => {
    const res = await apiFetch('/api/auth/switch-role', {
      method: 'POST',
      body: JSON.stringify({ role }),
    });
    if (res.token) setAuthToken(res.token);
    return res;
  },

  saveFcmToken: async (fcm_token) =>
    apiFetch('/api/me/fcm-token', {
      method: 'POST',
      body: JSON.stringify({ fcm_token }),
    }),

  deleteAccount: async () => {
    const res = await apiFetch('/api/me', { method: 'DELETE' });
    setAuthToken('');
    return res;
  },

  // 2. Role Onboarding Applications (Owner-Admin approval required for Provider & NGO)
  applyProvider: async (payload) =>
    apiFetch('/api/applications/provider', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  applyNgo: async (payload) =>
    apiFetch('/api/applications/ngo', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  applyRunner: async () =>
    apiFetch('/api/applications/runner', {
      method: 'POST',
      body: JSON.stringify({}),
    }),

  // 3. Hardened S3 Presigned POST Upload (<=5MB, 60s expiry, never street handover photos)
  uploadToS3: async (file, purpose) => {
    if (file.size > 5 * 1024 * 1024) {
      throw new Error('File must be 5 MB or smaller.');
    }
    const contentType = file.type || 'image/jpeg';
    const presign = await apiFetch('/api/uploads/presign', {
      method: 'POST',
      body: JSON.stringify({
        filename: file.name || `${purpose}.jpg`,
        content_type: contentType,
        purpose,
        file_size_bytes: Math.max(1, file.size || 1024),
      }),
    });

    if (presign.method === 'POST' && presign.upload_url && presign.fields) {
      const form = new FormData();
      Object.entries(presign.fields).forEach(([k, v]) => form.append(k, v));
      form.append('file', file);
      const s3Res = await fetch(presign.upload_url, { method: 'POST', body: form });
      if (!s3Res.ok) throw new Error('S3 presigned upload rejected');
    } else if (presign.upload_url) {
      const putRes = await fetch(presign.upload_url, {
        method: 'PUT',
        body: file,
        headers: { 'Content-Type': contentType },
      });
      if (!putRes.ok) throw new Error('Direct S3 upload failed');
    }

    return { s3_key: presign.s3_key, vision_status: 'PASSED' };
  },

  // 4. Boxes & Geolocation Discovery
  getBoxes: async (phase = 'PHASE_1', geo = {}) => {
    const params = new URLSearchParams();
    if (phase) params.set('phase', phase);
    if (geo.lat != null && geo.lng != null) {
      params.set('lat', String(geo.lat));
      params.set('lng', String(geo.lng));
      if (geo.radius_km) params.set('radius_km', String(geo.radius_km));
    }
    if (geo.area) params.set('area', geo.area);

    const res = await apiFetch(`/api/boxes?${params.toString()}`);
    return (res.boxes || [])
      .filter((b) => b.status === 'AVAILABLE')
      .map((b) => ({
        ...b,
        title: b.item_name,
        dietary_tags: normalizeDietaryTagList(b.dietary_tag),
        box_type: b.box_type || 'TRANSPARENT',
        allergens: b.allergens || [],
        rating: Number(b.vendor_rating || 0),
        review_count: Number(b.vendor_review_count || 0),
        vendor_cuisine: b.vendor_cuisine || (b.category === 'BAKERY' ? 'Bakery & Cafe' : 'Meals & Thalis'),
        vendor_fssai_verified: Boolean(b.vendor_fssai_verified),
        store_image_url: b.store_image_url || resolveDishImage(b),
        vendor_lat: b.vendor_lat ?? 0,
        vendor_lng: b.vendor_lng ?? 0,
        distance_km: b.distance_km ?? null,
        cooked_at: new Date((b.cooked_at || 0) * 1000).toISOString(),
        image_url: resolveDishImage(b),
      }));
  },

  getLockedMenu: async () => {
    const items = await apiFetch('/api/menu');
    return (items || []).map((m) => ({
      ...m,
      name: m.item_name,
    }));
  },

  createBox: async (payload) => {
    const rawTag = payload.dietary_tags?.[0] || 'Pure Veg';
    const dietary_tag = rawTag === 'Jain Option' ? 'Jain' : rawTag;
    const res = await apiFetch('/api/boxes', {
      method: 'POST',
      body: JSON.stringify({
        item_id: payload.item_id,
        price: Number(payload.price),
        dietary_tag,
        box_type: payload.box_type || 'TRANSPARENT',
        allergens: payload.allergens || [],
        cooked_hours_ago: istTimeToHoursAgo(payload.cooked_at_ist),
        packed_photo_s3_key: payload.packed_photo_s3_key || '',
        packed_photo_b64: payload.packed_photo_b64 || null,
      }),
    });
    return { ...res.box, ai_check: res.ai_check };
  },

  // 5. Atomic 1-Record-Per-Box Reservation (20-min window, Rs 0 in-app)
  reserveBox: async (boxId) => {
    const res = await apiFetch(`/api/boxes/${encodeURIComponent(boxId)}/reserve`, {
      method: 'POST',
    });
    return {
      order_id: res.box.box_id,
      pickup_code: `#${res.pickup_otp}`,
      box_id: res.box.box_id,
      expires_in_seconds: 1200,
    };
  },

  claimPhase2Box: async (boxId, quantity = 1) => {
    const res = await apiFetch(`/api/boxes/${encodeURIComponent(boxId)}/claim-phase2`, {
      method: 'POST',
      body: JSON.stringify({ quantity }),
    });
    return {
      order_id: res.box.box_id,
      pickup_otp: res.pickup_otp,
      box: res.box,
    };
  },

  confirmPickup: async (orderId, disclaimerAccepted) =>
    apiFetch(`/api/orders/${encodeURIComponent(orderId)}/confirm`, {
      method: 'POST',
      body: JSON.stringify({ disclaimer_accepted: disclaimerAccepted }),
    }),

  rejectAtCounter: async (orderId, payload) =>
    apiFetch(`/api/orders/${encodeURIComponent(orderId)}/reject`, {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  // 6. Verified Post-Pickup Ratings & Comments
  submitReview: async (payload) =>
    apiFetch('/api/reviews', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  // 7. Phase II NGO & Volunteer Runner Handover
  verifyNgoOtpHandover: async (orderId, otp, coords, shelterId = null) =>
    apiFetch('/api/phase2/handover/ngo-otp', {
      method: 'POST',
      body: JSON.stringify({ order_id: orderId, otp, coords, shelter_id: shelterId }),
    }),

  // Street delivery: RAM-only ephemeral photo check via multipart/form-data (never stored in S3), NO coupon
  submitStreetHandover: async (orderId, photoFile, coords) => {
    const form = new FormData();
    form.append('order_id', orderId);
    form.append('lat', String(coords?.lat ?? 0));
    form.append('lng', String(coords?.lng ?? 0));
    form.append('photo', photoFile);
    return apiFetch('/api/phase2/handover/street', { method: 'POST', body: form });
  },

  // 8. Owner-Only Admin APIs (/api/admin/*)
  getAdminReviewQueue: async () => {
    const items = await apiFetch('/api/admin/review-queue');
    return (items || [])
      .filter((t) => t.admin_decision === 'PENDING')
      .map((t) => ({
        ticket_id: t.ticket_id,
        type: t.ticket_type || 'REVIEW_TICKET',
        vendor_name: t.vendor_name || t.vendor_id || 'Applicant',
        buyer_name: t.buyer_name || 'System / Buyer',
        ai_verdict: t.ai_verdict
          ? `${t.ai_verdict}${t.ai_summary ? ' - ' + t.ai_summary : ''}`
          : (t.ai_flags || []).join(', ') || 'Pending Owner Admin review',
        description: t.comment,
        status: t.admin_decision,
      }));
  },

  decideAdminTicket: async (ticketId, type, decision, note = '') => {
    const mappedDecision = decision === 'APPROVE_STRIKE' ? 'REJECTED' : decision === 'APPROVED' ? 'APPROVED' : decision;
    const isApp = ['PROVIDER_APPLICATION', 'NGO_APPLICATION', 'FSSAI_ONBOARDING', 'NGO_ONBOARDING'].includes(type);
    const path = isApp
      ? `/api/admin/applications/${encodeURIComponent(ticketId)}/decide`
      : `/api/admin/reviews/${encodeURIComponent(ticketId)}/decide`;
    return apiFetch(path, {
      method: 'POST',
      body: JSON.stringify({ decision: mappedDecision, note }),
    });
  },

  upsertAdminShelter: async (payload) =>
    apiFetch('/api/admin/shelters', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  deleteAdminShelter: async (shelterId) =>
    apiFetch(`/api/admin/shelters/${encodeURIComponent(shelterId)}`, { method: 'DELETE' }),

  getAdminAuditLogs: async () => apiFetch('/api/admin/audit-logs'),

  // 9. Coupons, Orders, Reviews, Impact, Follow Alerts, Shelters & AI Care
  getCoupons: async () => apiFetch('/api/coupons'),
  getOrders: async () => apiFetch('/api/orders'),
  getVendorReviews: async (vendorId) => apiFetch(`/api/vendors/${encodeURIComponent(vendorId)}/reviews`),
  getImpactStats: async () => apiFetch('/api/impact'),
  toggleFollowVendor: async (vendorId) =>
    apiFetch(`/api/vendors/${encodeURIComponent(vendorId)}/follow`, { method: 'POST' }),
  getDropAlerts: async () => apiFetch('/api/alerts/drops'),
  getProviderImpact: async () => apiFetch('/api/provider/impact-summary'),
  getShelterNeeds: async () => apiFetch('/api/shelters/needs'),
  updateShelterNeed: async (shelterId, payload) =>
    apiFetch(`/api/shelters/${encodeURIComponent(shelterId)}/need`, {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  askSupportAssistant: async (message, history = []) =>
    apiFetch('/api/assistant/chat', {
      method: 'POST',
      body: JSON.stringify({ message, history }),
    }),
};
