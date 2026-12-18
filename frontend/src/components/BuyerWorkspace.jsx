import React, { useState, useEffect } from 'react';
import { Star, Clock, AlertTriangle, CheckCircle2, Camera, ShieldAlert, Ticket } from 'lucide-react';
import { HelpServeAPI } from '../api/client';

const FILTERS = ['All', 'Pure Veg', 'Jain Option', 'Eggless'];

export default function BuyerWorkspace() {
  const [boxes, setBoxes] = useState([]);
  const [filter, setFilter] = useState('All');
  const [activeOrder, setActiveOrder] = useState(null);
  const [secondsLeft, setSecondsLeft] = useState(1200);
  const [inspected, setInspected] = useState(false);
  const [tagMatched, setTagMatched] = useState(false);
  const [showRatingModal, setShowRatingModal] = useState(false);
  const [showComplaintModal, setShowComplaintModal] = useState(false);
  const [rating, setRating] = useState(5);
  const [comment, setComment] = useState('');
  const [complaintCategory, setComplaintCategory] = useState('SPOILED_OR_STALE');
  const [complaintDesc, setComplaintDesc] = useState('');
  const [complaintPhoto, setComplaintPhoto] = useState(null);
  const [coupons, setCoupons] = useState([]);
  const [toast, setToast] = useState('');

  function loadBoxes() {
    HelpServeAPI.getBoxes('PHASE_1').then(setBoxes).catch((e) => setToast(e.message));
    HelpServeAPI.getCoupons().then(setCoupons).catch(() => {});
  }

  useEffect(() => {
    loadBoxes();
  }, []);

  useEffect(() => {
    if (!activeOrder) return;
    const t = setInterval(() => setSecondsLeft((s) => Math.max(0, s - 1)), 1000);
    return () => clearInterval(t);
  }, [activeOrder]);

  const filtered = boxes.filter(
    (b) => filter === 'All' || (b.dietary_tags || []).includes(filter)
  );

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
      setToast('Pickup confirmed & review submitted!');
      loadBoxes();
    } catch (err) {
      setToast(err.message);
    }
  }

  async function handleSubmitComplaint(e) {
    e.preventDefault();
    try {
      let s3Key = '';
      if (complaintPhoto) {
        const up = await HelpServeAPI.uploadToS3(complaintPhoto, 'complaint_evidence');
        s3Key = up.s3_key;
      }
      await HelpServeAPI.rejectAtCounter(activeOrder.order_id, {
        category: complaintCategory,
        description: complaintDesc,
        complaint_photo_s3_key: s3Key,
      });
      setShowComplaintModal(false);
      setActiveOrder(null);
      setComplaintDesc('');
      setComplaintPhoto(null);
      setToast('Rejected for ₹0. Ticket sent to AI Audit & Human Review Queue.');
      loadBoxes();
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
          onClick={() => setShowComplaintModal(true)}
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
        {showComplaintModal && (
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
        )}
      </div>
    );
  }

  // SCREEN 2: Phase I Drop Feed
  return (
    <div className="space-y-4">
      {toast && (
        <div className="bg-forest text-white text-xs px-3 py-2 rounded-xl flex justify-between">
          <span>{toast}</span>
          <button onClick={() => setToast('')} className="font-bold">x</button>
        </div>
      )}

      {/* Earned Phase I Rescue Coupons */}
      {coupons.filter((c) => c.status === 'ACTIVE').length > 0 && (
        <div className="bg-emerald-50 border border-forest/20 rounded-2xl p-3 space-y-1.5">
          <p className="text-[11px] font-extrabold text-forest flex items-center gap-1.5">
            <Ticket className="w-3.5 h-3.5 text-tangerine" /> Your Earned Rescue Coupons
          </p>
          <div className="flex flex-wrap gap-1.5">
            {coupons
              .filter((c) => c.status === 'ACTIVE')
              .map((c) => (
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

      {/* Drop Cards */}
      {filtered.length === 0 ? (
        <div className="bg-white rounded-2xl p-6 text-center text-xs text-espresso/60 border border-amber-900/10">
          No Phase I boxes available right now. Try switching filter or check Phase II after 9:30 PM IST.
        </div>
      ) : (
        filtered.map((box) => {
          const discountPct = Math.round(((box.locked_mrp - box.price) / box.locked_mrp) * 100);
          return (
            <div key={box.box_id} className="bg-white rounded-2xl overflow-hidden shadow-sm border border-amber-900/10">
              <img src={box.image_url} alt={box.title} className="w-full h-40 object-cover" />
              <div className="p-4 space-y-2.5">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <h3 className="font-bold text-sm text-espresso">{box.vendor_name}</h3>
                    <p className="text-xs text-espresso/75">{box.title}</p>
                  </div>
                  <span className="inline-flex items-center gap-1 text-xs font-bold bg-cream px-2 py-0.5 rounded-lg">
                    <Star className="w-3 h-3 text-amber-500 fill-amber-500" /> {box.rating}
                  </span>
                </div>

                <div className="flex flex-wrap gap-1.5">
                  {(box.dietary_tags || []).map((t) => (
                    <span key={t} className="text-[10px] font-semibold bg-emerald-50 text-forest px-2 py-0.5 rounded-md">
                      {t} (Vendor-declared)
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
        })
      )}
    </div>
  );
}
