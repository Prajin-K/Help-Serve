import React, { useState, useEffect } from 'react';
import {
  Star,
  Clock,
  AlertTriangle,
  CheckCircle2,
  Camera,
  ShieldAlert,
  Ticket,
  Heart,
  Bell,
  Leaf,
  Package,
  X,
  ArrowLeft,
  ChevronRight,
  Store,
} from 'lucide-react';
import { HelpServeAPI } from '../api/client';

const FILTERS = ['All', 'Pure Veg', 'Jain Option', 'Eggless'];

export default function BuyerWorkspace() {
  const [tab, setTab] = useState('EXPLORE'); // EXPLORE | ORDERS
  const [boxes, setBoxes] = useState([]);
  const [filter, setFilter] = useState('All');
  const [selectedVendorId, setSelectedVendorId] = useState(null);
  const [activeOrder, setActiveOrder] = useState(null);
  const [secondsLeft, setSecondsLeft] = useState(1200);
  const [inspected, setInspected] = useState(false);
  const [tagMatched, setTagMatched] = useState(false);
  const [showRatingModal, setShowRatingModal] = useState(false);
  const [showComplaintModal, setShowComplaintModal] = useState(false);
  const [complaintOrderId, setComplaintOrderId] = useState('');
  const [rating, setRating] = useState(5);
  const [comment, setComment] = useState('');
  const [complaintCategory, setComplaintCategory] = useState('SPOILED_OR_STALE');
  const [complaintDesc, setComplaintDesc] = useState('');
  const [complaintPhoto, setComplaintPhoto] = useState(null);

  const [coupons, setCoupons] = useState([]);
  const [orders, setOrders] = useState([]);
  const [impact, setImpact] = useState({ meals_rescued: 0, kg_food_saved: 0, co2_avoided_kg: 0, inr_saved_by_students: 0 });
  const [dropAlerts, setDropAlerts] = useState([]);
  const [followedVendors, setFollowedVendors] = useState([]);
  const [alertDismissed, setAlertDismissed] = useState(false);
  const [reviewsSheet, setReviewsSheet] = useState(null);
  const [toast, setToast] = useState('');

  function loadAll() {
    HelpServeAPI.getBoxes('PHASE_1').then(setBoxes).catch((e) => setToast(e.message));
    HelpServeAPI.getCoupons().then(setCoupons).catch(() => {});
    HelpServeAPI.getOrders().then(setOrders).catch(() => {});
    HelpServeAPI.getImpactStats().then(setImpact).catch(() => {});
    HelpServeAPI.getDropAlerts()
      .then((res) => {
        setDropAlerts(res.alerts || []);
        setFollowedVendors(res.followed_vendors || []);
      })
      .catch(() => {});
  }

  useEffect(() => {
    loadAll();
  }, []);

  useEffect(() => {
    if (!activeOrder) return;
    const t = setInterval(() => setSecondsLeft((s) => Math.max(0, s - 1)), 1000);
    return () => clearInterval(t);
  }, [activeOrder]);

  const filtered = boxes.filter(
    (b) => filter === 'All' || (b.dietary_tags || []).includes(filter)
  );

  async function handleToggleFollow(vendorId) {
    try {
      const res = await HelpServeAPI.toggleFollowVendor(vendorId);
      setFollowedVendors(res.followed_vendors || []);
      setAlertDismissed(false);
      HelpServeAPI.getDropAlerts().then((r) => setDropAlerts(r.alerts || [])).catch(() => {});
      setToast(res.following ? 'Store followed! Flash drop alerts enabled.' : 'Unfollowed store.');
    } catch (err) {
      setToast(err.message);
    }
  }

  async function handleOpenReviews(vendorId) {
    try {
      const data = await HelpServeAPI.getVendorReviews(vendorId);
      setReviewsSheet(data);
    } catch (err) {
      setToast(err.message);
    }
  }

  async function handleReserve(box) {
    try {
      const order = await HelpServeAPI.reserveBox(box.box_id);
      setActiveOrder({ ...order, box });
      setSecondsLeft(order.expires_in_seconds || 1200);
      setInspected(false);
      setTagMatched(false);
    } catch (err) {
      setToast(err.message);
    }
  }

  async function handleConfirmPickup() {
    try {
      await HelpServeAPI.confirmPickup(activeOrder.order_id, true);
      setShowRatingModal(true);
    } catch (err) {
      setToast(err.message);
    }
  }

  async function handleSubmitReview(e) {
    e.preventDefault();
    try {
      await HelpServeAPI.submitReview({
        order_id: activeOrder.order_id,
        vendor_id: activeOrder.box.vendor_id,
        overall_rating: rating,
        comment,
      });
      setShowRatingModal(false);
      setActiveOrder(null);
      setComment('');
      setToast('Pickup confirmed & verified review submitted!');
      loadAll();
    } catch (err) {
      setToast(err.message);
    }
  }

  async function handleSubmitComplaint(e) {
    e.preventDefault();
    const targetOrderId = complaintOrderId || activeOrder?.order_id;
    if (!targetOrderId) return;
    try {
      let s3Key = '';
      if (complaintPhoto) {
        const up = await HelpServeAPI.uploadToS3(complaintPhoto, 'complaint_evidence');
        s3Key = up.s3_key;
      }
      await HelpServeAPI.rejectAtCounter(targetOrderId, {
        category: complaintCategory,
        description: complaintDesc,
        complaint_photo_s3_key: s3Key,
      });
      setShowComplaintModal(false);
      setComplaintOrderId('');
      setActiveOrder(null);
      setComplaintDesc('');
      setComplaintPhoto(null);
      setToast('Ticket sent to Strands AI Dispute Audit & Admin Human Review Queue.');
      loadAll();
    } catch (err) {
      setToast(err.message);
    }
  }

  // SCREEN 3: Spot-Check & Pay Directly at Store Counter (NO QR Scanner)
  if (activeOrder) {
    const mins = String(Math.floor(secondsLeft / 60)).padStart(2, '0');
    const secs = String(secondsLeft % 60).padStart(2, '0');
    const canConfirm = inspected && tagMatched;

    return (
      <div className="space-y-4">
        <div className="flex items-center justify-between">
          <h2 className="font-bold text-base">Counter Verification</h2>
          <span className="inline-flex items-center gap-1 bg-cream text-espresso text-xs font-bold px-3 py-1 rounded-full">
            <Clock className="w-3.5 h-3.5 text-tangerine" /> {mins}:{secs} left
          </span>
        </div>

        {/* Mandatory Spot-Check Disclaimer Gate */}
        <div className="bg-white rounded-2xl p-4 shadow-sm border border-amber-900/10 space-y-3">
          <h3 className="font-bold text-sm flex items-center gap-1.5">
            <AlertTriangle className="w-4 h-4 text-tangerine" /> Spot-Check Verification
          </h3>
          <label className="flex items-start gap-2.5 text-xs cursor-pointer">
            <input
              type="checkbox"
              checked={inspected}
              onChange={(e) => setInspected(e.target.checked)}
              className="mt-0.5 accent-forest w-4 h-4"
            />
            <span>I have physically inspected the open food parcel at the store counter.</span>
          </label>
          <label className="flex items-start gap-2.5 text-xs cursor-pointer">
            <input
              type="checkbox"
              checked={tagMatched}
              onChange={(e) => setTagMatched(e.target.checked)}
              className="mt-0.5 accent-forest w-4 h-4"
            />
            <span>The food appears fresh and matches the vendor-declared dietary tags.</span>
          </label>
        </div>

        {/* Pay Directly at Store Counter (Mediator Only - Zero In-App Payment) */}
        <div className="bg-white rounded-2xl p-4 shadow-sm border border-amber-900/10 space-y-3">
          <h3 className="font-bold text-sm">Pay Directly at Store Counter</h3>
          <p className="text-xs text-espresso/75">
            Amount due to <span className="font-semibold">{activeOrder.box.vendor_name}</span>:{' '}
            <span className="font-extrabold text-tangerine text-sm">₹{activeOrder.box.price}</span>
            <br />
            Pay via Cash or the store&apos;s own UPI at the counter. Help&amp;Serve does not process payments.
          </p>
          <div className="bg-oat border border-dashed border-amber-800/30 rounded-xl p-3 text-center">
            <p className="text-[11px] uppercase tracking-wider text-espresso/60 font-semibold">
              Show Pickup Code to Cashier
            </p>
            <p className="text-xl font-extrabold text-espresso mt-0.5">{activeOrder.pickup_code}</p>
          </div>
        </div>

        <button
          disabled={!canConfirm}
          onClick={handleConfirmPickup}
          className="w-full bg-tangerine disabled:opacity-40 text-white font-bold py-3 rounded-xl shadow-sm transition"
        >
          Confirm Pickup (Unlocks Rating)
        </button>

        <button
          onClick={() => {
            setComplaintOrderId(activeOrder.order_id);
            setShowComplaintModal(true);
          }}
          className="w-full border border-tangerine text-tangerine font-bold py-2.5 rounded-xl text-sm hover:bg-orange-50 transition"
        >
          Reject at Counter (₹0) / Complaint Box
        </button>

        {/* Post-Pickup Rating Modal */}
        {showRatingModal && (
          <div className="fixed inset-0 bg-black/50 z-50 flex items-end sm:items-center justify-center p-4">
            <form onSubmit={handleSubmitReview} className="bg-white rounded-2xl p-5 w-full max-w-sm space-y-3">
              <h3 className="font-bold text-base flex items-center gap-1.5">
                <CheckCircle2 className="w-5 h-5 text-forest" /> Rate Your Experience
              </h3>
              <div className="flex gap-2 justify-center py-1">
                {[1, 2, 3, 4, 5].map((n) => (
                  <button
                    key={n}
                    type="button"
                    onClick={() => setRating(n)}
                    className={`p-1 ${n <= rating ? 'text-amber-500' : 'text-gray-300'}`}
                  >
                    <Star className="w-7 h-7 fill-current" />
                  </button>
                ))}
              </div>
              <textarea
                rows={3}
                value={comment}
                onChange={(e) => setComment(e.target.value)}
                placeholder="Share quick feedback on freshness & portions..."
                className="w-full border rounded-xl p-2.5 text-xs outline-none focus:border-tangerine"
                required
              />
              <button className="w-full bg-forest text-white font-bold py-2.5 rounded-xl text-sm">
                Submit Verified Review
              </button>
            </form>
          </div>
        )}

        {/* Complaint Box Modal */}
        {showComplaintModal && renderComplaintModal()}
      </div>
    );
  }

  function renderComplaintModal() {
    return (
      <div className="fixed inset-0 bg-black/50 z-50 flex items-end sm:items-center justify-center p-4">
        <form onSubmit={handleSubmitComplaint} className="bg-white rounded-2xl p-5 w-full max-w-sm space-y-3">
          <h3 className="font-bold text-base flex items-center gap-1.5 text-red-700">
            <ShieldAlert className="w-5 h-5" /> Complaint Box (₹0 Paid)
          </h3>
          <select
            value={complaintCategory}
            onChange={(e) => setComplaintCategory(e.target.value)}
            className="w-full border rounded-xl p-2 text-xs"
          >
            <option value="SPOILED_OR_STALE">Spoiled / Stale Food</option>
            <option value="BAIT_AND_SWITCH">Bait-and-Switch / Portion Mismatch</option>
            <option value="DIETARY_VIOLATION">Wrong Dietary Tag (Veg/Jain/Eggless)</option>
            <option value="FAKE_MRP">Inflated / Fake MRP</option>
          </select>
          <label className="flex items-center gap-2 border border-dashed rounded-xl p-3 text-xs cursor-pointer bg-oat">
            <Camera className="w-4 h-4 text-tangerine" />
            <span>{complaintPhoto ? complaintPhoto.name : 'Capture live evidence photo (S3)'}</span>
            <input
              type="file"
              accept="image/*"
              capture="environment"
              className="hidden"
              onChange={(e) => setComplaintPhoto(e.target.files?.[0] || null)}
            />
          </label>
          <textarea
            rows={2}
            value={complaintDesc}
            onChange={(e) => setComplaintDesc(e.target.value)}
            placeholder="Describe what went wrong..."
            className="w-full border rounded-xl p-2 text-xs"
            required
          />
          <div className="flex gap-2">
            <button
              type="button"
              onClick={() => setShowComplaintModal(false)}
              className="flex-1 py-2 rounded-xl text-xs font-semibold"
            >
              Cancel
            </button>
            <button className="flex-1 bg-red-600 text-white py-2 rounded-xl text-xs font-bold">
              Submit to AI Audit
            </button>
          </div>
        </form>
      </div>
    );
  }

  const activeCoupons = coupons.filter((c) => c.status === 'ACTIVE');

  return (
    <div className="space-y-4">
      {/* 2-Tab Switcher: Explore Drops | My Orders & Coupons */}
      <div className="grid grid-cols-2 gap-1.5 bg-cream p-1 rounded-xl">
        <button
          onClick={() => setTab('EXPLORE')}
          className={`py-2 rounded-lg text-xs font-bold transition ${
            tab === 'EXPLORE' ? 'bg-espresso text-white' : 'text-espresso/70'
          }`}
        >
          Explore Drops
        </button>
        <button
          onClick={() => setTab('ORDERS')}
          className={`py-2 rounded-lg text-xs font-bold transition ${
            tab === 'ORDERS' ? 'bg-espresso text-white' : 'text-espresso/70'
          }`}
        >
          My Orders &amp; Coupons ({activeCoupons.length})
        </button>
      </div>

      {toast && (
        <div className="bg-forest text-white text-xs px-3 py-2 rounded-xl flex justify-between">
          <span>{toast}</span>
          <button onClick={() => setToast('')} className="font-bold">x</button>
        </div>
      )}

      {tab === 'EXPLORE' ? (
        <>
          {/* Live Impact Strip */}
          <div className="grid grid-cols-3 gap-2 text-center bg-white p-3 rounded-2xl border border-amber-900/10 shadow-sm">
            <div>
              <p className="text-[10px] text-espresso/60 font-semibold">Meals Rescued</p>
              <p className="font-extrabold text-sm text-forest">{impact.meals_rescued}</p>
            </div>
            <div>
              <p className="text-[10px] text-espresso/60 font-semibold flex items-center justify-center gap-1">
                <Leaf className="w-3 h-3 text-forest" /> kg Saved
              </p>
              <p className="font-extrabold text-sm text-espresso">{impact.kg_food_saved} kg</p>
            </div>
            <div>
              <p className="text-[10px] text-espresso/60 font-semibold">₹ Saved</p>
              <p className="font-extrabold text-sm text-tangerine">₹{impact.inr_saved_by_students}</p>
            </div>
          </div>

          {/* Flash Drop Alert Banner from Followed Stores */}
          {!alertDismissed && dropAlerts.length > 0 && (
            <div className="bg-orange-50 border border-tangerine/30 rounded-2xl p-3 flex items-start justify-between gap-2">
              <div className="flex items-start gap-2 text-xs">
                <Bell className="w-4 h-4 text-tangerine shrink-0 mt-0.5" />
                <div>
                  <p className="font-bold text-espresso">Followed Store Flash Drop!</p>
                  <p className="text-espresso/75 text-[11px]">
                    {dropAlerts[0].vendor_name} dropped {dropAlerts.length} box(es) at {dropAlerts[0].discount_pct}% off!
                  </p>
                </div>
              </div>
              <button onClick={() => setAlertDismissed(true)} className="text-espresso/50 hover:text-espresso">
                <X className="w-4 h-4" />
              </button>
            </div>
          )}

          {/* Earned Phase I Rescue Coupons Quick Strip */}
          {activeCoupons.length > 0 && (
            <div className="bg-emerald-50 border border-forest/20 rounded-2xl p-3 space-y-1.5">
              <p className="text-[11px] font-extrabold text-forest flex items-center gap-1.5">
                <Ticket className="w-3.5 h-3.5 text-tangerine" /> Your Earned Rescue Coupons
              </p>
              <div className="flex flex-wrap gap-1.5">
                {activeCoupons.map((c) => (
                  <span
                    key={c.coupon_id}
                    className="text-[11px] font-bold bg-white border border-forest/20 text-espresso px-2.5 py-1 rounded-lg"
                  >
                    {c.coupon_id} • ₹{c.discount_value} Off
                  </span>
                ))}
              </div>
            </div>
          )}

          {/* Dietary Filters */}
          <div className="flex gap-2 overflow-x-auto pb-1">
            {FILTERS.map((f) => (
              <button
                key={f}
                onClick={() => setFilter(f)}
                className={`px-3 py-1.5 rounded-full text-xs font-semibold whitespace-nowrap border transition ${
                  filter === f
                    ? 'bg-espresso text-white border-espresso'
                    : 'bg-white text-espresso/80 border-amber-900/15'
                }`}
              >
                {f}
              </button>
            ))}
          </div>

          {/* Store-First Swiggy-Style Feed OR Inside Selected Store Menu */}
          {(() => {
            const storeMap = new Map();
            for (const box of filtered) {
              const vid = box.vendor_id || box.vendor_name;
              if (!storeMap.has(vid)) {
                storeMap.set(vid, {
                  vendor_id: vid,
                  vendor_name: box.vendor_name,
                  area: box.area || 'Peelamedu, Coimbatore',
                  rating: box.rating,
                  review_count: box.review_count,
                  image_url: box.image_url,
                  boxes: [],
                  minPrice: box.price,
                  maxDiscountPct: Math.round(((box.locked_mrp - box.price) / box.locked_mrp) * 100),
                  dietary_tags: new Set(),
                });
              }
              const s = storeMap.get(vid);
              s.boxes.push(box);
              s.minPrice = Math.min(s.minPrice, box.price);
              s.maxDiscountPct = Math.max(
                s.maxDiscountPct,
                Math.round(((box.locked_mrp - box.price) / box.locked_mrp) * 100)
              );
              (box.dietary_tags || []).forEach((t) => s.dietary_tags.add(t));
            }
            const stores = Array.from(storeMap.values());
            const activeStore = selectedVendorId ? storeMap.get(selectedVendorId) : null;

            if (filtered.length === 0) {
              return (
                <div className="bg-white rounded-2xl p-6 text-center text-xs text-espresso/60 border border-amber-900/10">
                  No Phase I boxes available right now. Try switching filter or check Phase II after 9:30 PM IST.
                </div>
              );
            }

            if (activeStore) {
              const isFollowed = followedVendors.includes(activeStore.vendor_id);
              return (
                <div className="space-y-3">
                  <button
                    type="button"
                    onClick={() => setSelectedVendorId(null)}
                    className="inline-flex items-center gap-1.5 text-xs font-bold text-espresso bg-cream hover:bg-amber-100 px-3 py-1.5 rounded-full"
                  >
                    <ArrowLeft className="w-3.5 h-3.5" /> Back to Cafes &amp; Bakeries
                  </button>

                  {/* Store Header Banner */}
                  <div className="bg-white rounded-2xl p-4 border border-amber-900/10 shadow-sm space-y-2">
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <h3 className="font-extrabold text-base text-espresso flex items-center gap-1.5">
                          <Store className="w-4 h-4 text-tangerine" /> {activeStore.vendor_name}
                        </h3>
                        <p className="text-[11px] text-espresso/60">
                          {activeStore.area} • {activeStore.boxes.length} surplus box(es) available
                        </p>
                      </div>
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => handleOpenReviews(activeStore.vendor_id)}
                          className="inline-flex items-center gap-1 text-xs font-bold bg-cream hover:bg-amber-100 px-2 py-1 rounded-lg"
                        >
                          <Star className="w-3 h-3 text-amber-500 fill-amber-500" /> {activeStore.rating}
                          <span className="text-[10px] text-espresso/60">({activeStore.review_count})</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => handleToggleFollow(activeStore.vendor_id)}
                          className={`text-[10px] font-bold px-2.5 py-1 rounded-full flex items-center gap-1 ${
                            isFollowed ? 'bg-tangerine text-white' : 'bg-oat text-espresso border border-amber-900/15'
                          }`}
                        >
                          <Heart className={`w-3 h-3 ${isFollowed ? 'fill-current' : ''}`} />
                          {isFollowed ? 'Following' : 'Follow'}
                        </button>
                      </div>
                    </div>
                  </div>

                  {/* Individual Surplus Food Boxes Inside This Store */}
                  {activeStore.boxes.map((box) => {
                    const discountPct = Math.round(((box.locked_mrp - box.price) / box.locked_mrp) * 100);
                    return (
                      <div key={box.box_id} className="bg-white rounded-2xl overflow-hidden shadow-sm border border-amber-900/10">
                        <div className="relative">
                          <img src={box.image_url} alt={box.title} className="w-full h-36 object-cover" />
                          <span className="absolute top-2.5 left-2.5 text-[10px] font-extrabold bg-espresso/85 text-white px-2.5 py-1 rounded-full">
                            {box.box_type === 'MYSTERY' ? 'Mystery Bag' : 'Transparent Box'}
                          </span>
                        </div>

                        <div className="p-4 space-y-2.5">
                          <h4 className="font-bold text-sm text-espresso">{box.title}</h4>

                          <div className="flex flex-wrap gap-1.5">
                            {(box.dietary_tags || []).map((t) => (
                              <span key={t} className="text-[10px] font-semibold bg-emerald-50 text-forest px-2 py-0.5 rounded-md">
                                {t} (Vendor-declared)
                              </span>
                            ))}
                            {(box.allergens || []).map((a) => (
                              <span key={a} className="text-[10px] font-semibold bg-amber-50 text-amber-800 px-2 py-0.5 rounded-md">
                                {a} (Vendor-declared)
                              </span>
                            ))}
                            <span className="text-[10px] font-medium bg-oat text-espresso/70 px-2 py-0.5 rounded-md">
                              Cooked {new Date(box.cooked_at).toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit', timeZone: 'Asia/Kolkata' })} IST (Vendor-declared)
                            </span>
                          </div>

                          <div className="flex items-center justify-between pt-1">
                            <div className="flex items-baseline gap-2">
                              <span className="text-xl font-extrabold text-tangerine">₹{box.price}</span>
                              <span className="text-xs line-through text-espresso/45">MRP ₹{box.locked_mrp}</span>
                            </div>
                            <span className="text-[11px] font-bold bg-orange-100 text-tangerine px-2 py-0.5 rounded-md">
                              {discountPct}% OFF
                            </span>
                          </div>

                          <button
                            onClick={() => handleReserve(box)}
                            className="w-full bg-tangerine hover:bg-orange-600 text-white font-bold py-2.5 rounded-xl text-sm shadow-sm transition"
                          >
                            Reserve for ₹0 (Inspect &amp; Pay at Counter)
                          </button>
                          <p className="text-[10px] text-center text-espresso/55">
                            Held for 20 mins • Pay store directly after spot-checking
                          </p>
                        </div>
                      </div>
                    );
                  })}
                </div>
              );
            }

            // Store Directory Cards (First Screen — tap a Cafe/Bakery to see its available food)
            return stores.map((st) => {
              const isFollowed = followedVendors.includes(st.vendor_id);
              return (
                <div
                  key={st.vendor_id}
                  onClick={() => setSelectedVendorId(st.vendor_id)}
                  className="bg-white rounded-2xl overflow-hidden shadow-sm border border-amber-900/10 cursor-pointer hover:border-tangerine/50 transition"
                >
                  <div className="relative">
                    <img src={st.image_url} alt={st.vendor_name} className="w-full h-40 object-cover" />
                    <span className="absolute top-2.5 left-2.5 text-[10px] font-extrabold bg-forest text-white px-2.5 py-1 rounded-full">
                      {st.boxes.length} {st.boxes.length === 1 ? 'Box' : 'Boxes'} Available
                    </span>
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        handleToggleFollow(st.vendor_id);
                      }}
                      className={`absolute top-2.5 right-2.5 text-[10px] font-bold px-2.5 py-1 rounded-full flex items-center gap-1 shadow-sm ${
                        isFollowed ? 'bg-tangerine text-white' : 'bg-white/95 text-espresso'
                      }`}
                    >
                      <Heart className={`w-3 h-3 ${isFollowed ? 'fill-current' : ''}`} />
                      {isFollowed ? 'Following' : 'Follow'}
                    </button>
                  </div>

                  <div className="p-4 space-y-2.5">
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <h3 className="font-extrabold text-base text-espresso">{st.vendor_name}</h3>
                        <p className="text-xs text-espresso/65">{st.area}</p>
                      </div>
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          handleOpenReviews(st.vendor_id);
                        }}
                        className="inline-flex items-center gap-1 text-xs font-bold bg-cream hover:bg-amber-100 px-2 py-1 rounded-lg"
                        title="View verified reviews"
                      >
                        <Star className="w-3 h-3 text-amber-500 fill-amber-500" /> {st.rating}
                        <span className="text-[10px] text-espresso/60">({st.review_count})</span>
                      </button>
                    </div>

                    <div className="flex flex-wrap gap-1.5">
                      {Array.from(st.dietary_tags).map((t) => (
                        <span key={t} className="text-[10px] font-semibold bg-emerald-50 text-forest px-2 py-0.5 rounded-md">
                          {t} (Vendor-declared)
                        </span>
                      ))}
                    </div>

                    <div className="flex items-center justify-between pt-1 border-t border-amber-900/10">
                      <div>
                        <span className="text-xs text-espresso/60">Starting from </span>
                        <span className="text-lg font-extrabold text-tangerine">₹{st.minPrice}</span>
                        <span className="ml-2 text-[10px] font-bold bg-orange-100 text-tangerine px-2 py-0.5 rounded-md">
                          Up to {st.maxDiscountPct}% OFF
                        </span>
                      </div>
                      <span className="inline-flex items-center gap-1 text-xs font-extrabold text-tangerine">
                        View Menu <ChevronRight className="w-4 h-4" />
                      </span>
                    </div>
                  </div>
                </div>
              );
            });
          })()}
        </>
      ) : (
        /* MY ORDERS & COUPONS TAB */
        <div className="space-y-4">
          <div className="bg-white rounded-2xl p-4 border border-amber-900/10 space-y-2">
            <h3 className="font-bold text-sm flex items-center gap-1.5 text-forest">
              <Ticket className="w-4 h-4 text-tangerine" /> Your Earned Rescue Coupons
            </h3>
            {activeCoupons.length === 0 ? (
              <p className="text-xs text-espresso/60">No coupons yet. Volunteer NGO OTP drops mint ₹30 Phase I coupons.</p>
            ) : (
              <div className="flex flex-wrap gap-2">
                {activeCoupons.map((c) => (
                  <div key={c.coupon_id} className="bg-emerald-50 border border-forest/20 px-3 py-2 rounded-xl text-xs font-bold text-espresso">
                    {c.coupon_id} • ₹{c.discount_value} Off
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="space-y-2.5">
            <h3 className="font-bold text-sm flex items-center gap-1.5">
              <Package className="w-4 h-4 text-tangerine" /> Your Orders
            </h3>
            {orders.length === 0 ? (
              <div className="bg-white rounded-2xl p-5 text-center text-xs text-espresso/60 border border-amber-900/10">
                No orders yet. Reserve a Phase I box from Explore Drops!
              </div>
            ) : (
              orders.map((o) => (
                <div key={o.order_id} className="bg-white rounded-2xl p-4 border border-amber-900/10 space-y-2">
                  <div className="flex justify-between items-start">
                    <div>
                      <p className="text-xs font-extrabold text-espresso">{o.item_name}</p>
                      <p className="text-[11px] text-espresso/60">{o.vendor_name} • ₹{o.price}</p>
                    </div>
                    <span className="text-[10px] font-bold bg-cream px-2 py-0.5 rounded-md">
                      {o.inspection_confirmed ? 'Verified Pickup' : 'Active'}
                    </span>
                  </div>
                  <button
                    onClick={() => {
                      setComplaintOrderId(o.order_id);
                      setShowComplaintModal(true);
                    }}
                    className="w-full border border-red-500/40 text-red-700 font-bold py-1.5 rounded-xl text-xs hover:bg-red-50"
                  >
                    Report Issue / Complaint Box
                  </button>
                </div>
              ))
            )}
          </div>
        </div>
      )}

      {/* Verified Store Reviews Bottom Sheet */}
      {reviewsSheet && (
        <div className="fixed inset-0 bg-black/50 z-50 flex items-end sm:items-center justify-center p-4">
          <div className="bg-white rounded-2xl p-5 w-full max-w-sm space-y-3 max-h-[75vh] overflow-y-auto">
            <div className="flex items-center justify-between">
              <div>
                <h3 className="font-bold text-sm text-espresso">{reviewsSheet.vendor_name}</h3>
                <p className="text-xs text-espresso/60">
                  ★ {reviewsSheet.avg_rating} • {reviewsSheet.review_count} verified reviews
                </p>
              </div>
              <button onClick={() => setReviewsSheet(null)} className="text-espresso/60">
                <X className="w-5 h-5" />
              </button>
            </div>
            {reviewsSheet.reviews.length === 0 ? (
              <p className="text-xs text-espresso/60 py-4 text-center">No written reviews yet.</p>
            ) : (
              reviewsSheet.reviews.map((r) => (
                <div key={r.ticket_id} className="bg-oat rounded-xl p-3 text-xs space-y-1">
                  <div className="flex justify-between font-bold">
                    <span>{r.buyer_name}</span>
                    <span className="text-amber-600">★ {r.rating}/5</span>
                  </div>
                  <p className="text-espresso/80">{r.comment}</p>
                </div>
              ))
            )}
          </div>
        </div>
      )}

      {showComplaintModal && renderComplaintModal()}
    </div>
  );
}
