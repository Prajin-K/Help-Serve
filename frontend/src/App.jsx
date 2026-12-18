import { useEffect, useState } from 'react';
import {
  ShieldCheck,
  ShieldAlert,
  Store,
  ShoppingBag,
  HeartHandshake,
  UserCog,
  Clock,
  Sparkles,
  AlertTriangle,
  CheckCircle2,
  Camera,
  Ticket,
  RefreshCw,
  Phone,
  Lock,
  Upload,
  X,
  MessageCircle,
  Send,
  Bot,
} from 'lucide-react';
import { apiRequest, fileToBase64, uploadToPresignedS3 } from './api';

const ROLE_PRESETS = [
  { key: 'PROVIDER', label: 'Provider', phone: '+919000000001', role: 'PROVIDER', icon: Store },
  { key: 'BUYER', label: 'Buyer', phone: '+919000000002', role: 'BUYER', icon: ShoppingBag },
  { key: 'NGO', label: 'NGO', phone: '+919000000003', role: 'NGO', icon: HeartHandshake },
  { key: 'RUNNER', label: 'Runner', phone: '+919000000004', role: 'RUNNER', icon: HeartHandshake },
  { key: 'ADMIN', label: 'Admin', phone: '+919000000005', role: 'ADMIN', icon: UserCog },
];

