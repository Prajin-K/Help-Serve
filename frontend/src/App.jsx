import React, { useState, useEffect } from 'react';
import { Utensils, Clock, LogOut, ShieldCheck, MessageCircle, Send, X, Bot } from 'lucide-react';
import SplashAuth from './components/SplashAuth';
import BuyerWorkspace from './components/BuyerWorkspace';
import ProviderWorkspace from './components/ProviderWorkspace';
import NgoRunnerWorkspace from './components/NgoRunnerWorkspace';
import AdminReviewQueue from './components/AdminReviewQueue';
import { HelpServeAPI, setAuthToken } from './api/client';

const ROLES = [
  { id: 'BUYER', label: 'Buyer' },
  { id: 'PROVIDER', label: 'Provider' },
  { id: 'NGO_RUNNER', label: 'NGO / Runner' },
  { id: 'ADMIN', label: 'Admin' },
];

function getISTCountdown() {
  const now = new Date();
  const istStr = now.toLocaleString('en-US', { timeZone: 'Asia/Kolkata' });
  const ist = new Date(istStr);
  const flip = new Date(ist);
  flip.setHours(21, 30, 0, 0);
  const diff = flip - ist;
  if (diff <= 0) return { isPhase2: true, label: 'Phase II Active • ₹0 Free Rescue (IST)' };
  const h = String(Math.floor(diff / 3600000)).padStart(2, '0');
  const m = String(Math.floor((diff % 3600000) / 60000)).padStart(2, '0');
  const s = String(Math.floor((diff % 60000) / 1000)).padStart(2, '0');
  return { isPhase2: false, label: `Phase I Live • 60-80% OFF until 9:30 PM IST (${h}:${m}:${s})` };
}

