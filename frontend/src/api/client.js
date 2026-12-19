const API_BASE = import.meta.env.VITE_API_BASE_URL || 'http://localhost:8000';
const USE_MOCK = import.meta.env.VITE_USE_MOCK === 'true';

let authToken = localStorage.getItem('hs_token') || '';

export function setAuthToken(token) {
  authToken = token;
  if (token) localStorage.setItem('hs_token', token);
  else localStorage.removeItem('hs_token');
}

function toBackendRole(uiRole) {
  if (uiRole === 'NGO_RUNNER') return 'NGO';
  return uiRole || 'BUYER';
}

const DEMO_PHONE_BY_ROLE = {
  BUYER: '+919000000002',
  PROVIDER: '+919000000001',
  NGO_RUNNER: '+919000000003',
  ADMIN: '+919000000005',
};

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

async function apiFetch(path, options = {}) {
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

// --- Mock Seed Data (used only when VITE_USE_MOCK=true) ---
const MOCK_BOXES = [
  {
    box_id: 'box-demo-1',
    vendor_id: 'provider-1',
    vendor_name: 'Warm Hearth Bakery & Cafe',
    vendor_cuisine: 'Bakery & Cafe',
    vendor_fssai_verified: true,
    store_image_url: FALLBACK_IMAGES.BAKERY,
    area: 'RS Puram, Coimbatore',
    rating: 4.8,
    review_count: 124,
    title: 'Artisan Sourdough & Croissant Box',
    dietary_tags: ['Eggless'],
    box_type: 'MYSTERY',
    allergens: ['Contains Dairy', 'Gluten'],
    cooked_at: new Date(Date.now() - 2 * 3600 * 1000).toISOString(),
    locked_mrp: 450,
    price: 135,
    phase: 'PHASE_1',
    status: 'AVAILABLE',
    image_url: FALLBACK_IMAGES.BAKERY,
  },
  {
    box_id: 'box-demo-p1-2',
    vendor_id: 'provider-1',
    vendor_name: 'Warm Hearth Bakery & Cafe',
    vendor_cuisine: 'Bakery & Cafe',
    vendor_fssai_verified: true,
    store_image_url: FALLBACK_IMAGES.BAKERY,
    area: 'RS Puram, Coimbatore',
    rating: 4.8,
    review_count: 124,
    title: 'Assorted Eggless Pastry Box',
    dietary_tags: ['Eggless'],
    box_type: 'TRANSPARENT',
    allergens: ['Contains Dairy', 'Gluten'],
    cooked_at: new Date(Date.now() - 2.2 * 3600 * 1000).toISOString(),
    locked_mrp: 330,
    price: 99,
    phase: 'PHASE_1',
    status: 'AVAILABLE',
    image_url: FALLBACK_IMAGES.PASTRY,
  },
  {
    box_id: 'box-demo-p1-3',
    vendor_id: 'provider-2',
    vendor_name: 'Kovai Spice Kitchen',
    vendor_cuisine: 'South & North Indian',
    vendor_fssai_verified: true,
    store_image_url: 'https://images.unsplash.com/photo-1517248135467-4c7edcad34c4?w=600&q=80',
    area: 'Peelamedu, Coimbatore',
    rating: 4.7,
    review_count: 89,
    title: 'Hot Paneer Tikka & Dal Makhani Thali',
    dietary_tags: ['Pure Veg'],
    box_type: 'TRANSPARENT',
    allergens: ['Contains Dairy'],
    cooked_at: new Date(Date.now() - 1.5 * 3600 * 1000).toISOString(),
    locked_mrp: 320,
    price: 96,
    phase: 'PHASE_1',
    status: 'AVAILABLE',
    image_url: FALLBACK_IMAGES.THALI,
  },
  {
    box_id: 'box-demo-p1-4',
    vendor_id: 'provider-2',
    vendor_name: 'Kovai Spice Kitchen',
    vendor_cuisine: 'South & North Indian',
    vendor_fssai_verified: true,
    store_image_url: 'https://images.unsplash.com/photo-1517248135467-4c7edcad34c4?w=600&q=80',
    area: 'Peelamedu, Coimbatore',
    rating: 4.7,
    review_count: 89,
    title: 'Jain Winter Millet Khichdi & Sabzi Box',
    dietary_tags: ['Jain Option', 'Pure Veg'],
    box_type: 'TRANSPARENT',
    allergens: [],
    cooked_at: new Date(Date.now() - 1.8 * 3600 * 1000).toISOString(),
    locked_mrp: 280,
    price: 84,
    phase: 'PHASE_1',
    status: 'AVAILABLE',
    image_url: FALLBACK_IMAGES.KHICHDI,
  },
  {
    box_id: 'box-demo-p1-5',
    vendor_id: 'provider-3',
    vendor_name: 'Anand Sweets & Savouries',
    vendor_cuisine: 'Mithai & Snacks',
    vendor_fssai_verified: true,
    store_image_url: FALLBACK_IMAGES.SAMOSA,
    area: 'Gandhipuram, Coimbatore',
    rating: 4.9,
    review_count: 210,
    title: 'Evening Samosa & Kachori Platter',
    dietary_tags: ['Pure Veg'],
    box_type: 'TRANSPARENT',
    allergens: ['Gluten'],
    cooked_at: new Date(Date.now() - 2 * 3600 * 1000).toISOString(),
    locked_mrp: 240,
    price: 72,
    phase: 'PHASE_1',
    status: 'AVAILABLE',
    image_url: FALLBACK_IMAGES.SAMOSA,
  },
  {
    box_id: 'box-demo-p1-6',
    vendor_id: 'provider-3',
    vendor_name: 'Anand Sweets & Savouries',
    vendor_cuisine: 'Mithai & Snacks',
    vendor_fssai_verified: true,
    store_image_url: FALLBACK_IMAGES.SAMOSA,
    area: 'Gandhipuram, Coimbatore',
    rating: 4.9,
    review_count: 210,
    title: 'Festive Dry-Fruit Mithai Box',
    dietary_tags: ['Eggless', 'Pure Veg'],
    box_type: 'MYSTERY',
    allergens: ['Contains Nuts', 'Contains Dairy'],
    cooked_at: new Date(Date.now() - 2.5 * 3600 * 1000).toISOString(),
    locked_mrp: 400,
    price: 160,
    phase: 'PHASE_1',
    status: 'AVAILABLE',
    image_url: FALLBACK_IMAGES.MITHAI,
  },
  {
    box_id: 'box-demo-2',
    vendor_id: 'provider-2',
    vendor_name: 'Kovai Spice Kitchen',
    vendor_cuisine: 'South & North Indian',
    area: 'Peelamedu, Coimbatore',
    rating: 4.7,
    review_count: 89,
    title: 'Hot Paneer Tikka & Dal Makhani Thali',
    dietary_tags: ['Pure Veg'],
    cooked_at: new Date(Date.now() - 3 * 3600 * 1000).toISOString(),
    locked_mrp: 320,
    price: 0,
    phase: 'PHASE_2',
    status: 'AVAILABLE',
    distance_km: 1.2,
    shelter_name: 'Peelamedu Night Shelter',
    image_url: FALLBACK_IMAGES.THALI,
  },
];

const MOCK_MENU = [
  { item_id: 'M-1', name: 'Assorted Pastry Combo Box', locked_mrp: 380 },
  { item_id: 'M-2', name: 'Artisanal Sourdough & Muffins Pack', locked_mrp: 450 },
  { item_id: 'M-3', name: 'Evening Veg Puff & Samosa Box (6 pcs)', locked_mrp: 240 },
];

const MOCK_TICKETS = [
  {
    ticket_id: 'T-8492',
    type: 'FOOD_QUALITY_DISPUTE',
    vendor_name: 'Blue Oven Bakery',
    buyer_name: 'Rohan S.',
    vendor_trust_score: 100,
    ai_verdict: 'UNCLEAR - Minor portion mismatch flagged for human review',
    packed_photo_url: FALLBACK_IMAGES.BAKERY,
    complaint_photo_url: 'https://images.unsplash.com/photo-1555507036-ab1f4038808a?w=400&q=80',
    description: 'Box had 3 pastries instead of 4 listed.',
    status: 'PENDING',
  },
];

export const HelpServeAPI = {
  // 1. Auth (Cognito Custom Auth / Demo OTP for test numbers)
  requestOtp: async (phone, role) => {
    if (USE_MOCK) {
      return { demo_mode: true, demo_otp: '123456', message: 'Demo OTP ready for test number' };
    }
    const targetPhone = role === 'ADMIN' && !phone.trim() ? DEMO_PHONE_BY_ROLE.ADMIN : phone;
    return apiFetch('/api/auth/request-otp', {
      method: 'POST',
      body: JSON.stringify({ phone: targetPhone, role: toBackendRole(role) }),
    });
  },

  verifyOtp: async (phone, otp, role) => {
    if (USE_MOCK) {
      return { token: 'demo-jwt-token', user: { phone, role, trust_score: 98, weekly_runs: 2, fssai_verified: true } };
    }
    const res = await apiFetch('/api/auth/verify-otp', {
      method: 'POST',
      body: JSON.stringify({ phone, otp, role: toBackendRole(role) }),
    });
    return {
      token: res.token,
      user: {
        ...res.user,
        role,
        weekly_runs: res.user.weekly_pickup_count ?? 0,
      },
    };
  },

  // Switch active role cleanly against live backend during 4-role demo navigation
  switchRole: async (uiRole) => {
    if (USE_MOCK) {
      return { role: uiRole, trust_score: 98, weekly_runs: 2, fssai_verified: true };
    }
    const phone = DEMO_PHONE_BY_ROLE[uiRole] || DEMO_PHONE_BY_ROLE.BUYER;
    const res = await apiFetch('/api/auth/demo-login', {
      method: 'POST',
      body: JSON.stringify({ phone, otp: '123456', role: toBackendRole(uiRole) }),
    });
    setAuthToken(res.token);
    return {
      ...res.user,
      role: uiRole,
      weekly_runs: res.user.weekly_pickup_count ?? 0,
    };
  },

  onboardProvider: async (payload) => {
    if (USE_MOCK) return { user: { fssai_verified: true, status: 'ACTIVE' } };
    return apiFetch('/api/providers/onboard', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  // 2. Direct S3 Presigned Upload (PWA -> S3 directly, never street handover photos)
  uploadToS3: async (file, purpose) => {
    if (USE_MOCK) return { s3_key: `mock/${purpose}/${file.name}`, vision_status: 'PASSED' };
    const { upload_url, s3_key } = await apiFetch('/api/uploads/presign', {
      method: 'POST',
      body: JSON.stringify({
        filename: file.name || `${purpose}.jpg`,
        content_type: file.type || 'image/jpeg',
        purpose,
      }),
    });
    if (upload_url) {
      const putRes = await fetch(upload_url, {
        method: 'PUT',
        body: file,
        headers: { 'Content-Type': file.type || 'image/jpeg' },
      });
      if (!putRes.ok) throw new Error('Direct S3 upload failed');
    }
    return { s3_key, vision_status: 'PASSED' };
  },

  // 3. Boxes (Phase I & Phase II)
  getBoxes: async (phase = 'PHASE_1') => {
    if (USE_MOCK) return MOCK_BOXES.filter((b) => b.phase === phase);
    const res = await apiFetch(`/api/boxes?phase=${encodeURIComponent(phase)}`);
    return (res.boxes || [])
      .filter((b) => b.status === 'AVAILABLE')
      .map((b) => ({
        ...b,
        title: b.item_name,
        dietary_tags: normalizeDietaryTagList(b.dietary_tag),
        box_type: b.box_type || 'TRANSPARENT',
        allergens: b.allergens || [],
        rating: b.vendor_rating ?? 4.8,
        review_count: b.vendor_review_count || 124,
        vendor_cuisine: b.vendor_cuisine || (b.category === 'BAKERY' ? 'Bakery & Cafe' : 'Meals & Thalis'),
        vendor_fssai_verified: b.vendor_fssai_verified !== false,
        store_image_url: b.store_image_url || resolveDishImage(b),
        vendor_lat: b.vendor_lat ?? 11.0283,
        vendor_lng: b.vendor_lng ?? 77.0273,
        distance_km: 1.2,
        shelter_name: 'Peelamedu Night Shelter',
        cooked_at: new Date((b.cooked_at || 0) * 1000).toISOString(),
        image_url: resolveDishImage(b),
      }));
  },

  getLockedMenu: async () => {
    if (USE_MOCK) return MOCK_MENU;
    const items = await apiFetch('/api/menu');
    return (items || []).map((m) => ({
      ...m,
      name: m.item_name,
    }));
  },

  createBox: async (payload) => {
    if (USE_MOCK) {
      return { box_id: `FB-${Math.floor(5000 + Math.random() * 900)}`, ...payload, status: 'AVAILABLE' };
    }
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

  // 4. Atomic 1-Record-Per-Box Reservation (20-min window, Rs 0 in-app)
  reserveBox: async (boxId) => {
    if (USE_MOCK) {
      return { order_id: `ORD-${boxId}`, pickup_code: `#${boxId}`, box_id: boxId, expires_in_seconds: 1200 };
    }
    const res = await apiFetch(`/api/boxes/${encodeURIComponent(boxId)}/reserve`, {
      method: 'POST',
      body: JSON.stringify({ quantity: 1 }),
    });
    return {
      order_id: res.box.box_id,
      pickup_code: `#${res.pickup_otp}`,
      box_id: res.box.box_id,
      expires_in_seconds: 1200,
    };
  },

  confirmPickup: async (orderId, disclaimerAccepted) => {
    if (USE_MOCK) return { status: 'PICKED_UP' };
    return apiFetch(`/api/orders/${encodeURIComponent(orderId)}/confirm`, {
      method: 'POST',
      body: JSON.stringify({ disclaimer_accepted: disclaimerAccepted }),
    });
  },

  rejectAtCounter: async (orderId, payload) => {
    if (USE_MOCK) return { status: 'TICKET_CREATED', ticket_id: 'T-9001' };
    return apiFetch(`/api/orders/${encodeURIComponent(orderId)}/reject`, {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  // 5. Verified Post-Pickup Ratings & Comments
  submitReview: async (payload) => {
    if (USE_MOCK) return { ok: true };
    return apiFetch('/api/reviews', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  // 6. Phase II NGO & Volunteer Runner Handover
  verifyNgoOtpHandover: async (orderId, otp, coords, shelterId = null) => {
    if (USE_MOCK) return { verified: true, coupon_awarded: { code: 'SERVE30', value: 30 } };
    return apiFetch('/api/phase2/handover/ngo-otp', {
      method: 'POST',
      body: JSON.stringify({ order_id: orderId, otp, coords, shelter_id: shelterId }),
    });
  },

  // Street delivery: RAM-only ephemeral photo check via multipart/form-data (never stored in S3), NO coupon
  submitStreetHandover: async (orderId, photoFile, coords) => {
    if (USE_MOCK) {
      return { verified: true, tag: 'self-reported', stored_in_s3: false, coupon_awarded: null };
    }
    const form = new FormData();
    form.append('order_id', orderId);
    form.append('lat', String(coords?.lat ?? 0));
    form.append('lng', String(coords?.lng ?? 0));
    form.append('photo', photoFile);
    return apiFetch('/api/phase2/handover/street', { method: 'POST', body: form });
  },

  // 7. Admin Human Review Queue (Restricted)
  getReviewQueue: async () => {
    if (USE_MOCK) return MOCK_TICKETS;
    const items = await apiFetch('/api/reviews');
    return (items || [])
      .filter((t) => t.admin_decision === 'PENDING')
      .map((t) => ({
        ticket_id: t.ticket_id,
        type: t.ticket_type || 'REVIEW_TICKET',
        vendor_name: t.vendor_name || t.vendor_id || 'Partner Store',
        buyer_name: t.buyer_name || 'Buyer / System',
        vendor_trust_score: 96,
        ai_verdict: t.ai_verdict ? `${t.ai_verdict}${t.ai_summary ? ' - ' + t.ai_summary : ''}` : ((t.ai_flags || []).join(', ') || 'Flagged for human review'),
        packed_photo_url: FALLBACK_IMAGES.BAKERY,
        complaint_photo_url: FALLBACK_IMAGES.HOT_MEAL,
        description: t.comment,
        status: t.admin_decision,
      }));
  },

  resolveTicket: async (ticketId, decision, notes = '') => {
    if (USE_MOCK) return { ticket_id: ticketId, decision };
    const mappedDecision = decision === 'APPROVE_STRIKE' ? 'REJECTED' : 'APPROVED';
    return apiFetch(`/api/reviews/${encodeURIComponent(ticketId)}/decide`, {
      method: 'POST',
      body: JSON.stringify({ decision: mappedDecision, note: notes || decision }),
    });
  },

  // 8. Earned Phase I Coupons, Orders, Reviews, Impact, Follow Alerts, Shelters & AI Care
  getCoupons: async () => {
    if (USE_MOCK) return [];
    return apiFetch('/api/coupons');
  },

  getOrders: async () => {
    if (USE_MOCK) return [];
    return apiFetch('/api/orders');
  },

  getVendorReviews: async (vendorId) => {
    if (USE_MOCK) return { vendor_id: vendorId, vendor_name: 'Partner Store', avg_rating: 4.8, review_count: 0, reviews: [] };
    return apiFetch(`/api/vendors/${encodeURIComponent(vendorId)}/reviews`);
  },

  getImpactStats: async () => {
    if (USE_MOCK) return { meals_rescued: 0, kg_food_saved: 0, co2_avoided_kg: 0, inr_saved_by_students: 0 };
    return apiFetch('/api/impact');
  },

  toggleFollowVendor: async (vendorId) => {
    if (USE_MOCK) return { following: true, followed_vendors: [vendorId] };
    return apiFetch(`/api/vendors/${encodeURIComponent(vendorId)}/follow`, { method: 'POST' });
  },

  getDropAlerts: async () => {
    if (USE_MOCK) return { alerts: [], count: 0, followed_vendors: [] };
    return apiFetch('/api/alerts/drops');
  },

  getProviderImpact: async () => {
    if (USE_MOCK) {
      return {
        vendor_name: 'Warm Hearth Bakery & Cafe',
        fssai_license: 'FSSAI-21226000194821',
        boxes_rescued: 0,
        kg_food_saved: 0,
        co2_avoided_kg: 0,
        avg_rating: 4.8,
        zero_waste_partner: false,
        month_label: 'December 2026',
      };
    }
    return apiFetch('/api/provider/impact-summary');
  },

  getShelterNeeds: async () => {
    if (USE_MOCK) return { shelters: [] };
    return apiFetch('/api/shelters/needs');
  },

  updateShelterNeed: async (shelterId, payload) => {
    if (USE_MOCK) return { shelter: { shelter_id: shelterId, ...payload } };
    return apiFetch(`/api/shelters/${encodeURIComponent(shelterId)}/need`, {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  askSupportAssistant: async (message, history = []) => {
    if (USE_MOCK) {
      return { reply: 'Hi! Help&Serve Care is online in mock mode.', engine: 'mock' };
    }
    return apiFetch('/api/assistant/chat', {
      method: 'POST',
      body: JSON.stringify({ message, history }),
    });
  },

  simulatePhase2Flip: async () => {
    if (USE_MOCK) return { flipped: true };
    return apiFetch('/api/demo/flip-phase2', { method: 'POST' });
  },
};
