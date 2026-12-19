import React, { useState, useEffect } from 'react';
import { MapPin, HeartHandshake, ArrowRight, Navigation } from 'lucide-react';
import { HelpServeAPI } from '../api/client';

export default function PublicSheltersView({ onRequireAuth }) {
  const [shelters, setShelters] = useState([]);
  const [selectedId, setSelectedId] = useState('');
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    HelpServeAPI.getShelterNeeds()
      .then((res) => {
        const list = res.shelters || [];
        setShelters(list);
        if (list.length) setSelectedId(list[0].shelter_id);
      })
      .catch(() => {})
      .finally(() => setLoading(false));
  }, []);

  const selected = shelters.find((s) => s.shelter_id === selectedId) || shelters[0];

  return (
    <div className="space-y-4">
      <div className="bg-slate-900 text-white rounded-2xl p-4 space-y-3 shadow-md">
        <div className="flex items-center justify-between">
          <span className="text-xs font-bold text-amber-300 flex items-center gap-1.5">
            <HeartHandshake className="w-4 h-4" /> Phase II • Night Shelters &amp; Hunger Hotspots
          </span>
          <span className="text-[10px] font-bold bg-emerald-500/20 text-emerald-300 px-2 py-0.5 rounded-full">
            Live Read-Only
          </span>
        </div>

        <p className="text-[11px] text-slate-300 leading-relaxed">
          At 9:30 PM IST, unclaimed safe boxes automatically transition to ₹0 Free Rescue for verified NGOs and Volunteer Runners delivering to these shelters.
        </p>

        {selected && (
          <div className="rounded-xl overflow-hidden border border-slate-700 bg-slate-800">
            <iframe
              title="Coimbatore Shelter Location Pin"
              src={`https://maps.google.com/maps?q=${selected.lat},${selected.lng}&z=14&output=embed`}
              className="w-full h-48 border-0"
              loading="lazy"
              referrerPolicy="no-referrer-when-downgrade"
            />
          </div>
        )}

        {loading ? (
          <div className="text-xs text-slate-300 py-4 text-center">Loading live shelter needs...</div>
        ) : shelters.length === 0 ? (
          <div className="text-xs text-slate-300 py-4 text-center">No active shelter pins listed yet.</div>
        ) : (
          <div className="space-y-2">
            {shelters.map((s) => {
              const badgeStyle =
                s.urgency === 'HIGH'
                  ? 'bg-red-500/20 text-red-300 border-red-400/30'
                  : s.urgency === 'MEDIUM'
                  ? 'bg-emerald-500/20 text-emerald-300 border-emerald-400/30'
                  : 'bg-slate-700 text-slate-300 border-slate-600';
              const active = selected?.shelter_id === s.shelter_id;
              return (
                <button
                  key={s.shelter_id}
                  type="button"
                  onClick={() => setSelectedId(s.shelter_id)}
                  className={`w-full text-left px-3 py-2.5 rounded-xl border text-xs flex items-center justify-between transition ${
                    active ? 'bg-slate-800 border-tangerine' : 'bg-slate-800/60 border-slate-700'
                  }`}
                >
                  <div>
                    <p className="font-bold text-white flex items-center gap-1.5">
                      <MapPin className="w-3.5 h-3.5 text-tangerine shrink-0" /> {s.name}
                    </p>
                    <p className="text-[11px] text-slate-400 mt-0.5">
                      {s.area} • {s.meals_needed} meals needed tonight
                    </p>
                  </div>
                  <span className={`text-[10px] font-bold px-2 py-0.5 rounded-full border ${badgeStyle}`}>
                    {s.urgency}
                  </span>
                </button>
              );
            })}
          </div>
        )}
      </div>

      <div className="bg-white rounded-2xl p-4 border border-amber-900/10 space-y-2.5 text-xs">
        <p className="font-extrabold text-espresso flex items-center gap-1.5">
          <Navigation className="w-4 h-4 text-forest" /> Apply as Partner Store, NGO, or Runner
        </p>
        <p className="text-espresso/70">
          Sign in with Mobile or Email OTP to apply for store FSSAI onboarding, NGO rescue claims, or Volunteer Runner pickups.
        </p>
        <button
          type="button"
          onClick={() => onRequireAuth('Sign in with OTP to apply as a Partner Store, Verified NGO, or Volunteer Runner.')}
          className="w-full bg-forest hover:bg-emerald-900 text-white font-bold py-2.5 rounded-xl flex items-center justify-center gap-1.5"
        >
          Sign In to Apply or Claim Rescue Meals <ArrowRight className="w-4 h-4" />
        </button>
      </div>
    </div>
  );
}