export default function App() {
  const [user, setUser] = useState(null);
  const [role, setRole] = useState('BUYER');
  const [countdown, setCountdown] = useState(getISTCountdown());

  // Help&Serve Care AI Assistant Widget
  const [chatOpen, setChatOpen] = useState(false);
  const [chatInput, setChatInput] = useState('');
  const [chatBusy, setChatBusy] = useState(false);
  const [chatMessages, setChatMessages] = useState([
    {
      sender: 'bot',
      text: 'Hi! I am Help&Serve Care (Strands AI). Ask about available boxes, counter UPI/cash payments, FSSAI verification, or Phase II NGO/Runner handovers.',
    },
  ]);

  useEffect(() => {
    const t = setInterval(() => setCountdown(getISTCountdown()), 1000);
    return () => clearInterval(t);
  }, []);

  async function handleRoleSwitch(nextRole) {
    try {
      const switchedUser = await HelpServeAPI.switchRole(nextRole);
      setUser(switchedUser);
      setRole(nextRole);
    } catch {
      setRole(nextRole);
    }
  }

  async function handleSendChat(e, overrideText = null) {
    if (e) e.preventDefault();
    const text = (overrideText ?? chatInput).trim();
    if (!text || chatBusy) return;
    const next = [...chatMessages, { sender: 'user', text }];
    setChatMessages(next);
    if (!overrideText) setChatInput('');
    setChatBusy(true);
    try {
      const res = await HelpServeAPI.askSupportAssistant(text, next.slice(-6));
      setChatMessages((prev) => [...prev, { sender: 'bot', text: res.reply }]);
    } catch (err) {
      setChatMessages((prev) => [...prev, { sender: 'bot', text: `Error: ${err.message}` }]);
    } finally {
      setChatBusy(false);
    }
  }

  const quickChipsByRole = {
    BUYER: ['Pure Veg/Jain boxes now', 'How do I pay at counter?', 'My earned coupons'],
    PROVIDER: ['Check my FSSAI status', '60-80% price lock rules', 'Food safety cutoffs'],
    NGO_RUNNER: ['My weekly Cedar quota', 'Shelters needing meals', 'How do OTP coupons work?'],
    ADMIN: ['Pending review tickets', 'How does AI dispute audit work?', 'Simulate 9:30 PM flip'],
  };

  if (!user) {
    return (
      <SplashAuth
        onAuthenticated={(u) => {
          setUser(u);
          setRole(u.role || 'BUYER');
        }}
      />
    );
  }

  return (
    <div className="min-h-screen bg-oat flex flex-col max-w-md mx-auto shadow-xl border-x border-amber-900/10 relative">
      {/* Header */}
      <header className="sticky top-0 z-20 bg-oat/95 backdrop-blur border-b border-amber-900/10 px-4 py-3">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <div className="w-8 h-8 rounded-xl bg-tangerine text-white flex items-center justify-center shadow-sm">
              <Utensils className="w-4 h-4" />
            </div>
            <div>
              <h1 className="font-extrabold text-base leading-none text-espresso">Help&amp;Serve</h1>
              <p className="text-[11px] text-amber-900/60">Coimbatore • Save Food, Feed India</p>
            </div>
          </div>

          <button
            onClick={() => {
              setAuthToken('');
              setUser(null);
            }}
            className="p-2 rounded-lg text-amber-900/60 hover:bg-cream"
            title="Logout"
          >
            <LogOut className="w-4 h-4" />
          </button>
        </div>

        {/* Unified 4-Role Switcher */}
        <div className="mt-3 grid grid-cols-4 gap-1 bg-cream p-1 rounded-xl">
          {ROLES.map((r) => (
            <button
              key={r.id}
              onClick={() => handleRoleSwitch(r.id)}
              className={`text-[11px] font-semibold py-1.5 rounded-lg transition ${
                role === r.id ? 'bg-tangerine text-white shadow-sm' : 'text-espresso/70 hover:text-espresso'
              }`}
            >
              {r.label}
            </button>
          ))}
        </div>
      </header>

      {/* Asia/Kolkata Waterfall Status Banner */}
      <div
        className={`px-4 py-2 text-xs font-semibold flex items-center justify-between ${
          countdown.isPhase2 ? 'bg-espresso text-amber-200' : 'bg-forest text-white'
        }`}
      >
        <span className="flex items-center gap-1.5">
          <Clock className="w-3.5 h-3.5" />
          {countdown.label}
        </span>
        <ShieldCheck className="w-4 h-4 opacity-80" />
      </div>

      {/* Active Workspace */}
      <main className="flex-1 p-4 pb-20">
        {role === 'BUYER' && <BuyerWorkspace />}
        {role === 'PROVIDER' && <ProviderWorkspace user={user} />}
        {role === 'NGO_RUNNER' && <NgoRunnerWorkspace user={user} />}
        {role === 'ADMIN' && <AdminReviewQueue />}
      </main>

      {/* Floating Help&Serve Care AI Assistant */}
      <div className="fixed bottom-4 right-4 z-40 flex flex-col items-end gap-2">
        {chatOpen && (
          <div className="w-80 rounded-2xl bg-white border border-amber-900/15 shadow-2xl overflow-hidden flex flex-col max-h-[65vh]">
            <div className="px-3.5 py-2.5 bg-espresso text-white flex items-center justify-between">
              <span className="text-xs font-bold flex items-center gap-1.5">
                <Bot className="w-4 h-4 text-amber-300" /> Help&amp;Serve Care AI
              </span>
              <button onClick={() => setChatOpen(false)} className="text-amber-100/70 hover:text-white">
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-3 space-y-2 overflow-y-auto flex-1 bg-oat text-xs">
              {chatMessages.map((m, i) => (
                <div key={i} className={`flex ${m.sender === 'user' ? 'justify-end' : 'justify-start'}`}>
                  <div
                    className={`max-w-[85%] px-3 py-2 rounded-xl ${
                      m.sender === 'user' ? 'bg-tangerine text-white' : 'bg-white border border-amber-900/10 text-espresso'
                    }`}
                  >
                    {m.text}
                  </div>
                </div>
              ))}
              {chatBusy && <p className="text-[11px] text-espresso/60 italic">Checking live data...</p>}
            </div>
            <div className="px-2.5 py-1.5 bg-oat flex flex-wrap gap-1 border-t border-amber-900/10">
              {(quickChipsByRole[role] || quickChipsByRole.BUYER).map((chip) => (
                <button
                  key={chip}
                  type="button"
                  onClick={() => handleSendChat(null, chip)}
                  className="text-[10px] font-semibold bg-white border border-amber-900/15 text-forest px-2 py-1 rounded-full hover:bg-emerald-50"
                >
                  {chip}
                </button>
              ))}
            </div>
            <form onSubmit={handleSendChat} className="p-2 bg-white border-t border-amber-900/10 flex gap-1.5">
              <input
                value={chatInput}
                onChange={(e) => setChatInput(e.target.value)}
                placeholder="Ask Help&Serve Care..."
                className="flex-1 bg-oat border border-amber-900/15 rounded-xl px-3 py-1.5 text-xs outline-none"
              />
              <button type="submit" disabled={chatBusy} className="bg-forest text-white px-3 py-1.5 rounded-xl">
                <Send className="w-3.5 h-3.5" />
              </button>
            </form>
          </div>
        )}
        <button
          onClick={() => setChatOpen((o) => !o)}
          className="bg-forest hover:bg-emerald-900 text-white text-xs font-bold px-3.5 py-2.5 rounded-full shadow-lg flex items-center gap-1.5"
        >
          <MessageCircle className="w-4 h-4" />
          {chatOpen ? 'Close AI' : 'AI Help'}
        </button>
      </div>
    </div>
  );
}
