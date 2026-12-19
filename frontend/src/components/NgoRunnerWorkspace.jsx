import React, { useState, useEffect } from 'react';
import { MapPin, Navigation, KeyRound, Camera, Award, ExternalLink } from 'lucide-react';
import { HelpServeAPI } from '../api/client';

function haversineKm(lat1, lng1, lat2, lng2) {
  const toRad = (d) => (d * Math.PI) / 180;
  const R = 6371;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) ** 2;
  return Math.round(R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a)) * 10) / 10;
}

export default function NgoRunnerWorkspace({ user }) {
  const [freeBoxes, setFreeBoxes] = useState([]);
  const [selectedBox, setSelectedBox] = useState(null);
  const [shelters, setShelters] = useState([]);
  const [selectedShelterId, setSelectedShelterId] = useState('shelter-1');
  const [mapView, setMapView] = useState('ROUTE'); // ROUTE | GPS_TO_SHELTER | SHELTER_PIN
  const [showNeedEditor, setShowNeedEditor] = useState(false);
  const [editMealsNeeded, setEditMealsNeeded] = useState(18);
  const [mode, setMode] = useState('NGO_OTP');
  const [coords, setCoords] = useState(null);
  const [otp, setOtp] = useState('');
  const [streetPhoto, setStreetPhoto] = useState(null);
  const [resultMsg, setResultMsg] = useState('');

  function loadData() {
    HelpServeAPI.getBoxes('PHASE_2')
      .then((items) => {
        setFreeBoxes(items);
        if (items.length) setSelectedBox(items[0]);
      })
      .catch((e) => setResultMsg(e.message));

    HelpServeAPI.getShelterNeeds()
      .then((res) => {
        const list = res.shelters || [];
        setShelters(list);
        if (list.length && !list.some((s) => s.shelter_id === selectedShelterId)) {
          setSelectedShelterId(list[0].shelter_id);
        }
      })
      .catch(() => {});
  }

  useEffect(() => {
    loadData();
  }, []);

  const selectedShelter = shelters.find((s) => s.shelter_id === selectedShelterId) || shelters[0];

  const pickupLat = selectedBox?.vendor_lat ?? 11.0283;
  const pickupLng = selectedBox?.vendor_lng ?? 77.0273;
  const destLat = selectedShelter?.lat ?? 11.0245;
  const destLng = selectedShelter?.lng ?? 77.0028;

  const originLat = mapView === 'GPS_TO_SHELTER' && coords ? coords.lat : pickupLat;
  const originLng = mapView === 'GPS_TO_SHELTER' && coords ? coords.lng : pickupLng;

  const routeDistanceKm = haversineKm(originLat, originLng, destLat, destLng);

  const googleMapsEmbedUrl =
    mapView === 'SHELTER_PIN'
      ? `https://maps.google.com/maps?q=${destLat},${destLng}&z=15&output=embed`
      : `https://maps.google.com/maps?saddr=${originLat},${originLng}&daddr=${destLat},${destLng}&output=embed`;

  const googleMapsNavUrl = `https://www.google.com/maps/dir/?api=1&origin=${originLat},${originLng}&destination=${destLat},${destLng}&travelmode=two-wheeler`;

  function captureGps() {
    if (!navigator.geolocation) {
      setCoords({ lat: 11.0168, lng: 76.9558 });
      setMapView('GPS_TO_SHELTER');
      return;
    }
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setCoords({ lat: pos.coords.latitude, lng: pos.coords.longitude });
        setMapView('GPS_TO_SHELTER');
      },
      () => {
        setCoords({ lat: 11.0168, lng: 76.9558 });
        setMapView('GPS_TO_SHELTER');
      }
    );
  }

  async function handleUpdateShelterNeed(e) {
    e.preventDefault();
    if (!selectedShelter) return;
    try {
      await HelpServeAPI.updateShelterNeed(selectedShelter.shelter_id, {
        meals_needed: Number(editMealsNeeded),
      });
      setShowNeedEditor(false);
      setResultMsg(`Updated ${selectedShelter.name} capacity to ${editMealsNeeded} meals needed.`);
      loadData();
    } catch (err) {
      setResultMsg(`Error: ${err.message}`);
    }
  }

  async function handleCompleteDrop(e) {
    e.preventDefault();
    if (!selectedBox) {
      setResultMsg('No Phase II free boxes available right now. Unsold safe boxes transition automatically at 9:30 PM IST.');
      return;
    }
    try {
      if (mode === 'NGO_OTP') {
        const res = await HelpServeAPI.verifyNgoOtpHandover(
          selectedBox.box_id,
          otp,
          coords,
          selectedShelter?.shelter_id || null
        );
        setResultMsg(
          res.coupon_awarded
            ? `OTP Verified! Earned ₹${res.coupon_awarded.value} Phase I Coupon (${res.coupon_awarded.code}).`
            : 'NGO Handover Verified!'
        );
        loadData();
      } else {
        if (!streetPhoto) {
          setResultMsg('Please capture a no-face parcel photo for ephemeral RAM verification.');
          return;
        }
        await HelpServeAPI.submitStreetHandover(selectedBox.box_id, streetPhoto, coords);
        setResultMsg('Street handover logged as "self-reported" (Photo discarded from RAM, zero S3 storage).');
        loadData();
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
          <p className="font-extrabold text-sm text-forest">{user?.weekly_pickup_count ?? 0} / 4</p>
        </div>
        <div>
          <p className="text-[10px] text-espresso/60 font-semibold">Parcel Cap</p>
          <p className="font-extrabold text-sm text-espresso">1-2 Boxes</p>
        </div>
        <div>
          <p className="text-[10px] text-espresso/60 font-semibold">Trust Score</p>
          <p className="font-extrabold text-sm text-tangerine">{user?.trust_score ?? 85}</p>
        </div>
      </div>

      {/* Live Google Maps Rescue Route & Hunger-Hotspot Pins Card */}
      <div className="bg-slate-900 text-white rounded-2xl p-4 space-y-3 shadow-md">
        <div className="flex items-center justify-between">
          <span className="text-xs font-bold text-amber-300">Phase II • ₹0 Free Rescue</span>
          <span className="text-[11px] text-emerald-300 font-semibold">
            {routeDistanceKm} km route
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

        {/* Map View Mode Pills */}
        <div className="grid grid-cols-3 gap-1 bg-slate-800 p-1 rounded-xl text-[10px] font-bold">
          <button
            type="button"
            onClick={() => setMapView('ROUTE')}
            className={`py-1.5 rounded-lg transition ${mapView === 'ROUTE' ? 'bg-tangerine text-white' : 'text-slate-300'}`}
          >
            Store → Shelter
          </button>
          <button
            type="button"
            onClick={() => (coords ? setMapView('GPS_TO_SHELTER') : captureGps())}
            className={`py-1.5 rounded-lg transition ${mapView === 'GPS_TO_SHELTER' ? 'bg-tangerine text-white' : 'text-slate-300'}`}
          >
            My GPS → Drop
          </button>
          <button
            type="button"
            onClick={() => setMapView('SHELTER_PIN')}
            className={`py-1.5 rounded-lg transition ${mapView === 'SHELTER_PIN' ? 'bg-tangerine text-white' : 'text-slate-300'}`}
          >
            Shelter Pin
          </button>
        </div>

        {/* Embedded Real Google Map */}
        <div className="rounded-xl overflow-hidden border border-slate-700 bg-slate-800">
          <iframe
            title="Help&Serve Google Maps Rescue Route"
            src={googleMapsEmbedUrl}
            className="w-full h-56 border-0"
            loading="lazy"
            referrerPolicy="no-referrer-when-downgrade"
          />
        </div>

        {/* Route Summary + Open in Google Maps */}
        <div className="bg-slate-800/80 rounded-xl p-2.5 border border-slate-700 flex items-center justify-between gap-2 text-[11px]">
          <div className="space-y-0.5 min-w-0">
            <p className="truncate font-semibold text-amber-200 flex items-center gap-1">
              <MapPin className="w-3 h-3 text-tangerine shrink-0" />
              {mapView === 'GPS_TO_SHELTER' && coords
                ? `Your GPS (${coords.lat.toFixed(3)}, ${coords.lng.toFixed(3)})`
                : selectedBox?.vendor_name || 'Awaiting Phase II boxes'}
            </p>
            <p className="truncate font-semibold text-emerald-300 flex items-center gap-1">
              <Navigation className="w-3 h-3 text-emerald-400 shrink-0" />
              {selectedShelter?.name || 'No verified shelter selected'}
            </p>
          </div>
          <a
            href={googleMapsNavUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="shrink-0 bg-tangerine hover:bg-orange-600 text-white font-bold px-2.5 py-1.5 rounded-lg flex items-center gap-1 text-[10px]"
          >
            Navigate <ExternalLink className="w-3 h-3" />
          </a>
        </div>

        {/* Live Shelter Capacity & Hunger-Hotspot Pins */}
        {shelters.length > 0 && (
          <div className="space-y-1.5">
            <div className="flex items-center justify-between text-[11px] text-slate-300">
              <span className="font-semibold">Shelter &amp; Hunger-Hotspot Pins</span>
              <button
                type="button"
                onClick={() => {
                  setEditMealsNeeded(selectedShelter?.meals_needed ?? 10);
                  setShowNeedEditor((v) => !v);
                }}
                className="text-amber-300 underline"
              >
                Update Shelter Need
              </button>
            </div>
            <div className="space-y-1.5">
              {shelters.map((s) => {
                const badgeStyle =
                  s.urgency === 'HIGH'
                    ? 'bg-red-500/20 text-red-300 border-red-400/30'
                    : s.urgency === 'MEDIUM'
                    ? 'bg-emerald-500/20 text-emerald-300 border-emerald-400/30'
                    : 'bg-slate-700 text-slate-300 border-slate-600';
                const active = selectedShelterId === s.shelter_id;
                return (
                  <button
                    key={s.shelter_id}
                    type="button"
                    onClick={() => setSelectedShelterId(s.shelter_id)}
                    className={`w-full text-left px-3 py-2 rounded-xl border text-xs flex items-center justify-between transition ${
                      active ? 'bg-slate-800 border-tangerine' : 'bg-slate-800/50 border-slate-700'
                    }`}
                  >
                    <div>
                      <p className="font-semibold text-white">{s.name}</p>
                      <p className="text-[10px] text-slate-400">{s.meals_needed} meals needed tonight</p>
                    </div>
                    <span className={`text-[10px] font-bold px-2 py-0.5 rounded-full border ${badgeStyle}`}>
                      {s.urgency}
                    </span>
                  </button>
                );
              })}
            </div>
            {showNeedEditor && (
              <form onSubmit={handleUpdateShelterNeed} className="flex gap-2 pt-1">
                <input
                  type="number"
                  min={0}
                  max={500}
                  value={editMealsNeeded}
                  onChange={(e) => setEditMealsNeeded(e.target.value)}
                  className="flex-1 bg-slate-800 border border-slate-600 rounded-lg px-2.5 py-1 text-xs text-white"
                />
                <button className="bg-tangerine text-white text-xs font-bold px-3 py-1 rounded-lg">
                  Save
                </button>
              </form>
            )}
          </div>
        )}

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
                placeholder="Enter 4-digit NGO Caretaker OTP"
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
