import { useEffect, useState } from 'react';
import {
  ShieldCheck,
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
} from 'lucide-react';
import { apiRequest, fileToBase64 } from './api';

const ROLE_PRESETS = [
  { key: 'PROVIDER', label: 'Provider', phone: '+919000000001', role: 'PROVIDER', icon: Store, color: 'amber' },
  { key: 'BUYER', label: 'Buyer', phone: '+919000000002', role: 'BUYER', icon: ShoppingBag, color: 'sky' },
  { key: 'NGO', label: 'NGO', phone: '+919000000003', role: 'NGO', icon: HeartHandshake, color: 'emerald' },
  { key: 'RUNNER', label: 'Runner', phone: '+919000000004', role: 'RUNNER', icon: HeartHandshake, color: 'teal' },
  { key: 'ADMIN', label: 'Admin', phone: '+919000000005', role: 'ADMIN', icon: UserCog, color: 'violet' },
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

  // Provider form
  const [selectedItemId, setSelectedItemId] = useState('menu-1');
  const [listPrice, setListPrice] = useState(135);
  const [dietaryTag, setDietaryTag] = useState('Eggless');
  const [cookedHoursAgo, setCookedHoursAgo] = useState(1);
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

  const notify = (msg, type = 'info') => {
    setToast({ msg, type });
    setTimeout(() => setToast(null), 5000);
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
      const [boxRes, orderRes, couponRes] = await Promise.all([
        apiRequest('/api/boxes', { token }),
        apiRequest('/api/orders', { token }),
        apiRequest('/api/coupons', { token }),
      ]);
      setBoxes(boxRes.boxes || []);
      setOrders(orderRes || []);
      setCoupons(couponRes || []);

      if (role === 'PROVIDER') {
        const m = await apiRequest('/api/menu', { token });
        setMenu(m || []);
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

  const selectedMenuItem = menu.find((m) => m.item_id === selectedItemId) || menu[0];

  async function handleCreateBox(e) {
    e.preventDefault();
    setLoading(true);
    try {
      let s3Key = '';
      if (packedPhotoB64) {
        const presign = await apiRequest('/api/uploads/presign', {
          method: 'POST',
          token: session.token,
          body: { purpose: 'food_photo', filename: 'packed_today.jpg' },
        });
        s3Key = presign.s3_key;
      }
      const res = await apiRequest('/api/boxes', {
        method: 'POST',
        token: session.token,
        body: {
          item_id: selectedItemId,
          price: Number(listPrice),
          dietary_tag: dietaryTag,
          cooked_hours_ago: Number(cookedHoursAgo),
          packed_photo_s3_key: s3Key,
          packed_photo_b64: packedPhotoB64 || null,
        },
      });
      notify(`Listed! VisionGate (${res.ai_check.engine}): ${res.ai_check.summary}`, 'success');
      setPackedPhotoB64('');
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

  const role = session?.active_role;

  return (
    <div className="min-h-screen bg-slate-950 text-slate-100">
      {/* Header & Role Switcher */}
      <header className="border-b border-slate-800 bg-slate-900/80 backdrop-blur sticky top-0 z-20">
        <div className="max-w-6xl mx-auto px-4 py-3 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-xl bg-emerald-500/20 border border-emerald-500/40 flex items-center justify-center text-emerald-400 font-bold">
              H&S
            </div>
            <div>
              <h1 className="text-lg font-bold tracking-tight text-white">Help&amp;Serve</h1>
              <p className="text-xs text-slate-400">2-Phase Surplus Food Rescue · AWS Serverless + Strands + Cedar</p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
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
      </header>

      <main className="max-w-6xl mx-auto px-4 py-6 space-y-6">
        {/* Status & Demo Control Bar */}
        <div className="rounded-xl border border-slate-800 bg-slate-900/60 p-4 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3 text-sm">
            <ShieldCheck className="w-5 h-5 text-emerald-400 shrink-0" />
            <div>
              <span className="text-slate-400">Signed in as </span>
              <span className="font-semibold text-white">{session?.user?.name || '...'}</span>
              <span className="ml-2 px-2 py-0.5 rounded bg-slate-800 text-xs text-emerald-300 font-mono">
                {role} · Demo OTP: 123456
              </span>
              {session?.user && (
                <span className="ml-2 text-xs text-slate-400">
                  Trust: {session.user.trust_score} · Weekly Runs: {session.user.weekly_pickup_count}/4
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
          <div className="grid md:grid-cols-2 gap-6">
            <form onSubmit={handleCreateBox} className="rounded-xl border border-slate-800 bg-slate-900 p-5 space-y-4">
              <div className="flex items-center justify-between">
                <h2 className="font-semibold text-white flex items-center gap-2">
                  <Sparkles className="w-4 h-4 text-amber-400" />
                  List Surplus Box (60–80% Price Lock)
                </h2>
                <span className="text-xs text-slate-400">FSSAI Verified</span>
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
                  {menu.map((m) => (
                    <option key={m.item_id} value={m.item_id}>
                      {m.item_name} (Locked MRP: ₹{m.locked_mrp})
                    </option>
                  ))}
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
                <label className="block text-xs text-slate-400 mb-1">Live &ldquo;Packed Today&rdquo; Photo (Strands VisionGate)</label>
                <input
                  type="file"
                  accept="image/*"
                  onChange={async (e) => {
                    const f = e.target.files?.[0];
                    if (f) setPackedPhotoB64(await fileToBase64(f));
                  }}
                  className="w-full text-xs text-slate-300 file:mr-3 file:py-1.5 file:px-3 file:rounded-lg file:border-0 file:bg-slate-800 file:text-slate-200"
                />
              </div>

              <button
                type="submit"
                disabled={loading}
                className="w-full py-2.5 rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 font-semibold text-sm cursor-pointer"
              >
                Run VisionGate &amp; List Box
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

            {/* Spot-Check Inspection & Complaint Box */}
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

            {/* Dual Handover Verification */}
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
            <h2 className="font-semibold text-white">Human Review Queue (AI Flags, FSSAI Mismatches &amp; Complaints)</h2>
            {reviews.length === 0 ? (
              <p className="text-sm text-slate-400">No review tickets yet. Flagged VisionGate listings or buyer complaints appear here.</p>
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
                        Reject (-10 Trust)
                      </button>
                    </div>
                  )}
                </div>
              ))
            )}
          </div>
        )}
      </main>
    </div>
  );
}
