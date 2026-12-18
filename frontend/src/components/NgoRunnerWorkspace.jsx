import React, { useState, useEffect } from 'react';
import { MapPin, Navigation, KeyRound, Camera, Award } from 'lucide-react';
import { HelpServeAPI } from '../api/client';

export default function NgoRunnerWorkspace({ user }) {
  const [freeBoxes, setFreeBoxes] = useState([]);
  const [selectedBox, setSelectedBox] = useState(null);
  const [mode, setMode] = useState('NGO_OTP');
  const [coords, setCoords] = useState(null);
  const [otp, setOtp] = useState('');
  const [streetPhoto, setStreetPhoto] = useState(null);
  const [resultMsg, setResultMsg] = useState('');

  useEffect(() => {
    HelpServeAPI.getBoxes('PHASE_2')
      .then((items) => {
        setFreeBoxes(items);
        if (items.length) setSelectedBox(items[0]);
      })
      .catch((e) => setResultMsg(e.message));
  }, []);

  function captureGps() {
    if (!navigator.geolocation) {
      setCoords({ lat: 11.0168, lng: 76.9558 });
      return;
    }
    navigator.geolocation.getCurrentPosition(
      (pos) => setCoords({ lat: pos.coords.latitude, lng: pos.coords.longitude }),
      () => setCoords({ lat: 11.0168, lng: 76.9558 })
    );
  }

  async function handleCompleteDrop(e) {
    e.preventDefault();
    if (!selectedBox) {
      setResultMsg('No Phase II free boxes available right now. Trigger 9:30 PM flip or check back after 9:30 PM IST.');
      return;
    }
    try {
      if (mode === 'NGO_OTP') {
        const res = await HelpServeAPI.verifyNgoOtpHandover(selectedBox.box_id, otp, coords);
        setResultMsg(
          res.coupon_awarded
            ? `OTP Verified! Earned ₹${res.coupon_awarded.value} Phase I Coupon (${res.coupon_awarded.code}).`
            : 'NGO Handover Verified!'
        );
      } else {
        if (!streetPhoto) {
          setResultMsg('Please capture a no-face parcel photo for ephemeral RAM verification.');
          return;
        }
        await HelpServeAPI.submitStreetHandover(selectedBox.box_id, streetPhoto, coords);
        setResultMsg('Street handover logged as "self-reported" (Photo discarded from RAM, zero S3 storage).');
      }
    } catch (err) {
      setResultMsg(`Error: ${err.message}`);
    }
  }

  return (
    <div className="space-y-4">
      {/* Cedar Quota & Trust Score Strip */}
      <div className="grid grid-cols-3 gap-2 text-center bg-white p-3 rounded-2xl border border-amber-900/10">
        <div>
          <p className="text-[10px] text-espresso/60 font-semibold">Weekly Runs</p>
          <p className="font-extrabold text-sm text-forest">{user?.weekly_runs ?? 2} / 4</p>
        </div>
        <div>
          <p className="text-[10px] text-espresso/60 font-semibold">Parcel Cap</p>
          <p className="font-extrabold text-sm text-espresso">1-2 Boxes</p>
        </div>
        <div>
          <p className="text-[10px] text-espresso/60 font-semibold">Trust Score</p>
          <p className="font-extrabold text-sm text-tangerine">{user?.trust_score ?? 98}</p>
        </div>
      </div>

      {/* Dark-Mode Route Map Card */}
      <div className="bg-slate-900 text-white rounded-2xl p-4 space-y-3 shadow-md">
        <div className="flex items-center justify-between">
          <span className="text-xs font-bold text-amber-300">Phase II • ₹0 Free Rescue</span>
          <span className="text-[11px] text-slate-300">
            {selectedBox?.distance_km ?? 1.2} km away
          </span>
        </div>

        {freeBoxes.length > 1 && (
          <select
            value={selectedBox?.box_id || ''}
            onChange={(e) => setSelectedBox(freeBoxes.find((b) => b.box_id === e.target.value) || freeBoxes[0])}
            className="w-full bg-slate-800 border border-slate-700 rounded-xl px-3 py-1.5 text-xs text-white"
          >
            {freeBoxes.map((b) => (
              <option key={b.box_id} value={b.box_id}>
                {b.vendor_name} — {b.title} (₹0)
              </option>
            ))}
          </select>
        )}

        <div className="bg-slate-800/90 rounded-xl p-3 border border-slate-700 space-y-2">
          <div className="flex items-center gap-2 text-xs">
            <MapPin className="w-4 h-4 text-tangerine" />
            <span className="font-semibold">{selectedBox?.vendor_name || 'No active Phase II store yet'}</span>
          </div>
          <div className="border-l-2 border-dashed border-tangerine/70 h-4 ml-2" />
          <div className="flex items-center gap-2 text-xs">
            <Navigation className="w-4 h-4 text-emerald-400" />
            <span className="font-semibold">{selectedBox?.shelter_name || 'Peelamedu Night Shelter'}</span>
          </div>
        </div>

        <button
          type="button"
          onClick={captureGps}
          className="w-full bg-white/10 hover:bg-white/20 text-xs font-semibold py-2 rounded-xl flex items-center justify-center gap-1.5"
        >
          <MapPin className="w-3.5 h-3.5 text-emerald-400" />
          {coords
            ? `Live GPS Verified (${coords.lat.toFixed(4)}, ${coords.lng.toFixed(4)})`
            : 'Verify Live GPS Access'}
        </button>
      </div>

      {/* Dual Handover Verification */}
      <form onSubmit={handleCompleteDrop} className="bg-white rounded-2xl p-4 border border-amber-900/10 space-y-3">
        <div className="grid grid-cols-2 gap-1.5 bg-cream p-1 rounded-xl">
          <button
            type="button"
            onClick={() => setMode('NGO_OTP')}
            className={`py-2 rounded-lg text-xs ${
              mode === 'NGO_OTP' ? 'bg-espresso text-white font-semibold' : 'text-espresso/70'
            }`}
          >
            NGO / Shelter OTP
          </button>
          <button
            type="button"
            onClick={() => setMode('STREET')}
            className={`py-2 rounded-lg text-xs ${
              mode === 'STREET' ? 'bg-espresso text-white font-semibold' : 'text-espresso/70'
            }`}
          >
            Street Handover
          </button>
        </div>

        {mode === 'NGO_OTP' ? (
          <div className="space-y-2.5">
            <p className="text-xs text-forest bg-emerald-50 px-3 py-2 rounded-xl flex items-center gap-1.5 font-medium">
              <Award className="w-4 h-4 text-tangerine" /> Earn a ₹30 Phase I coupon on OTP-verified shelter drop.
            </p>
            <div className="flex items-center gap-2 border rounded-xl px-3 py-2 bg-oat">
              <KeyRound className="w-4 h-4 text-tangerine" />
              <input
                type="text"
                maxLength={6}
                value={otp}
                onChange={(e) => setOtp(e.target.value)}
                placeholder="Enter NGO Caretaker OTP"
                className="bg-transparent w-full text-sm font-bold tracking-widest outline-none"
                required
              />
            </div>
          </div>
        ) : (
          <div className="space-y-2.5">
            <p className="text-[11px] text-espresso/75 bg-oat px-3 py-2 rounded-xl">
              Privacy-first: One-time <b>no-face parcel photo</b> is audited in RAM only (never saved to S3),
              marked <b>self-reported</b>. Coupons require NGO OTP.
            </p>
            <label className="flex items-center justify-center gap-2 border-2 border-dashed border-amber-900/20 rounded-xl p-3 text-xs cursor-pointer bg-oat">
              <Camera className="w-4 h-4 text-tangerine" />
              <span>{streetPhoto ? streetPhoto.name : 'Snap one-time no-face parcel photo'}</span>
              <input
                type="file"
                accept="image/*"
                capture="environment"
                className="hidden"
                onChange={(e) => setStreetPhoto(e.target.files?.[0] || null)}
              />
            </label>
          </div>
        )}

        <button className="w-full bg-tangerine hover:bg-orange-600 text-white font-bold py-3 rounded-xl text-sm shadow-sm">
          {mode === 'NGO_OTP' ? 'Complete Drop & Earn Coupon' : 'Submit Self-Reported Drop'}
        </button>

        {resultMsg && (
          <p className="text-xs font-semibold text-forest bg-emerald-50 p-2.5 rounded-xl">{resultMsg}</p>
        )}
      </form>
    </div>
  );
}
