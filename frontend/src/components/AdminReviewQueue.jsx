import React, { useState, useEffect } from 'react';
import { ShieldAlert, Check, X, MapPin, Trash2, Plus, ClipboardList } from 'lucide-react';
import { HelpServeAPI } from '../api/client';

export default function AdminReviewQueue() {
  const [subTab, setSubTab] = useState('QUEUE'); // QUEUE | SHELTERS | AUDIT
  const [tickets, setTickets] = useState([]);
  const [shelters, setShelters] = useState([]);
  const [audits, setAudits] = useState([]);
  const [msg, setMsg] = useState('');

  // Shelter upsert form
  const [shelterName, setShelterName] = useState('');
  const [shelterArea, setShelterArea] = useState('');
  const [shelterLat, setShelterLat] = useState(11.0168);
  const [shelterLng, setShelterLng] = useState(76.9558);
  const [mealsNeeded, setMealsNeeded] = useState(25);
  const [urgency, setUrgency] = useState('HIGH');

  function loadAll() {
    HelpServeAPI.getAdminReviewQueue().then(setTickets).catch((e) => setMsg(e.message));
    HelpServeAPI.getShelterNeeds().then((r) => setShelters(r.shelters || [])).catch(() => {});
    HelpServeAPI.getAdminAuditLogs().then(setAudits).catch(() => {});
  }

  useEffect(() => {
    loadAll();
  }, []);

  async function handleDecision(ticket, decision) {
    try {
      await HelpServeAPI.decideAdminTicket(ticket.ticket_id, ticket.type, decision);
      setTickets((prev) => prev.filter((t) => t.ticket_id !== ticket.ticket_id));
      setMsg(`Ticket ${ticket.ticket_id} marked as ${decision}.`);
      HelpServeAPI.getAdminAuditLogs().then(setAudits).catch(() => {});
    } catch (err) {
      setMsg(err.message);
    }
  }

  async function handleAddShelter(e) {
    e.preventDefault();
    try {
      await HelpServeAPI.upsertAdminShelter({
        name: shelterName,
        area: shelterArea,
        lat: Number(shelterLat),
        lng: Number(shelterLng),
        meals_needed: Number(mealsNeeded),
        urgency,
      });
      setShelterName('');
      setShelterArea('');
      setMsg('Shelter / hunger hotspot saved to DynamoDB.');
      loadAll();
    } catch (err) {
      setMsg(err.message);
    }
  }

  async function handleDeleteShelter(shelterId) {
    try {
      await HelpServeAPI.deleteAdminShelter(shelterId);
      setMsg(`Removed shelter ${shelterId}.`);
      loadAll();
    } catch (err) {
      setMsg(err.message);
    }
  }

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <h2 className="font-extrabold text-base flex items-center gap-1.5 text-espresso">
          <ShieldAlert className="w-4 h-4 text-tangerine" /> Owner Admin Portal
        </h2>
        <span className="text-[10px] font-bold bg-emerald-100 text-forest px-2.5 py-1 rounded-full">
          SSM + Cognito Admins
        </span>
      </div>

      <div className="grid grid-cols-3 gap-1 bg-cream p-1 rounded-xl text-[11px] font-bold">
        <button
          onClick={() => setSubTab('QUEUE')}
          className={`py-1.5 rounded-lg ${subTab === 'QUEUE' ? 'bg-tangerine text-white' : 'text-espresso/70'}`}
        >
          Queue ({tickets.length})
        </button>
        <button
          onClick={() => setSubTab('SHELTERS')}
          className={`py-1.5 rounded-lg ${subTab === 'SHELTERS' ? 'bg-tangerine text-white' : 'text-espresso/70'}`}
        >
          Shelters ({shelters.length})
        </button>
        <button
          onClick={() => setSubTab('AUDIT')}
          className={`py-1.5 rounded-lg ${subTab === 'AUDIT' ? 'bg-tangerine text-white' : 'text-espresso/70'}`}
        >
          Audit Log
        </button>
      </div>

      {msg && <div className="text-xs bg-forest text-white px-3 py-2 rounded-xl">{msg}</div>}

      {subTab === 'QUEUE' && (
        <div className="space-y-3">
          {tickets.length === 0 ? (
            <div className="bg-white rounded-2xl p-6 text-center text-xs text-espresso/60 border border-amber-900/10">
              No pending FSSAI applications, NGO applications, AI flags, or counter disputes.
            </div>
          ) : (
            tickets.map((t) => (
              <div key={t.ticket_id} className="bg-white rounded-2xl p-4 border border-amber-900/10 space-y-3 shadow-sm">
                <div className="flex justify-between items-start">
                  <div>
                    <p className="text-xs font-extrabold text-espresso">
                      #{t.ticket_id} • {t.vendor_name}
                    </p>
                    <p className="text-[11px] text-espresso/60">Submitted by {t.buyer_name}</p>
                  </div>
                  <span className="text-[10px] font-bold bg-amber-100 text-amber-800 px-2 py-0.5 rounded-md">
                    {t.type}
                  </span>
                </div>

                <div className="bg-oat p-2.5 rounded-xl text-xs space-y-1">
                  <p className="font-bold text-tangerine">AI / Verification Note: {t.ai_verdict}</p>
                  <p className="text-espresso/80">{t.description}</p>
                </div>

                <div className="grid grid-cols-2 gap-2">
                  <button
                    onClick={() => handleDecision(t, 'APPROVED')}
                    className="bg-forest text-white font-bold py-2 rounded-xl text-xs flex items-center justify-center gap-1"
                  >
                    <Check className="w-3.5 h-3.5" /> Approve
                  </button>
                  <button
                    onClick={() => handleDecision(t, 'REJECTED')}
                    className="bg-red-600 text-white font-bold py-2 rounded-xl text-xs flex items-center justify-center gap-1"
                  >
                    <X className="w-3.5 h-3.5" /> Reject / Strike
                  </button>
                </div>
              </div>
            ))
          )}
        </div>
      )}

      {subTab === 'SHELTERS' && (
        <div className="space-y-3">
          <form onSubmit={handleAddShelter} className="bg-white rounded-2xl p-4 border border-amber-900/10 space-y-2.5 text-xs">
            <p className="font-extrabold text-espresso flex items-center gap-1.5">
              <Plus className="w-4 h-4 text-tangerine" /> Add Night Shelter / Hunger Hotspot
            </p>
            <input
              required
              value={shelterName}
              onChange={(e) => setShelterName(e.target.value)}
              placeholder="Shelter / Hotspot Name"
              className="w-full bg-oat border border-amber-900/15 rounded-xl px-3 py-2 outline-none"
            />
            <input
              required
              value={shelterArea}
              onChange={(e) => setShelterArea(e.target.value)}
              placeholder="City & Locality (e.g., RS Puram, Coimbatore)"
              className="w-full bg-oat border border-amber-900/15 rounded-xl px-3 py-2 outline-none"
            />
            <div className="grid grid-cols-2 gap-2">
              <input
                required
                type="number"
                step="0.0001"
                value={shelterLat}
                onChange={(e) => setShelterLat(e.target.value)}
                placeholder="Latitude"
                className="bg-oat border border-amber-900/15 rounded-xl px-3 py-2 outline-none"
              />
              <input
                required
                type="number"
                step="0.0001"
                value={shelterLng}
                onChange={(e) => setShelterLng(e.target.value)}
                placeholder="Longitude"
                className="bg-oat border border-amber-900/15 rounded-xl px-3 py-2 outline-none"
              />
            </div>
            <div className="grid grid-cols-2 gap-2">
              <input
                required
                type="number"
                min={0}
                value={mealsNeeded}
                onChange={(e) => setMealsNeeded(e.target.value)}
                placeholder="Meals needed"
                className="bg-oat border border-amber-900/15 rounded-xl px-3 py-2 outline-none"
              />
              <select
                value={urgency}
                onChange={(e) => setUrgency(e.target.value)}
                className="bg-oat border border-amber-900/15 rounded-xl px-3 py-2 outline-none"
              >
                <option value="HIGH">HIGH Urgency</option>
                <option value="MEDIUM">MEDIUM Urgency</option>
                <option value="FULFILLED">FULFILLED</option>
              </select>
            </div>
            <button type="submit" className="w-full bg-forest text-white font-bold py-2.5 rounded-xl">
              Save Shelter Pin
            </button>
          </form>

          {shelters.length === 0 ? (
            <div className="bg-white rounded-2xl p-5 text-center text-xs text-espresso/60 border border-amber-900/10">
              No shelters added yet. Add verified night shelters or hunger hotspots above.
            </div>
          ) : (
            shelters.map((s) => (
              <div key={s.shelter_id} className="bg-white rounded-2xl p-3 border border-amber-900/10 flex items-center justify-between text-xs">
                <div>
                  <p className="font-bold text-espresso flex items-center gap-1">
                    <MapPin className="w-3.5 h-3.5 text-tangerine" /> {s.name}
                  </p>
                  <p className="text-[11px] text-espresso/60">
                    {s.area} • {s.meals_needed} meals ({s.urgency})
                  </p>
                </div>
                <button
                  onClick={() => handleDeleteShelter(s.shelter_id)}
                  className="p-2 text-red-600 hover:bg-red-50 rounded-lg"
                  title="Delete shelter"
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              </div>
            ))
          )}
        </div>
      )}

      {subTab === 'AUDIT' && (
        <div className="space-y-2">
          {audits.length === 0 ? (
            <div className="bg-white rounded-2xl p-5 text-center text-xs text-espresso/60 border border-amber-900/10">
              No immutable admin actions recorded yet.
            </div>
          ) : (
            audits.slice(0, 30).map((a) => (
              <div key={a.audit_id} className="bg-white rounded-xl p-3 border border-amber-900/10 text-[11px] space-y-0.5">
                <p className="font-bold text-espresso flex items-center gap-1">
                  <ClipboardList className="w-3.5 h-3.5 text-forest" /> {a.action} → {a.target_id || a.target}
                </p>
                <p className="text-espresso/60">{a.details || a.detail || 'Verified owner admin action'}</p>
              </div>
            ))
          )}
        </div>
      )}
    </div>
  );
}