export default function App() {
  const [activePreset, setActivePreset] = useState(ROLE_PRESETS[0]);
  const [session, setSession] = useState(null);
  const [boxes, setBoxes] = useState([]);
  const [menu, setMenu] = useState([]);
  const [orders, setOrders] = useState([]);
  const [coupons, setCoupons] = useState([]);
  const [reviews, setReviews] = useState([]);
  const [toast, setToast] = useState(null);
  const [loading, setLoading] = useState(false);

  // Real Phone + OTP Login / Sign-up Modal
  const [showAuthModal, setShowAuthModal] = useState(false);
  const [authPhone, setAuthPhone] = useState('');
  const [authName, setAuthName] = useState('');
  const [authArea, setAuthArea] = useState('koramangala');
  const [authRole, setAuthRole] = useState('PROVIDER');
  const [otpRequested, setOtpRequested] = useState(false);
  const [authOtp, setAuthOtp] = useState('');

  // Provider FSSAI Onboarding Form
  const [storeName, setStoreName] = useState('');
  const [fssaiNumber, setFssaiNumber] = useState('');
  const [fssaiFile, setFssaiFile] = useState(null);
  const [menuFile, setMenuFile] = useState(null);
  const [initItemName, setInitItemName] = useState('Hot Dinner Surplus Combo');
  const [initItemCategory, setInitItemCategory] = useState('HOT_MEAL');
  const [initItemMrp, setInitItemMrp] = useState(300);
  const [initItemDietary, setInitItemDietary] = useState('Pure Veg');

  // NGO Onboarding Form
  const [ngoName, setNgoName] = useState('');
  const [ngoLicenseId, setNgoLicenseId] = useState('');
  const [ngoDocFile, setNgoDocFile] = useState(null);

  // Provider Box Listing Form
  const [selectedItemId, setSelectedItemId] = useState('');
  const [listPrice, setListPrice] = useState(135);
  const [dietaryTag, setDietaryTag] = useState('Eggless');
  const [cookedHoursAgo, setCookedHoursAgo] = useState(1);
  const [packedPhotoFile, setPackedPhotoFile] = useState(null);
  const [packedPhotoB64, setPackedPhotoB64] = useState('');
  const [otpInputs, setOtpInputs] = useState({});

  // Buyer state
  const [dietFilter, setDietFilter] = useState('ALL');
  const [lastOtpBanner, setLastOtpBanner] = useState(null);
  const [complaintReason, setComplaintReason] = useState('');

  // NGO/Runner state
  const [ngoOtpInput, setNgoOtpInput] = useState('7788');
  const [streetPhotoB64, setStreetPhotoB64] = useState('');
  const [runnerQty, setRunnerQty] = useState(1);

  // AI Customer Service Assistant state
  const [chatOpen, setChatOpen] = useState(false);
  const [chatInput, setChatInput] = useState('');
  const [chatBusy, setChatBusy] = useState(false);
  const [chatMessages, setChatMessages] = useState([
    {
      sender: 'bot',
      text: 'Hi! I am Help&Serve Care (powered by Strands Agents + Amazon Bedrock). Ask me about live food boxes, FSSAI verification, Pickup OTPs, or Cedar quotas!',
      engine: 'strands-agents',
    },
  ]);

  const notify = (msg, type = 'info') => {
    setToast({ msg, type });
    setTimeout(() => setToast(null), 6000);
  };

  async function loginAs(preset) {
    setLoading(true);
    try {
      const data = await apiRequest('/api/auth/demo-login', {
        method: 'POST',
        body: { phone: preset.phone, otp: '123456', role: preset.role },
      });
      setActivePreset(preset);
      setSession(data);
      setLastOtpBanner(null);
      await refreshAll(data.token, preset.role);
    } catch (err) {
      notify(err.message, 'error');
    } finally {
      setLoading(false);
    }
  }

  async function refreshAll(token = session?.token, role = session?.active_role) {
    if (!token) return;
    try {
      const [meRes, boxRes, orderRes, couponRes] = await Promise.all([
        apiRequest('/api/me', { token }),
        apiRequest('/api/boxes', { token }),
        apiRequest('/api/orders', { token }),
        apiRequest('/api/coupons', { token }),
      ]);
      setSession((prev) => (prev ? { ...prev, user: meRes.user, active_role: meRes.active_role } : prev));
      setBoxes(boxRes.boxes || []);
      setOrders(orderRes || []);
      setCoupons(couponRes || []);

      if (role === 'PROVIDER') {
        const m = await apiRequest('/api/menu', { token });
        setMenu(m || []);
        if (m && m.length > 0) {
          setSelectedItemId((cur) => (m.some((item) => item.item_id === cur) ? cur : m[0].item_id));
        }
      }
      if (role === 'ADMIN') {
        const r = await apiRequest('/api/reviews', { token });
        setReviews(r || []);
      }
    } catch (err) {
      notify(err.message, 'error');
    }
  }

  useEffect(() => {
    loginAs(ROLE_PRESETS[0]);
  }, []);

  async function handleRequestOtp(e) {
    e.preventDefault();
    setLoading(true);
    try {
      const res = await apiRequest('/api/auth/request-otp', {
        method: 'POST',
        body: { phone: authPhone, name: authName, role: authRole, area: authArea },
      });
      setOtpRequested(true);
      notify(`${res.message} (Hint: ${res.demo_otp_hint})`, 'success');
    } catch (err) {
      notify(err.message, 'error');
    } finally {
      setLoading(false);
    }
  }

  async function handleVerifyOtp(e) {
    e.preventDefault();
    setLoading(true);
    try {
      const data = await apiRequest('/api/auth/verify-otp', {
        method: 'POST',
        body: { phone: authPhone, otp: authOtp, role: authRole },
      });
      setSession(data);
      setActivePreset({ key: authRole, label: authRole, phone: data.user.phone, role: authRole });
      setShowAuthModal(false);
      setOtpRequested(false);
      setAuthOtp('');
      setLastOtpBanner(null);
      notify(`Signed in as ${data.user.name} (${data.active_role})`, 'success');
      await refreshAll(data.token, data.active_role);
    } catch (err) {
      notify(err.message, 'error');
    } finally {
      setLoading(false);
    }
  }

  async function handleProviderOnboard(e) {
    e.preventDefault();
    setLoading(true);
    try {
      const fssaiKey = fssaiFile ? await uploadToPresignedS3(session.token, 'fssai_doc', fssaiFile) : '';
      const menuKey = menuFile ? await uploadToPresignedS3(session.token, 'menu_scan', menuFile) : '';
      const res = await apiRequest('/api/providers/onboard', {
        method: 'POST',
        token: session.token,
        body: {
          store_name: storeName || session.user.name,
          area: session.user.area || 'koramangala',
          fssai_number: fssaiNumber,
          fssai_doc_s3_key: fssaiKey,
          menu_scan_s3_key: menuKey,
          initial_item_name: initItemName,
          initial_item_category: initItemCategory,
          initial_item_mrp: Number(initItemMrp),
          initial_item_dietary: initItemDietary,
        },
      });
      notify(`FSSAI Onboarding Submitted (${res.review_ticket.ticket_id})! Waiting for Admin approval.`, 'success');
      await refreshAll();
    } catch (err) {
      notify(err.message, 'error');
    } finally {
      setLoading(false);
    }
  }

  async function handleNgoOnboard(e) {
    e.preventDefault();
    setLoading(true);
    try {
      const docKey = ngoDocFile ? await uploadToPresignedS3(session.token, 'ngo_doc', ngoDocFile) : '';
      const res = await apiRequest('/api/ngos/onboard', {
        method: 'POST',
        token: session.token,
        body: {
          org_name: ngoName || session.user.name,
          area: session.user.area || 'koramangala',
          ngo_license_id: ngoLicenseId,
          ngo_doc_s3_key: docKey,
        },
      });
      notify(`NGO Verification Submitted (${res.review_ticket.ticket_id})! Pending Admin approval.`, 'success');
      await refreshAll();
    } catch (err) {
      notify(err.message, 'error');
    } finally {
      setLoading(false);
    }
  }

  const selectedMenuItem = menu.find((m) => m.item_id === selectedItemId) || menu[0];

  async function handleCreateBox(e) {
    e.preventDefault();
    setLoading(true);
    try {
      const s3Key = packedPhotoFile ? await uploadToPresignedS3(session.token, 'food_photo', packedPhotoFile) : '';
      const res = await apiRequest('/api/boxes', {
        method: 'POST',
        token: session.token,
        body: {
          item_id: selectedMenuItem?.item_id || selectedItemId,
          price: Number(listPrice),
          dietary_tag: dietaryTag,
          cooked_hours_ago: Number(cookedHoursAgo),
          packed_photo_s3_key: s3Key,
          packed_photo_b64: packedPhotoB64 || null,
        },
      });
      notify(`Listed! VisionGate (${res.ai_check.engine}): ${res.ai_check.summary}`, 'success');
      setPackedPhotoB64('');
      setPackedPhotoFile(null);
      await refreshAll();
    } catch (err) {
      notify(err.message, 'error');
    } finally {
      setLoading(false);
    }
  }

  async function handleReservePhase1(boxId) {
    setLoading(true);
    try {
      const res = await apiRequest(`/api/boxes/${boxId}/reserve`, { method: 'POST', token: session.token });
      setLastOtpBanner({ boxId, otp: res.pickup_otp, note: res.note });
      notify(`Reserved for 20 mins! Pickup OTP: ${res.pickup_otp}`, 'success');
      await refreshAll();
    } catch (err) {
      notify(err.message, 'error');
    } finally {
      setLoading(false);
    }
  }

  async function handleClaimPhase2(boxId) {
    setLoading(true);
    try {
      const res = await apiRequest(`/api/boxes/${boxId}/claim-phase2`, {
        method: 'POST',
        token: session.token,
        body: { quantity: Number(runnerQty) },
      });
      setLastOtpBanner({ boxId, otp: res.pickup_otp, note: 'Free Rescue Claimed! Show OTP to store.' });
      notify(`Phase II Claimed! Pickup OTP: ${res.pickup_otp}`, 'success');
      await refreshAll();
    } catch (err) {
      notify(err.message, 'error');
    } finally {
      setLoading(false);
    }
  }

  async function handleReleaseOtp(boxId) {
    setLoading(true);
    try {
      const otp = otpInputs[boxId] || '';
      const res = await apiRequest(`/api/boxes/${boxId}/release-otp`, {
        method: 'POST',
        token: session.token,
        body: { otp },
      });
      notify(`OTP Verified! Parcel released (Order ${res.order.order_id}).`, 'success');
      await refreshAll();
    } catch (err) {
      notify(err.message, 'error');
    } finally {
      setLoading(false);
    }
  }

  async function handleInspectOrder(orderId, isComplaint = false) {
    setLoading(true);
    try {
      await apiRequest(`/api/orders/${orderId}/inspect`, {
        method: 'POST',
        token: session.token,
        body: isComplaint
          ? { accepted_disclaimer: false, rating: 1, complaint_reason: complaintReason || 'Quality mismatch', comment: 'Reported on spot' }
          : { accepted_disclaimer: true, rating: 5, comment: 'Inspected fresh on spot!' },
      });
      notify(isComplaint ? 'Complaint routed to Admin Human Review Queue.' : 'Spot-check confirmed & store rated!', 'success');
      await refreshAll();
    } catch (err) {
      notify(err.message, 'error');
    } finally {
      setLoading(false);
    }
  }

  async function handleHandover(orderId, mode) {
    setLoading(true);
    try {
      const res = await apiRequest(`/api/orders/${orderId}/handover`, {
        method: 'POST',
        token: session.token,
        body: {
          handover_mode: mode,
          ngo_otp: mode === 'NGO_OTP' ? ngoOtpInput : null,
          street_photo_b64: mode === 'STREET_SELF_REPORTED' ? streetPhotoB64 || 'demo-ram-photo' : null,
        },
      });
      if (res.minted_coupon) {
        notify(`NGO OTP Handover Verified! Minted ₹${res.minted_coupon.discount_value} Coupon: ${res.minted_coupon.coupon_id}`, 'success');
      } else {
        notify(`RAM-Only AI Check: ${res.order.ephemeral_ai_result?.summary}`, 'success');
      }
      setStreetPhotoB64('');
      await refreshAll();
    } catch (err) {
      notify(err.message, 'error');
    } finally {
      setLoading(false);
    }
  }

  async function handleAdminDecision(ticketId, decision) {
    setLoading(true);
    try {
      await apiRequest(`/api/reviews/${ticketId}/decide`, {
        method: 'POST',
        token: session.token,
        body: { decision, note: `Reviewed by Admin (${decision})` },
      });
      notify(`Ticket ${ticketId} marked ${decision}.`, 'success');
      await refreshAll();
    } catch (err) {
      notify(err.message, 'error');
    } finally {
      setLoading(false);
    }
  }

  async function handleSimulate930Flip() {
    setLoading(true);
    try {
      const res = await apiRequest('/api/demo/flip-phase2', { method: 'POST', token: session?.token });
      notify(`9:30 PM IST Flip executed! Flipped ${res.reconciled.flipped_to_phase2} box(es) to ₹0 Phase II.`, 'success');
      await refreshAll();
    } catch (err) {
      notify(err.message, 'error');
    } finally {
      setLoading(false);
    }
  }

  async function handleSendChat(customText = null) {
    const text = (customText ?? chatInput).trim();
    if (!text || !session?.token || chatBusy) return;
    const nextHistory = [...chatMessages, { sender: 'user', text }];
    setChatMessages(nextHistory);
    if (!customText) setChatInput('');
    setChatBusy(true);
    try {
      const res = await apiRequest('/api/assistant/chat', {
        method: 'POST',
        token: session.token,
        body: {
          message: text,
          history: nextHistory.slice(-6).map((m) => ({ sender: m.sender, text: m.text })),
        },
      });
      setChatMessages((prev) => [...prev, { sender: 'bot', text: res.reply, engine: res.engine }]);
    } catch (err) {
      setChatMessages((prev) => [...prev, { sender: 'bot', text: `Sorry, I hit an error: ${err.message}`, engine: 'error' }]);
    } finally {
      setChatBusy(false);
    }
  }

  const quickPromptsByRole = {
    PROVIDER: ['Why is listing locked?', 'What price range can I set?', 'How do I verify Pickup OTP?'],
    BUYER: ['What boxes are available now?', 'How do I pay & inspect?', 'What if food looks spoiled?'],
    NGO: ['Are there free Phase II boxes?', 'How do NGO OTP handovers work?'],
    RUNNER: ['What is my Cedar weekly quota?', 'Is street drop photo stored?', 'How do I earn ₹50 coupons?'],
    ADMIN: ['What goes into the Review Queue?'],
  };

  const role = session?.active_role;
  const user = session?.user;
  const isProviderVerified = Boolean(user?.fssai_verified) && user?.status === 'ACTIVE';

  return (
    <div className="min-h-screen bg-slate-950 text-slate-100 pb-20 md:pb-8">
      {/* Header & Role Switcher */}
      <header className="border-b border-slate-800 bg-slate-900/90 backdrop-blur sticky top-0 z-20">
        <div className="max-w-6xl mx-auto px-4 py-3 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-xl bg-emerald-500/20 border border-emerald-500/40 flex items-center justify-center text-emerald-400 font-bold">
              H&amp;S
            </div>
            <div>
              <h1 className="text-lg font-bold tracking-tight text-white">Help&amp;Serve</h1>
              <p className="text-xs text-slate-400">2-Phase Surplus Food Rescue · AWS Serverless + Strands + Cedar</p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            <button
              onClick={() => {
                setOtpRequested(false);
                setShowAuthModal(true);
              }}
              className="px-3 py-1.5 rounded-lg text-xs font-semibold bg-sky-500/20 border border-sky-500/40 text-sky-300 hover:bg-sky-500/30 flex items-center gap-1.5 cursor-pointer"
            >
              <Phone className="w-3.5 h-3.5" />
              Phone Sign In / Register
            </button>

            <div className="hidden md:flex items-center gap-1.5">
              {ROLE_PRESETS.map((p) => {
                const Icon = p.icon;
                const active = activePreset.key === p.key;
                return (
                  <button
                    key={p.key}
                    onClick={() => loginAs(p)}
                    className={`px-3 py-1.5 rounded-lg text-xs font-medium flex items-center gap-1.5 transition cursor-pointer ${
                      active
                        ? 'bg-emerald-500 text-slate-950 shadow-sm'
                        : 'bg-slate-800 text-slate-300 hover:bg-slate-700'
                    }`}
                  >
                    <Icon className="w-3.5 h-3.5" />
                    {p.label}
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      </header>

      {/* Real Phone + OTP Sign In / Registration Modal */}
      {showAuthModal && (
        <div className="fixed inset-0 z-50 bg-slate-950/80 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="w-full max-w-md rounded-2xl border border-slate-800 bg-slate-900 p-6 space-y-4 shadow-2xl">
            <div className="flex items-center justify-between">
              <h2 className="font-bold text-white flex items-center gap-2">
                <Phone className="w-4 h-4 text-sky-400" />
                Phone Number Authentication
              </h2>
              <button onClick={() => setShowAuthModal(false)} className="text-slate-400 hover:text-white cursor-pointer">
                <X className="w-5 h-5" />
              </button>
            </div>
            <p className="text-xs text-slate-400">
              Sign in or register with your mobile number. Stores (Hotels/Cafes) and NGOs require FSSAI/License verification before listing or bulk claiming.
            </p>

            {!otpRequested ? (
              <form onSubmit={handleRequestOtp} className="space-y-3">
                <div>
                  <label className="block text-xs text-slate-400 mb-1">Account Role</label>
                  <select
                    value={authRole}
                    onChange={(e) => setAuthRole(e.target.value)}
                    className="w-full rounded-lg bg-slate-950 border border-slate-700 px-3 py-2 text-sm"
                  >
                    <option value="PROVIDER">Provider (Hotel / Bakery / Cafe)</option>
                    <option value="BUYER">Buyer (Student / Local)</option>
                    <option value="NGO">Verified NGO / Shelter</option>
                    <option value="RUNNER">Volunteer Runner</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs text-slate-400 mb-1">Mobile Number</label>
                  <input
                    required
                    placeholder="+919876543210 or 10-digit number"
                    value={authPhone}
                    onChange={(e) => setAuthPhone(e.target.value)}
                    className="w-full rounded-lg bg-slate-950 border border-slate-700 px-3 py-2 text-sm"
                  />
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label className="block text-xs text-slate-400 mb-1">Name / Store Name</label>
                    <input
                      placeholder="e.g. Spice Route Hotel"
                      value={authName}
                      onChange={(e) => setAuthName(e.target.value)}
                      className="w-full rounded-lg bg-slate-950 border border-slate-700 px-3 py-2 text-sm"
                    />
                  </div>
                  <div>
                    <label className="block text-xs text-slate-400 mb-1">Area / Locality</label>
                    <input
                      value={authArea}
                      onChange={(e) => setAuthArea(e.target.value)}
                      className="w-full rounded-lg bg-slate-950 border border-slate-700 px-3 py-2 text-sm"
                    />
                  </div>
                </div>
                <button
                  type="submit"
                  disabled={loading}
                  className="w-full py-2.5 rounded-lg bg-sky-500 hover:bg-sky-400 text-slate-950 font-semibold text-sm cursor-pointer"
                >
                  Send OTP
                </button>
              </form>
            ) : (
              <form onSubmit={handleVerifyOtp} className="space-y-3">
                <div className="rounded-lg bg-emerald-950/50 border border-emerald-500/30 p-3 text-xs text-emerald-300">
                  Sandbox/Hackathon Demo OTP for <strong>{authPhone}</strong>: <span className="font-mono font-bold">123456</span>
                </div>
                <div>
                  <label className="block text-xs text-slate-400 mb-1">Enter 6-digit OTP</label>
                  <input
                    required
                    placeholder="123456"
                    value={authOtp}
                    onChange={(e) => setAuthOtp(e.target.value)}
                    className="w-full rounded-lg bg-slate-950 border border-slate-700 px-3 py-2 text-sm font-mono tracking-widest"
                  />
                </div>
                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={() => setOtpRequested(false)}
                    className="px-4 py-2 rounded-lg bg-slate-800 text-slate-300 text-xs cursor-pointer"
                  >
                    Back
                  </button>
                  <button
                    type="submit"
                    disabled={loading}
                    className="flex-1 py-2.5 rounded-lg bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-semibold text-sm cursor-pointer"
                  >
                    Verify &amp; Sign In
                  </button>
                </div>
              </form>
            )}
          </div>
        </div>
      )}

      <main className="max-w-6xl mx-auto px-4 py-6 space-y-6">
        {/* Status & Demo Control Bar */}
        <div className="rounded-xl border border-slate-800 bg-slate-900/60 p-4 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3 text-sm">
            {user?.fssai_verified ? (
              <ShieldCheck className="w-5 h-5 text-emerald-400 shrink-0" />
            ) : (
              <ShieldAlert className="w-5 h-5 text-amber-400 shrink-0" />
            )}
            <div>
              <span className="text-slate-400">Signed in as </span>
              <span className="font-semibold text-white">{user?.name || '...'}</span>
              <span className="ml-2 px-2 py-0.5 rounded bg-slate-800 text-xs text-emerald-300 font-mono">
                {role} · {user?.phone}
              </span>
              <span
                className={`ml-2 px-2 py-0.5 rounded text-xs font-medium ${
                  user?.status === 'ACTIVE' && user?.fssai_verified
                    ? 'bg-emerald-500/20 text-emerald-300'
                    : 'bg-amber-500/20 text-amber-300'
                }`}
              >
                {user?.fssai_verified ? 'Verified' : `Verification: ${user?.status || 'PENDING'}`}
              </span>
              {user && (
                <span className="ml-2 text-xs text-slate-400">
                  Trust: {user.trust_score} · Weekly Runs: {user.weekly_pickup_count}/4
                </span>
              )}
            </div>
          </div>

          <div className="flex items-center gap-2">
            <button
              onClick={handleSimulate930Flip}
              disabled={loading}
              className="px-3 py-1.5 rounded-lg bg-amber-500/20 border border-amber-500/40 text-amber-300 hover:bg-amber-500/30 text-xs font-medium flex items-center gap-1.5 cursor-pointer"
            >
              <Clock className="w-3.5 h-3.5" />
              Simulate 9:30 PM Flip (→ ₹0)
            </button>
            <button
              onClick={() => refreshAll()}
              disabled={loading}
              className="px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-medium flex items-center gap-1.5 cursor-pointer"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              Refresh
            </button>
          </div>
        </div>

        {/* Toast */}
        {toast && (
          <div
            className={`rounded-xl p-3.5 text-sm border flex items-center gap-2 ${
              toast.type === 'error'
                ? 'bg-rose-950/60 border-rose-500/40 text-rose-200'
                : 'bg-emerald-950/60 border-emerald-500/40 text-emerald-200'
            }`}
          >
            {toast.type === 'error' ? <AlertTriangle className="w-4 h-4 shrink-0" /> : <CheckCircle2 className="w-4 h-4 shrink-0" />}
            <span>{toast.msg}</span>
          </div>
        )}

        {/* Pickup OTP Banner */}
        {lastOtpBanner && (
          <div className="rounded-xl bg-sky-950/60 border border-sky-500/40 p-4 flex flex-wrap items-center justify-between gap-3">
            <div>
              <p className="text-xs uppercase tracking-wider text-sky-300 font-semibold">Single-Use Pickup OTP (20-Min Hold)</p>
              <p className="text-sm text-slate-200 mt-0.5">{lastOtpBanner.note}</p>
            </div>
            <div className="text-2xl font-mono font-bold tracking-widest bg-slate-950 px-4 py-2 rounded-lg border border-sky-500/40 text-sky-300">
              {lastOtpBanner.otp}
            </div>
          </div>
        )}

        {/* ROLE: PROVIDER */}
        {role === 'PROVIDER' && (
          <div className="space-y-6">
            {!isProviderVerified && (
              <form onSubmit={handleProviderOnboard} className="rounded-xl border border-amber-500/40 bg-amber-950/20 p-5 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h2 className="font-semibold text-amber-200 flex items-center gap-2">
                    <Lock className="w-4 h-4 text-amber-400" />
                    Store FSSAI &amp; Menu Verification Required (Enforced by AWS Cedar)
                  </h2>
                  <span className="text-xs px-2 py-0.5 rounded bg-amber-500/20 text-amber-300">
                    Status: {user?.status || 'PENDING'}
                  </span>
                </div>
                <p className="text-xs text-slate-300">
                  Hotels, bakeries, and cafes must submit their 14-digit FSSAI Registration ID and printed menu before AWS Cedar allows listing or selling food boxes.
                </p>

                <div className="grid md:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs text-slate-400 mb-1">Store / Hotel Name</label>
                    <input
                      required
                      placeholder="e.g. Spice Route Hotel"
                      value={storeName}
                      onChange={(e) => setStoreName(e.target.value)}
                      className="w-full rounded-lg bg-slate-950 border border-slate-700 px-3 py-2 text-sm"
                    />
                  </div>
                  <div>
                    <label className="block text-xs text-slate-400 mb-1">14-Digit FSSAI Registration Number</label>
                    <input
                      required
                      maxLength={14}
                      placeholder="21226000194821"
                      value={fssaiNumber}
                      onChange={(e) => setFssaiNumber(e.target.value)}
                      className="w-full rounded-lg bg-slate-950 border border-slate-700 px-3 py-2 text-sm font-mono"
                    />
                  </div>
                </div>

                <div className="grid md:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs text-slate-400 mb-1 flex items-center gap-1">
                      <Upload className="w-3.5 h-3.5" /> FSSAI Certificate Photo (S3 Private)
                    </label>
                    <input
                      type="file"
                      accept="image/*,.pdf"
                      onChange={(e) => setFssaiFile(e.target.files?.[0] || null)}
                      className="w-full text-xs text-slate-300"
                    />
                  </div>
                  <div>
                    <label className="block text-xs text-slate-400 mb-1 flex items-center gap-1">
                      <Upload className="w-3.5 h-3.5" /> Printed Menu Card Photo (MRP Lock)
                    </label>
                    <input
                      type="file"
                      accept="image/*"
                      onChange={(e) => setMenuFile(e.target.files?.[0] || null)}
                      className="w-full text-xs text-slate-300"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-2 md:grid-cols-4 gap-3 pt-1">
                  <div className="col-span-2 md:col-span-1">
                    <label className="block text-xs text-slate-400 mb-1">Menu Item Name</label>
                    <input
                      value={initItemName}
                      onChange={(e) => setInitItemName(e.target.value)}
                      className="w-full rounded-lg bg-slate-950 border border-slate-700 px-3 py-2 text-sm"
                    />
                  </div>
                  <div>
                    <label className="block text-xs text-slate-400 mb-1">Category</label>
                    <select
                      value={initItemCategory}
                      onChange={(e) => setInitItemCategory(e.target.value)}
                      className="w-full rounded-lg bg-slate-950 border border-slate-700 px-3 py-2 text-sm"
                    >
                      <option value="HOT_MEAL">Hot Meal (4h limit)</option>
                      <option value="BAKERY">Bakery (12h limit)</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs text-slate-400 mb-1">True MRP (₹)</label>
                    <input
                      type="number"
                      value={initItemMrp}
                      onChange={(e) => setInitItemMrp(e.target.value)}
                      className="w-full rounded-lg bg-slate-950 border border-slate-700 px-3 py-2 text-sm"
                    />
                  </div>
                  <div>
                    <label className="block text-xs text-slate-400 mb-1">Dietary Tag</label>
                    <select
                      value={initItemDietary}
                      onChange={(e) => setInitItemDietary(e.target.value)}
                      className="w-full rounded-lg bg-slate-950 border border-slate-700 px-3 py-2 text-sm"
                    >
                      <option>Pure Veg</option>
                      <option>Jain</option>
                      <option>Eggless</option>
                      <option>Non-Veg</option>
                    </select>
                  </div>
                </div>

                <button
                  type="submit"
                  disabled={loading}
                  className="px-5 py-2.5 rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 font-semibold text-sm cursor-pointer"
                >
                  Submit FSSAI &amp; Menu for Admin Approval
                </button>
              </form>
            )}

            <div className="grid md:grid-cols-2 gap-6">
              <form onSubmit={handleCreateBox} className="rounded-xl border border-slate-800 bg-slate-900 p-5 space-y-4">
                <div className="flex items-center justify-between">
                  <h2 className="font-semibold text-white flex items-center gap-2">
                    <Sparkles className="w-4 h-4 text-amber-400" />
                    List Surplus Box (60–80% Price Lock)
                  </h2>
                  <span className={`text-xs ${isProviderVerified ? 'text-emerald-400' : 'text-amber-400'}`}>
                    {isProviderVerified ? user?.fssai_or_ngo_license || 'FSSAI Verified' : 'Locked by Cedar'}
                  </span>
                </div>

                <div>
                  <label className="block text-xs text-slate-400 mb-1">Locked MenuCatalog Item</label>
                  <select
                    value={selectedItemId}
                    onChange={(e) => {
                      const id = e.target.value;
                      setSelectedItemId(id);
                      const found = menu.find((m) => m.item_id === id);
                      if (found) {
                        setListPrice(Math.round(found.locked_mrp * 0.3));
                        setDietaryTag(found.dietary_tag);
                      }
                    }}
                    className="w-full rounded-lg bg-slate-950 border border-slate-700 px-3 py-2 text-sm"
                  >
                    {menu.length === 0 ? (
                      <option value="">Submit FSSAI &amp; Menu above first</option>
                    ) : (
                      menu.map((m) => (
                        <option key={m.item_id} value={m.item_id}>
                          {m.item_name} (Locked MRP: ₹{m.locked_mrp})
                        </option>
                      ))
                    )}
                  </select>
                  {selectedMenuItem && (
                    <p className="text-xs text-emerald-400 mt-1">
                      Allowed 60–80% off range: ₹{Math.round(selectedMenuItem.locked_mrp * 0.2)} – ₹
                      {Math.round(selectedMenuItem.locked_mrp * 0.4)}
                    </p>
                  )}
                </div>

                <div className="grid grid-cols-3 gap-3">
                  <div>
                    <label className="block text-xs text-slate-400 mb-1">Phase I Price (₹)</label>
                    <input
                      type="number"
                      value={listPrice}
                      onChange={(e) => setListPrice(e.target.value)}
                      className="w-full rounded-lg bg-slate-950 border border-slate-700 px-3 py-2 text-sm"
                    />
                  </div>
                  <div>
                    <label className="block text-xs text-slate-400 mb-1">Dietary Tag</label>
                    <select
                      value={dietaryTag}
                      onChange={(e) => setDietaryTag(e.target.value)}
                      className="w-full rounded-lg bg-slate-950 border border-slate-700 px-3 py-2 text-sm"
                    >
                      <option>Pure Veg</option>
                      <option>Jain</option>
                      <option>Eggless</option>
                      <option>Non-Veg</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs text-slate-400 mb-1">Cooked (hrs ago)</label>
                    <input
                      type="number"
                      step="0.5"
                      value={cookedHoursAgo}
                      onChange={(e) => setCookedHoursAgo(e.target.value)}
                      className="w-full rounded-lg bg-slate-950 border border-slate-700 px-3 py-2 text-sm"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-xs text-slate-400 mb-1">Live &ldquo;Packed Today&rdquo; Photo (S3 + Strands VisionGate)</label>
                  <input
                    type="file"
                    accept="image/*"
                    onChange={async (e) => {
                      const f = e.target.files?.[0];
                      setPackedPhotoFile(f || null);
                      if (f) setPackedPhotoB64(await fileToBase64(f));
                    }}
                    className="w-full text-xs text-slate-300 file:mr-3 file:py-1.5 file:px-3 file:rounded-lg file:border-0 file:bg-slate-800 file:text-slate-200"
                  />
                </div>

                <button
                  type="submit"
                  disabled={loading || !isProviderVerified}
                  className="w-full py-2.5 rounded-lg bg-amber-500 hover:bg-amber-400 disabled:bg-slate-800 disabled:text-slate-500 text-slate-950 font-semibold text-sm cursor-pointer"
                >
                  {isProviderVerified ? 'Run VisionGate & List Box' : 'Blocked Until FSSAI Approved'}
                </button>
              </form>

              <div className="rounded-xl border border-slate-800 bg-slate-900 p-5 space-y-3">
                <h2 className="font-semibold text-white">Active Store Boxes &amp; OTP Release</h2>
                {boxes.map((b) => (
                  <div key={b.box_id} className="rounded-lg bg-slate-950 border border-slate-800 p-3.5 space-y-2">
                    <div className="flex items-center justify-between">
                      <span className="font-medium text-sm text-white">{b.item_name}</span>
                      <span className="text-xs px-2 py-0.5 rounded bg-slate-800 text-amber-300">
                        {b.phase} · {b.status}
                      </span>
                    </div>
                    <p className="text-xs text-slate-400">
                      ₹{b.price} (MRP ₹{b.locked_mrp}) · {b.dietary_tag}
                    </p>
                    {b.status === 'RESERVED' && (
                      <div className="flex gap-2 pt-1">
                        <input
                          placeholder="Enter 4-digit OTP"
                          value={otpInputs[b.box_id] || ''}
                          onChange={(e) => setOtpInputs({ ...otpInputs, [b.box_id]: e.target.value })}
                          className="flex-1 rounded-lg bg-slate-900 border border-slate-700 px-3 py-1.5 text-xs"
                        />
                        <button
                          onClick={() => handleReleaseOtp(b.box_id)}
                          className="px-3 py-1.5 rounded-lg bg-emerald-500 text-slate-950 font-semibold text-xs cursor-pointer"
                        >
                          Verify OTP &amp; Release
                        </button>
                      </div>
                    )}
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}

        {/* ROLE: BUYER */}
        {role === 'BUYER' && (
          <div className="space-y-6">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <h2 className="font-semibold text-white">Phase I Closing-Hour Drops (60–80% Off · Pay Store Directly)</h2>
              <div className="flex gap-1.5">
                {['ALL', 'Pure Veg', 'Jain', 'Eggless'].map((tag) => (
                  <button
                    key={tag}
                    onClick={() => setDietFilter(tag)}
                    className={`px-2.5 py-1 rounded-lg text-xs cursor-pointer ${
                      dietFilter === tag ? 'bg-sky-500 text-slate-950 font-semibold' : 'bg-slate-800 text-slate-300'
                    }`}
                  >
                    {tag}
                  </button>
                ))}
              </div>
            </div>

            <div className="grid md:grid-cols-2 gap-4">
              {boxes
                .filter((b) => b.phase === 'PHASE_1' && (dietFilter === 'ALL' || b.dietary_tag === dietFilter))
                .map((b) => (
                  <div key={b.box_id} className="rounded-xl border border-slate-800 bg-slate-900 p-4 space-y-3">
                    <div className="flex justify-between items-start">
                      <div>
                        <h3 className="font-semibold text-white">{b.item_name}</h3>
                        <p className="text-xs text-slate-400">{b.vendor_name} · {b.dietary_tag}</p>
                      </div>
                      <span className="px-2 py-0.5 rounded bg-emerald-500/20 text-emerald-300 text-xs font-semibold">
                        {b.discount_pct}% OFF
                      </span>
                    </div>
                    <div className="flex items-baseline gap-2">
                      <span className="text-xl font-bold text-white">₹{b.price}</span>
                      <span className="text-xs line-through text-slate-500">₹{b.locked_mrp}</span>
                      <span className="ml-auto text-xs text-slate-400">{b.status}</span>
                    </div>
                    <button
                      disabled={b.status !== 'AVAILABLE' || loading}
                      onClick={() => handleReservePhase1(b.box_id)}
                      className="w-full py-2 rounded-lg bg-sky-500 hover:bg-sky-400 disabled:bg-slate-800 disabled:text-slate-500 text-slate-950 font-semibold text-sm cursor-pointer"
                    >
                      {b.status === 'AVAILABLE' ? 'Reserve for 20 Mins (No App Payment)' : b.status}
                    </button>
                  </div>
                ))}
            </div>

            {orders.length > 0 && (
              <div className="rounded-xl border border-slate-800 bg-slate-900 p-5 space-y-3">
                <h3 className="font-semibold text-white">My Picked-Up Orders — Spot-Check Disclaimer &amp; Complaint Box</h3>
                {orders.map((o) => (
                  <div key={o.order_id} className="rounded-lg bg-slate-950 border border-slate-800 p-3.5 flex flex-wrap items-center justify-between gap-3">
                    <div>
                      <p className="text-sm font-medium text-white">{o.item_name} (₹{o.price})</p>
                      <p className="text-xs text-slate-400">Order {o.order_id} · Inspected: {o.inspection_confirmed ? 'Yes' : 'Pending'}</p>
                    </div>
                    {!o.inspection_confirmed && (
                      <div className="flex flex-wrap items-center gap-2">
                        <button
                          onClick={() => handleInspectOrder(o.order_id, false)}
                          className="px-3 py-1.5 rounded-lg bg-emerald-500 text-slate-950 text-xs font-semibold cursor-pointer"
                        >
                          Confirm Inspected Fresh
                        </button>
                        <input
                          placeholder="Issue (optional)"
                          value={complaintReason}
                          onChange={(e) => setComplaintReason(e.target.value)}
                          className="rounded-lg bg-slate-900 border border-slate-700 px-2.5 py-1.5 text-xs"
                        />
                        <button
                          onClick={() => handleInspectOrder(o.order_id, true)}
                          className="px-3 py-1.5 rounded-lg bg-rose-500/20 border border-rose-500/40 text-rose-300 text-xs font-semibold cursor-pointer"
                        >
                          Raise Complaint
                        </button>
                      </div>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {/* ROLE: NGO & RUNNER */}
        {(role === 'NGO' || role === 'RUNNER') && (
          <div className="space-y-6">
            {role === 'NGO' && !isProviderVerified && (
              <form onSubmit={handleNgoOnboard} className="rounded-xl border border-amber-500/40 bg-amber-950/20 p-5 space-y-3">
                <h2 className="font-semibold text-amber-200 flex items-center gap-2">
                  <Lock className="w-4 h-4 text-amber-400" />
                  NGO License Verification Required (Unlimited Claims Gate)
                </h2>
                <div className="grid md:grid-cols-3 gap-3">
                  <input
                    required
                    placeholder="NGO / Shelter Name"
                    value={ngoName}
                    onChange={(e) => setNgoName(e.target.value)}
                    className="rounded-lg bg-slate-950 border border-slate-700 px-3 py-2 text-sm"
                  />
                  <input
                    required
                    placeholder="NGO Registration / License ID"
                    value={ngoLicenseId}
                    onChange={(e) => setNgoLicenseId(e.target.value)}
                    className="rounded-lg bg-slate-950 border border-slate-700 px-3 py-2 text-sm"
                  />
                  <input
                    type="file"
                    accept="image/*,.pdf"
                    onChange={(e) => setNgoDocFile(e.target.files?.[0] || null)}
                    className="text-xs text-slate-300 self-center"
                  />
                </div>
                <button
                  type="submit"
                  disabled={loading}
                  className="px-4 py-2 rounded-lg bg-amber-500 text-slate-950 font-semibold text-xs cursor-pointer"
                >
                  Submit NGO License for Admin Approval
                </button>
              </form>
            )}

            <div className="flex flex-wrap items-center justify-between gap-3">
              <h2 className="font-semibold text-white">
                Phase II Free Rescue (₹0) — {role === 'NGO' ? 'Verified NGO (Unlimited)' : 'Volunteer Runner (Cedar Cap: ≤2 parcels, ≤4/wk)'}
              </h2>
              {role === 'RUNNER' && (
                <div className="flex items-center gap-2 text-xs">
                  <span className="text-slate-400">Test Cedar Quantity:</span>
                  <input
                    type="number"
                    min="1"
                    max="5"
                    value={runnerQty}
                    onChange={(e) => setRunnerQty(e.target.value)}
                    className="w-16 rounded bg-slate-900 border border-slate-700 px-2 py-1"
                  />
                </div>
              )}
            </div>

            <div className="grid md:grid-cols-2 gap-4">
              {boxes
                .filter((b) => b.phase === 'PHASE_2')
                .map((b) => (
                  <div key={b.box_id} className="rounded-xl border border-slate-800 bg-slate-900 p-4 space-y-3">
                    <div className="flex justify-between items-start">
                      <div>
                        <h3 className="font-semibold text-white">{b.item_name}</h3>
                        <p className="text-xs text-slate-400">{b.vendor_name} · {b.dietary_tag}</p>
                      </div>
                      <span className="px-2 py-0.5 rounded bg-emerald-500/20 text-emerald-300 text-xs font-bold">₹0 FREE</span>
                    </div>
                    <button
                      disabled={b.status !== 'AVAILABLE' || loading}
                      onClick={() => handleClaimPhase2(b.box_id)}
                      className="w-full py-2 rounded-lg bg-emerald-500 hover:bg-emerald-400 disabled:bg-slate-800 disabled:text-slate-500 text-slate-950 font-semibold text-sm cursor-pointer"
                    >
                      {b.status === 'AVAILABLE' ? 'Claim Free Rescue Box' : b.status}
                    </button>
                  </div>
                ))}
            </div>

            {orders.length > 0 && (
              <div className="rounded-xl border border-slate-800 bg-slate-900 p-5 space-y-4">
                <h3 className="font-semibold text-white">Complete Handover (NGO OTP → Coupon | Street Drop → RAM-Only AI)</h3>
                {orders.map((o) => (
                  <div key={o.order_id} className="rounded-lg bg-slate-950 border border-slate-800 p-4 space-y-3">
                    <div className="flex justify-between text-sm">
                      <span className="font-medium text-white">{o.item_name}</span>
                      <span className="text-xs text-slate-400">Verified: {o.handover_verified ? 'Yes' : 'Pending'}</span>
                    </div>
                    {!o.handover_verified && (
                      <div className="grid md:grid-cols-2 gap-3">
                        <div className="p-3 rounded-lg border border-slate-800 bg-slate-900/60 space-y-2">
                          <p className="text-xs font-semibold text-emerald-300">Option A: NGO/Shelter Phone OTP (Mints ₹50 Coupon)</p>
                          <div className="flex gap-2">
                            <input
                              value={ngoOtpInput}
                              onChange={(e) => setNgoOtpInput(e.target.value)}
                              placeholder="NGO OTP"
                              className="flex-1 rounded bg-slate-950 border border-slate-700 px-2.5 py-1.5 text-xs"
                            />
                            <button
                              onClick={() => handleHandover(o.order_id, 'NGO_OTP')}
                              className="px-3 py-1.5 rounded bg-emerald-500 text-slate-950 font-semibold text-xs cursor-pointer"
                            >
                              Verify &amp; Mint
                            </button>
                          </div>
                        </div>

                        <div className="p-3 rounded-lg border border-slate-800 bg-slate-900/60 space-y-2">
                          <p className="text-xs font-semibold text-sky-300 flex items-center gap-1">
                            <Camera className="w-3.5 h-3.5" /> Option B: Street Drop (RAM-Only, Zero S3 Storage)
                          </p>
                          <input
                            type="file"
                            accept="image/*"
                            onChange={async (e) => {
                              const f = e.target.files?.[0];
                              if (f) setStreetPhotoB64(await fileToBase64(f));
                            }}
                            className="w-full text-xs text-slate-400"
                          />
                          <button
                            onClick={() => handleHandover(o.order_id, 'STREET_SELF_REPORTED')}
                            className="w-full py-1.5 rounded bg-sky-500 text-slate-950 font-semibold text-xs cursor-pointer"
                          >
                            Verify in RAM &amp; Discard Photo
                          </button>
                        </div>
                      </div>
                    )}
                  </div>
                ))}
              </div>
            )}

            {coupons.length > 0 && (
              <div className="rounded-xl border border-slate-800 bg-slate-900 p-4 flex flex-wrap gap-3">
                {coupons.map((c) => (
                  <div key={c.coupon_id} className="px-3 py-2 rounded-lg bg-emerald-500/10 border border-emerald-500/30 flex items-center gap-2 text-xs text-emerald-300">
                    <Ticket className="w-4 h-4" />
                    <span className="font-mono font-bold">{c.coupon_id}</span> · ₹{c.discount_value} Phase I Off
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {/* ROLE: ADMIN */}
        {role === 'ADMIN' && (
          <div className="rounded-xl border border-slate-800 bg-slate-900 p-5 space-y-4">
            <h2 className="font-semibold text-white">Human Review Queue (FSSAI / NGO Onboarding, AI Flags &amp; Complaints)</h2>
            {reviews.length === 0 ? (
              <p className="text-sm text-slate-400">No review tickets yet. Store FSSAI submissions, NGO licenses, AI flags, or complaints appear here.</p>
            ) : (
              reviews.map((r) => (
                <div key={r.ticket_id} className="rounded-lg bg-slate-950 border border-slate-800 p-4 flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <p className="text-sm font-semibold text-white">
                      [{r.ticket_type}] {r.ticket_id} — <span className="text-amber-300">{r.admin_decision}</span>
                    </p>
                    <p className="text-xs text-slate-400 mt-1">{r.comment}</p>
                  </div>
                  {r.admin_decision === 'PENDING' && (
                    <div className="flex gap-2">
                      <button
                        onClick={() => handleAdminDecision(r.ticket_id, 'APPROVED')}
                        className="px-3 py-1.5 rounded-lg bg-emerald-500 text-slate-950 text-xs font-semibold cursor-pointer"
                      >
                        Approve
                      </button>
                      <button
                        onClick={() => handleAdminDecision(r.ticket_id, 'REJECTED')}
                        className="px-3 py-1.5 rounded-lg bg-rose-500 text-white text-xs font-semibold cursor-pointer"
                      >
                        Reject
                      </button>
                    </div>
                  )}
                </div>
              ))
            )}
          </div>
        )}
      </main>

      {/* Floating Help&Serve Care AI Customer Service Widget */}
      <div className="fixed bottom-18 md:bottom-5 right-4 z-40 flex flex-col items-end gap-2">
        {chatOpen && (
          <div className="w-80 sm:w-96 rounded-2xl border border-slate-700 bg-slate-900 shadow-2xl overflow-hidden flex flex-col max-h-[70vh]">
            <div className="px-4 py-3 bg-slate-950 border-b border-slate-800 flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Bot className="w-4 h-4 text-emerald-400" />
                <div>
                  <p className="text-xs font-bold text-white">Help&amp;Serve Care AI</p>
                  <p className="text-[10px] text-emerald-400">Strands Agents + Bedrock Nova · {role}</p>
                </div>
              </div>
              <button onClick={() => setChatOpen(false)} className="text-slate-400 hover:text-white cursor-pointer">
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-3 space-y-2.5 overflow-y-auto flex-1 text-xs">
              {chatMessages.map((m, idx) => (
                <div key={idx} className={`flex ${m.sender === 'user' ? 'justify-end' : 'justify-start'}`}>
                  <div
                    className={`max-w-[85%] rounded-xl px-3 py-2 leading-relaxed ${
                      m.sender === 'user'
                        ? 'bg-emerald-500 text-slate-950 font-medium'
                        : 'bg-slate-800 text-slate-100 border border-slate-700'
                    }`}
                  >
                    <p className="whitespace-pre-wrap">{m.text}</p>
                    {m.engine && m.sender === 'bot' && (
                      <p className="text-[9px] text-slate-400 mt-1">{m.engine}</p>
                    )}
                  </div>
                </div>
              ))}
              {chatBusy && (
                <div className="text-[11px] text-slate-400 italic px-1">Help&amp;Serve Care is checking live data...</div>
              )}
            </div>

            <div className="px-3 pb-2 flex flex-wrap gap-1.5">
              {(quickPromptsByRole[role] || quickPromptsByRole.BUYER).map((q) => (
                <button
                  key={q}
                  onClick={() => handleSendChat(q)}
                  className="text-[10px] px-2 py-1 rounded-full bg-slate-800 hover:bg-slate-700 text-emerald-300 border border-slate-700 cursor-pointer"
                >
                  {q}
                </button>
              ))}
            </div>

            <form
              onSubmit={(e) => {
                e.preventDefault();
                handleSendChat();
              }}
              className="p-2.5 border-t border-slate-800 bg-slate-950 flex gap-2"
            >
              <input
                value={chatInput}
                onChange={(e) => setChatInput(e.target.value)}
                placeholder="Ask anything about Help&Serve..."
                className="flex-1 rounded-lg bg-slate-900 border border-slate-700 px-3 py-1.5 text-xs text-white focus:outline-none focus:border-emerald-500"
              />
              <button
                type="submit"
                disabled={chatBusy}
                className="px-3 py-1.5 rounded-lg bg-emerald-500 hover:bg-emerald-400 text-slate-950 cursor-pointer"
              >
                <Send className="w-3.5 h-3.5" />
              </button>
            </form>
          </div>
        )}

        <button
          onClick={() => setChatOpen((o) => !o)}
          className="px-4 py-2.5 rounded-full bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-bold text-xs shadow-lg flex items-center gap-2 cursor-pointer"
        >
          <MessageCircle className="w-4 h-4" />
          {chatOpen ? 'Close AI Help' : 'AI Support'}
        </button>
      </div>

      {/* Mobile Bottom Nav (Play-Store / PWA UX) */}
      <nav className="md:hidden fixed bottom-0 inset-x-0 border-t border-slate-800 bg-slate-900/95 backdrop-blur flex justify-around py-2 z-30">
        {ROLE_PRESETS.map((p) => {
          const Icon = p.icon;
          const active = activePreset.key === p.key;
          return (
            <button
              key={p.key}
              onClick={() => loginAs(p)}
              className={`flex flex-col items-center gap-0.5 text-[11px] px-2 py-1 rounded-lg ${
                active ? 'text-emerald-400 font-semibold' : 'text-slate-400'
              }`}
            >
              <Icon className="w-4 h-4" />
              {p.label}
            </button>
          );
        })}
      </nav>
    </div>
  );
}
