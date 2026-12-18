import React, { useState, useEffect } from 'react';
import { ShieldAlert, Check, X, Clock } from 'lucide-react';
import { HelpServeAPI } from '../api/client';

export default function AdminReviewQueue() {
  const [tickets, setTickets] = useState([]);
  const [msg, setMsg] = useState('');
  const [flipResult, setFlipResult] = useState(null);

  useEffect(() => {
    HelpServeAPI.getReviewQueue().then(setTickets).catch((e) => setMsg(e.message));
  }, []);

  async function handleDecision(ticketId, decision) {
    try {
      await HelpServeAPI.resolveTicket(ticketId, decision);
      setTickets((prev) => prev.filter((t) => t.ticket_id !== ticketId));
      setMsg(`Ticket ${ticketId} marked as ${decision}.`);
    } catch (err) {
      setMsg(err.message);
    }
  }

  async function handleSimulateFlip() {
    try {
      const res = await HelpServeAPI.simulatePhase2Flip();
      setFlipResult(res.reconciled || res);
      setMsg('9:30 PM IST Waterfall Flip executed!');
    } catch (err) {
      setMsg(err.message);
    }
  }

  return (
    <div className="space-y-4">
      {/* Demo Controls Card */}
      <div className="bg-white rounded-2xl p-4 border border-amber-900/10 space-y-2.5 shadow-sm">
        <div className="flex items-center justify-between">
          <p className="text-xs font-extrabold text-espresso flex items-center gap-1.5">
            <Clock className="w-4 h-4 text-tangerine" /> Demo Controls (EventBridge Simulator)
          </p>
          <button
            onClick={handleSimulateFlip}
            className="bg-espresso hover:bg-amber-950 text-amber-200 text-xs font-bold px-3 py-1.5 rounded-xl"
          >
            Simulate 9:30 PM IST Flip
          </button>
        </div>
        {flipResult && (
          <div className="grid grid-cols-3 gap-2 text-center bg-oat rounded-xl p-2 text-[11px]">
            <div>
              <span className="text-espresso/60 block">Flipped → ₹0</span>
              <span className="font-extrabold text-forest">{flipResult.flipped_to_phase2 ?? 0}</span>
            </div>
            <div>
              <span className="text-espresso/60 block">Released → P1</span>
              <span className="font-extrabold text-espresso">{flipResult.released_to_phase1 ?? 0}</span>
            </div>
            <div>
              <span className="text-espresso/60 block">Expired</span>
              <span className="font-extrabold text-tangerine">{flipResult.expired ?? 0}</span>
            </div>
          </div>
        )}
      </div>

      <div className="flex items-center justify-between">
        <h2 className="font-extrabold text-base flex items-center gap-1.5">
          <ShieldAlert className="w-4 h-4 text-tangerine" /> Human Review Queue
        </h2>
        <span className="text-xs font-bold bg-cream px-2.5 py-1 rounded-full">
          {tickets.length} Pending
        </span>
      </div>

      {msg && <div className="text-xs bg-forest text-white px-3 py-2 rounded-xl">{msg}</div>}

      {tickets.length === 0 ? (
        <div className="bg-white rounded-2xl p-6 text-center text-xs text-espresso/60 border border-amber-900/10">
          All AI flags, FSSAI mismatches, and disputes are resolved.
        </div>
      ) : (
        tickets.map((t) => (
          <div key={t.ticket_id} className="bg-white rounded-2xl p-4 border border-amber-900/10 space-y-3 shadow-sm">
            <div className="flex justify-between items-start">
              <div>
                <p className="text-xs font-extrabold text-espresso">
                  #{t.ticket_id} • {t.vendor_name}
                </p>
                <p className="text-[11px] text-espresso/60">Reported by {t.buyer_name}</p>
              </div>
              <span className="text-[10px] font-bold bg-amber-100 text-amber-800 px-2 py-0.5 rounded-md">
                {t.type}
              </span>
            </div>

            <div className="grid grid-cols-2 gap-2">
              <div>
                <img src={t.packed_photo_url} alt="Packed" className="w-full h-24 object-cover rounded-xl" />
                <p className="text-[10px] text-center mt-1 text-espresso/60">Provider &quot;Packed Today&quot;</p>
              </div>
              <div>
                <img src={t.complaint_photo_url} alt="Complaint" className="w-full h-24 object-cover rounded-xl" />
                <p className="text-[10px] text-center mt-1 text-espresso/60">Buyer Complaint Photo</p>
              </div>
            </div>

            <div className="bg-oat p-2.5 rounded-xl text-xs space-y-1">
              <p className="font-bold text-tangerine">Strands AI Note: {t.ai_verdict}</p>
              <p className="text-espresso/80">{t.description}</p>
            </div>

            <div className="grid grid-cols-2 gap-2">
              <button
                onClick={() => handleDecision(t.ticket_id, 'APPROVE_STRIKE')}
                className="bg-red-600 text-white font-bold py-2 rounded-xl text-xs flex items-center justify-center gap-1"
              >
                <Check className="w-3.5 h-3.5" /> Approve Strike
              </button>
              <button
                onClick={() => handleDecision(t.ticket_id, 'DISMISS')}
                className="bg-cream text-espresso font-bold py-2 rounded-xl text-xs flex items-center justify-center gap-1"
              >
                <X className="w-3.5 h-3.5" /> Dismiss
              </button>
            </div>
          </div>
        ))
      )}
    </div>
  );
}
