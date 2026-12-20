import React, { useState, useEffect } from 'react';
import {
  Utensils,
  Clock,
  LogOut,
  ShieldCheck,
  MessageCircle,
  Send,
  X,
  Bot,
  UserCog,
  Store,
  HeartHandshake,
  Trash2,
  MapPin,
  Camera,
  LogIn,
} from 'lucide-react';
import SplashAuth from './components/SplashAuth';
import BuyerWorkspace from './components/BuyerWorkspace';
import ProviderWorkspace from './components/ProviderWorkspace';
import NgoRunnerWorkspace from './components/NgoRunnerWorkspace';
import AdminReviewQueue from './components/AdminReviewQueue';
import PublicSheltersView from './components/PublicSheltersView';
import LegalPrivacyModal, { LegalContent } from './components/LegalPrivacyModal';
import { HelpServeAPI, setAuthToken, getAuthToken } from './api/client';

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
  const pathLower = typeof window !== 'undefined' ? window.location.pathname.toLowerCase() : '';
  const isPublicLegalRoute = ['/privacy', '/terms', '/delete-account'].includes(pathLower);

  const [user, setUser] = useState(null);
  const [role, setRole] = useState('BUYER');
  const [guestTab, setGuestTab] = useState('EXPLORE'); // EXPLORE | SHELTERS
  const [authModalOpen, setAuthModalOpen] = useState(false);
  const [authPrompt, setAuthPrompt] = useState('');
  const [authInitialTab, setAuthInitialTab] = useState('USER');
  const [authInitialSubMode, setAuthInitialSubMode] = useState('REGISTER');
  const [cognitoGroups, setCognitoGroups] = useState([]);
  const [bootstrapping, setBootstrapping] = useState(Boolean(getAuthToken()));
  const [countdown, setCountdown] = useState(getISTCountdown());

  // Account, Partner Onboarding & DPDP Deletion Modal
  const [accountOpen, setAccountOpen] = useState(false);
  const [onboardTab, setOnboardTab] = useState('STATUS'); // STATUS | PROVIDER | NGO
  const [pendingOnboardTab, setPendingOnboardTab] = useState(null);
  const [globalNotice, setGlobalNotice] = useState('');
  const [onboardMsg, setOnboardMsg] = useState('');
  const [legalSection, setLegalSection] = useState(null);
  const [confirmDelete, setConfirmDelete] = useState(false);

  // Provider application form
  const [provStoreName, setProvStoreName] = useState('');
  const [provCuisine, setProvCuisine] = useState('Bakery & Cafe');
  const [provAddress, setProvAddress] = useState('');
  const [provArea, setProvArea] = useState('Coimbatore');
  const [provLat, setProvLat] = useState(11.0168);
  const [provLng, setProvLng] = useState(76.9558);
  const [provFssai, setProvFssai] = useState('');
  const [provItemName, setProvItemName] = useState('');
  const [provCategory, setProvCategory] = useState('BAKERY');
  const [provMrp, setProvMrp] = useState(300);
  const [provDietary, setProvDietary] = useState('Pure Veg');
  const [provDocFile, setProvDocFile] = useState(null);

  // NGO application form
  const [ngoOrgName, setNgoOrgName] = useState('');
  const [ngoArea, setNgoArea] = useState('Coimbatore');
  const [ngoLicense, setNgoLicense] = useState('');
  const [ngoDocFile, setNgoDocFile] = useState(null);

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

  useEffect(() => {
    if (!getAuthToken()) {
      setBootstrapping(false);
      return;
    }
    HelpServeAPI.getMe()
      .then((res) => {
        setUser(res.user);
        setCognitoGroups(res.cognito_groups || []);
        setRole(res.active_role === 'NGO' || res.active_role === 'RUNNER' ? 'NGO_RUNNER' : res.active_role || 'BUYER');
      })
      .catch(() => setAuthToken(''))
      .finally(() => setBootstrapping(false));
  }, []);

  const userRoles = user?.roles || ['BUYER'];
  const isOwnerAdmin = userRoles.includes('ADMIN') && cognitoGroups.includes('Admins');
  const visibleRoles = [
    { id: 'BUYER', label: 'Explore', backendRole: 'BUYER' },
    ...(userRoles.includes('PROVIDER') ? [{ id: 'PROVIDER', label: 'My Store', backendRole: 'PROVIDER' }] : []),
    ...(userRoles.includes('NGO') || userRoles.includes('RUNNER')
      ? [{ id: 'NGO_RUNNER', label: 'Rescue', backendRole: userRoles.includes('NGO') ? 'NGO' : 'RUNNER' }]
      : []),
    ...(isOwnerAdmin ? [{ id: 'ADMIN', label: 'Admin', backendRole: 'ADMIN' }] : []),
  ];

  async function handleRoleSwitch(r) {
    try {
      const res = await HelpServeAPI.switchRole(r.backendRole);
      setUser(res.user);
      setCognitoGroups(res.cognito_groups || []);
      setRole(r.id);
    } catch (err) {
      setOnboardMsg(err.message);
      setAccountOpen(true);
    }
  }

  function captureStoreGps() {
    if (!navigator.geolocation) return;
    navigator.geolocation.getCurrentPosition((pos) => {
      setProvLat(Number(pos.coords.latitude.toFixed(6)));
      setProvLng(Number(pos.coords.longitude.toFixed(6)));
      setOnboardMsg('GPS coordinates captured for your store.');
    });
  }

  async function handleApplyProvider(e) {
    e.preventDefault();
    setOnboardMsg('Submitting Provider FSSAI application...');
    try {
      let fssai_doc_s3_key = '';
      if (provDocFile) {
        const up = await HelpServeAPI.uploadToS3(provDocFile, 'fssai_license');
        fssai_doc_s3_key = up.s3_key;
      }
      await HelpServeAPI.applyProvider({
        store_name: provStoreName,
        cuisine: provCuisine,
        address: provAddress,
        area: provArea,
        lat: Number(provLat),
        lng: Number(provLng),
        fssai_number: provFssai,
        fssai_doc_s3_key,
        initial_item_name: provItemName,
        initial_item_category: provCategory,
        initial_item_mrp: Number(provMrp),
        initial_item_dietary: provDietary,
      });
      setOnboardMsg('Provider application submitted! Status: Pending Owner Admin verification.');
      setOnboardTab('STATUS');
    } catch (err) {
      setOnboardMsg(`Error: ${err.message}`);
    }
  }

  async function handleApplyNgo(e) {
    e.preventDefault();
    setOnboardMsg('Submitting NGO registration application...');
    try {
      let ngo_doc_s3_key = '';
      if (ngoDocFile) {
        const up = await HelpServeAPI.uploadToS3(ngoDocFile, 'ngo_license');
        ngo_doc_s3_key = up.s3_key;
      }
      await HelpServeAPI.applyNgo({
        org_name: ngoOrgName,
        area: ngoArea,
        ngo_license_id: ngoLicense,
        ngo_doc_s3_key,
      });
      setOnboardMsg('NGO application submitted! Status: Pending Owner Admin verification.');
      setOnboardTab('STATUS');
    } catch (err) {
      setOnboardMsg(`Error: ${err.message}`);
    }
  }

  async function handleRegisterRunner() {
    try {
      const res = await HelpServeAPI.applyRunner();
      setUser((prev) => ({ ...prev, roles: res.roles }));
      setOnboardMsg('Volunteer Runner enabled! Cedar quotas active (max 2 boxes/pickup, 4 runs/week).');
    } catch (err) {
      setOnboardMsg(`Error: ${err.message}`);
    }
  }

  async function handleDeleteAccount() {
    try {
      await HelpServeAPI.deleteAccount();
      setUser(null);
      setAccountOpen(false);
    } catch (err) {
      setOnboardMsg(`Deletion error: ${err.message}`);
    }
  }

  function openAuthPrompt(
    message = '',
    targetOnboardTab = null,
    roleTab = 'USER',
    subMode = 'REGISTER'
  ) {
    setAuthPrompt(message);
    setPendingOnboardTab(targetOnboardTab);
    setAuthInitialTab(roleTab);
    setAuthInitialSubMode(subMode);
    setAuthModalOpen(true);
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
    GUEST: ['How does 60–80% off work?', 'How do I pay at the counter?', '9:30 PM Free Rescue?', 'Register a Store or NGO?'],
    BUYER: ['How does 60–80% off work?', 'How do I pay at the counter?', '9:30 PM Free Rescue?', 'Register a Store or NGO?'],
    PROVIDER: ['Check my FSSAI status', 'How does 60–80% off work?', 'Food safety cutoffs'],
    NGO_RUNNER: ['My weekly Cedar quota', '9:30 PM Free Rescue?', 'How do OTP coupons work?'],
    ADMIN: ['Pending review tickets', 'How does AI dispute audit work?'],
  };

  const activeChatChips = quickChipsByRole[user ? role : 'GUEST'] || quickChipsByRole.GUEST;

  const floatingCareAiWidget = (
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
            {activeChatChips.map((chip) => (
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
  );

  if (isPublicLegalRoute) {
    const section = pathLower === '/terms' ? 'TERMS' : pathLower === '/delete-account' ? 'DELETE' : 'PRIVACY';
    return (
      <div className="min-h-screen bg-oat max-w-md mx-auto p-6 space-y-4">
        <div className="flex items-center justify-between">
          <h1 className="font-extrabold text-lg text-espresso">Help&amp;Serve Legal &amp; DPDP Compliance</h1>
          <a href="/" className="text-xs font-bold text-tangerine underline">
            Open App
          </a>
        </div>
        <div className="bg-white rounded-2xl p-4 border border-amber-900/10">
          {section === 'DELETE' ? (
            <div className="space-y-2 text-xs text-espresso/85">
              <p className="font-bold text-espresso">Help&amp;Serve Account &amp; Data Deletion</p>
              <p>
                Signed-in users can delete their account and erase personal records immediately under Account Settings inside the app, or email <code>support@helpandserve.in</code>.
              </p>
            </div>
          ) : (
            <LegalContent section={section} />
          )}
        </div>
      </div>
    );
  }

  if (bootstrapping) {
    return (
      <div className="min-h-screen bg-oat max-w-md mx-auto flex items-center justify-center text-xs font-bold text-espresso/60">
        Connecting securely to Help&amp;Serve...
      </div>
    );
  }

  if (!user && authModalOpen) {
    return (
      <SplashAuth
        authPrompt={authPrompt}
        initialRoleTab={authInitialTab}
        initialSubMode={authInitialSubMode}
        onBackToExplore={() => setAuthModalOpen(false)}
        onAuthenticated={({ user: u, activeRole, cognitoGroups: grps, notice }) => {
          setUser(u);
          setCognitoGroups(grps || []);
          setRole(activeRole === 'NGO' || activeRole === 'RUNNER' ? 'NGO_RUNNER' : activeRole || 'BUYER');
          setAuthModalOpen(false);
          setAuthPrompt('');
          if (notice) {
            setGlobalNotice(notice);
          }
          if (pendingOnboardTab) {
            setOnboardTab(pendingOnboardTab);
            setAccountOpen(true);
            setPendingOnboardTab(null);
          }
        }}
      />
    );
  }

  if (!user) {
    return (
      <div className="min-h-screen bg-oat flex flex-col max-w-md mx-auto shadow-xl border-x border-amber-900/10 relative">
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
              onClick={() => openAuthPrompt('Sign in with Mobile OTP to reserve boxes or register as a Partner Store / NGO.')}
              className="bg-tangerine hover:bg-orange-600 text-white text-xs font-bold px-3 py-1.5 rounded-xl flex items-center gap-1 shadow-sm"
            >
              <LogIn className="w-3.5 h-3.5" /> Sign In / Join
            </button>
          </div>

          <div className="mt-3 grid grid-cols-2 gap-1 bg-cream p-1 rounded-xl">
            <button
              onClick={() => setGuestTab('EXPLORE')}
              className={`text-xs font-bold py-1.5 rounded-lg transition ${
                guestTab === 'EXPLORE' ? 'bg-espresso text-white shadow-sm' : 'text-espresso/75'
              }`}
            >
              Explore Stores
            </button>
            <button
              onClick={() => setGuestTab('SHELTERS')}
              className={`text-xs font-bold py-1.5 rounded-lg transition ${
                guestTab === 'SHELTERS' ? 'bg-forest text-white shadow-sm' : 'text-espresso/75'
              }`}
            >
              Night Shelters
            </button>
          </div>
        </header>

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

        <main className="flex-1 p-4 pb-20">
          {guestTab === 'EXPLORE' ? (
            <BuyerWorkspace
              guestMode
              onRequireAuth={openAuthPrompt}
              onOpenPartnerModal={() =>
                openAuthPrompt(
                  'Register your Store Owner account with Mobile OTP & 14-digit FSSAI.',
                  null,
                  'PROVIDER',
                  'REGISTER'
                )
              }
            />
          ) : (
            <PublicSheltersView
              onRequireAuth={(msg) => openAuthPrompt(msg, null, 'NGO', 'REGISTER')}
            />
          )}
        </main>
        {floatingCareAiWidget}
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-oat flex flex-col max-w-md mx-auto shadow-xl border-x border-amber-900/10 relative">
      <header className="sticky top-0 z-20 bg-oat/95 backdrop-blur border-b border-amber-900/10 px-4 py-3">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <div className="w-8 h-8 rounded-xl bg-tangerine text-white flex items-center justify-center shadow-sm">
              <Utensils className="w-4 h-4" />
            </div>
            <div>
              <h1 className="font-extrabold text-base leading-none text-espresso">Help&amp;Serve</h1>
              <p className="text-[11px] text-amber-900/60">{user.area || 'India'} • Save Food, Feed India</p>
            </div>
          </div>

          <div className="flex items-center gap-1.5">
            <button
              onClick={() => {
                setOnboardTab('PROVIDER');
                setAccountOpen(true);
              }}
              className="bg-cream hover:bg-amber-100 text-espresso text-[11px] font-bold px-2.5 py-1.5 rounded-xl border border-amber-900/10"
              title="Partner Store FSSAI / NGO / Runner Registration"
            >
              Partner / NGO
            </button>
            <button
              onClick={() => {
                setOnboardTab('STATUS');
                setAccountOpen(true);
              }}
              className="p-2 rounded-lg text-espresso/70 hover:bg-cream"
              title="Account & Settings"
            >
              <UserCog className="w-4 h-4" />
            </button>
            <button
              onClick={() => {
                setAuthToken('');
                setUser(null);
                setCognitoGroups([]);
              }}
              className="p-2 rounded-lg text-amber-900/60 hover:bg-cream"
              title="Logout"
            >
              <LogOut className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Role Switcher — strictly scoped to roles verified on this account */}
        {visibleRoles.length > 1 && (
          <div className="mt-3 flex gap-1 bg-cream p-1 rounded-xl">
            {visibleRoles.map((r) => (
              <button
                key={r.id}
                onClick={() => handleRoleSwitch(r)}
                className={`flex-1 text-[11px] font-semibold py-1.5 rounded-lg transition ${
                  role === r.id ? 'bg-tangerine text-white shadow-sm' : 'text-espresso/70 hover:text-espresso'
                }`}
              >
                {r.label}
              </button>
            ))}
          </div>
        )}
      </header>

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

      <main className="flex-1 p-4 pb-20">
        {globalNotice && (
          <div className="mb-3 bg-emerald-50 border border-forest/20 text-forest text-xs font-semibold px-3 py-2.5 rounded-xl flex items-center justify-between gap-2">
            <span>{globalNotice}</span>
            <button onClick={() => setGlobalNotice('')} className="text-forest/60 hover:text-forest">
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        )}
        {role === 'BUYER' && <BuyerWorkspace onOpenPartnerModal={() => { setOnboardTab('PROVIDER'); setAccountOpen(true); }} />}
        {role === 'PROVIDER' && <ProviderWorkspace user={user} />}
        {role === 'NGO_RUNNER' && <NgoRunnerWorkspace user={user} />}
        {role === 'ADMIN' && isOwnerAdmin && <AdminReviewQueue />}
      </main>

      {/* Account, Partner Onboarding & DPDP Deletion Modal */}
      {accountOpen && (
        <div className="fixed inset-0 z-50 bg-black/60 flex items-end sm:items-center justify-center p-4">
          <div className="bg-white rounded-3xl w-full max-w-md p-5 space-y-4 max-h-[85vh] overflow-y-auto">
            <div className="flex items-center justify-between">
              <h3 className="font-extrabold text-sm text-espresso">Partner &amp; NGO Registration</h3>
              <button onClick={() => setAccountOpen(false)} className="p-1 text-espresso/50">
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="grid grid-cols-3 gap-1 bg-oat p-1 rounded-xl text-[11px] font-bold">
              <button
                type="button"
                onClick={() => setOnboardTab('STATUS')}
                className={`py-1.5 rounded-lg ${onboardTab === 'STATUS' ? 'bg-espresso text-white' : 'text-espresso/70'}`}
              >
                My Profile
              </button>
              <button
                type="button"
                onClick={() => setOnboardTab('PROVIDER')}
                className={`py-1.5 rounded-lg ${onboardTab === 'PROVIDER' ? 'bg-tangerine text-white' : 'text-espresso/70'}`}
              >
                Store FSSAI
              </button>
              <button
                type="button"
                onClick={() => setOnboardTab('NGO')}
                className={`py-1.5 rounded-lg ${onboardTab === 'NGO' ? 'bg-forest text-white' : 'text-espresso/70'}`}
              >
                NGO / Runner
              </button>
            </div>

            {onboardMsg && (
              <div className="text-xs bg-amber-50 border border-amber-200 text-amber-900 px-3 py-2 rounded-xl font-medium">
                {onboardMsg}
              </div>
            )}

            {onboardTab === 'STATUS' && (
              <div className="space-y-3 text-xs">
                <div className="bg-oat rounded-xl p-3 space-y-1">
                  <p className="font-bold text-espresso">{user.name || 'Help&Serve Member'}</p>
                  <p className="text-espresso/70">{user.phone || user.email} • {user.area}</p>
                  <p className="text-[11px] text-forest font-semibold">
                    Verified Roles: {(user.roles || ['BUYER']).join(', ')}
                  </p>
                  {user.status === 'PENDING_APPROVAL' && (
                    <p className="text-[11px] text-amber-700 font-semibold">Partner verification pending Admin review.</p>
                  )}
                </div>

                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={() => setLegalSection('PRIVACY')}
                    className="flex-1 bg-cream py-2 rounded-xl font-semibold text-espresso"
                  >
                    Privacy Policy
                  </button>
                  <button
                    type="button"
                    onClick={() => setLegalSection('TERMS')}
                    className="flex-1 bg-cream py-2 rounded-xl font-semibold text-espresso"
                  >
                    Terms
                  </button>
                </div>

                {!confirmDelete ? (
                  <button
                    type="button"
                    onClick={() => setConfirmDelete(true)}
                    className="w-full border border-red-200 text-red-700 font-bold py-2.5 rounded-xl flex items-center justify-center gap-1.5"
                  >
                    <Trash2 className="w-3.5 h-3.5" /> Delete My Account &amp; Personal Data
                  </button>
                ) : (
                  <div className="bg-red-50 border border-red-200 rounded-xl p-3 space-y-2">
                    <p className="text-[11px] font-bold text-red-900">
                      This permanently deletes your profile, phone/email identifiers, and Cognito login. Continue?
                    </p>
                    <div className="flex gap-2">
                      <button
                        type="button"
                        onClick={handleDeleteAccount}
                        className="flex-1 bg-red-600 text-white font-bold py-2 rounded-lg"
                      >
                        Confirm Delete
                      </button>
                      <button
                        type="button"
                        onClick={() => setConfirmDelete(false)}
                        className="flex-1 bg-white border border-red-200 text-espresso font-bold py-2 rounded-lg"
                      >
                        Cancel
                      </button>
                    </div>
                  </div>
                )}
              </div>
            )}

            {onboardTab === 'PROVIDER' && (
              <form onSubmit={handleApplyProvider} className="space-y-2.5 text-xs">
                <p className="text-[11px] text-espresso/70 flex items-center gap-1.5">
                  <Store className="w-3.5 h-3.5 text-tangerine" />
                  Apply to list surplus food boxes. Requires valid 14-digit FSSAI ID &amp; Owner Admin approval.
                </p>
                <input
                  required
                  value={provStoreName}
                  onChange={(e) => setProvStoreName(e.target.value)}
                  placeholder="Bakery / Restaurant Name"
                  className="w-full bg-oat border border-amber-900/15 rounded-xl px-3 py-2 outline-none"
                />
                <div className="grid grid-cols-2 gap-2">
                  <input
                    required
                    value={provCuisine}
                    onChange={(e) => setProvCuisine(e.target.value)}
                    placeholder="Cuisine (e.g. Bakery)"
                    className="bg-oat border border-amber-900/15 rounded-xl px-3 py-2 outline-none"
                  />
                  <input
                    required
                    value={provArea}
                    onChange={(e) => setProvArea(e.target.value)}
                    placeholder="Locality & City"
                    className="bg-oat border border-amber-900/15 rounded-xl px-3 py-2 outline-none"
                  />
                </div>
                <div className="flex gap-2">
                  <input
                    required
                    value={provAddress}
                    onChange={(e) => setProvAddress(e.target.value)}
                    placeholder="Full Street Address"
                    className="flex-1 bg-oat border border-amber-900/15 rounded-xl px-3 py-2 outline-none"
                  />
                  <button
                    type="button"
                    onClick={captureStoreGps}
                    className="bg-cream px-2.5 rounded-xl font-bold text-espresso flex items-center gap-1"
                  >
                    <MapPin className="w-3.5 h-3.5 text-tangerine" /> GPS
                  </button>
                </div>
                <input
                  required
                  pattern="\d{14}"
                  maxLength={14}
                  value={provFssai}
                  onChange={(e) => setProvFssai(e.target.value)}
                  placeholder="14-digit FSSAI License Number"
                  className="w-full bg-oat border border-amber-900/15 rounded-xl px-3 py-2 outline-none"
                />
                <div className="grid grid-cols-3 gap-2">
                  <input
                    required
                    value={provItemName}
                    onChange={(e) => setProvItemName(e.target.value)}
                    placeholder="First Menu Item"
                    className="col-span-2 bg-oat border border-amber-900/15 rounded-xl px-3 py-2 outline-none"
                  />
                  <input
                    required
                    type="number"
                    min={50}
                    value={provMrp}
                    onChange={(e) => setProvMrp(e.target.value)}
                    placeholder="MRP ₹"
                    className="bg-oat border border-amber-900/15 rounded-xl px-3 py-2 outline-none"
                  />
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <select
                    value={provCategory}
                    onChange={(e) => setProvCategory(e.target.value)}
                    className="bg-oat border border-amber-900/15 rounded-xl px-2.5 py-2 outline-none"
                  >
                    <option value="BAKERY">Bakery (12h safety)</option>
                    <option value="HOT_MEAL">Hot Meal (4h safety)</option>
                    <option value="PACKAGED">Packaged (12h safety)</option>
                  </select>
                  <select
                    value={provDietary}
                    onChange={(e) => setProvDietary(e.target.value)}
                    className="bg-oat border border-amber-900/15 rounded-xl px-2.5 py-2 outline-none"
                  >
                    <option value="Pure Veg">Pure Veg</option>
                    <option value="Eggless">Eggless</option>
                    <option value="Jain">Jain Option</option>
                    <option value="Non-Veg">Non-Veg</option>
                  </select>
                </div>
                <label className="flex items-center justify-center gap-2 border border-dashed border-amber-900/30 rounded-xl p-2.5 cursor-pointer bg-oat">
                  <Camera className="w-4 h-4 text-tangerine" />
                  <span>{provDocFile ? provDocFile.name : 'Upload FSSAI Certificate Photo'}</span>
                  <input
                    type="file"
                    accept="image/jpeg,image/png,image/webp"
                    onChange={(e) => setProvDocFile(e.target.files?.[0] || null)}
                    className="hidden"
                  />
                </label>
                <button type="submit" className="w-full bg-tangerine text-white font-bold py-2.5 rounded-xl">
                  Submit Store for Approval
                </button>
              </form>
            )}

            {onboardTab === 'NGO' && (
              <div className="space-y-4 text-xs">
                <form onSubmit={handleApplyNgo} className="space-y-2.5">
                  <p className="text-[11px] text-espresso/70 flex items-center gap-1.5">
                    <HeartHandshake className="w-3.5 h-3.5 text-forest" />
                    Register an NGO / Shelter for unlimited 9:30 PM Phase II free pickups.
                  </p>
                  <input
                    required
                    value={ngoOrgName}
                    onChange={(e) => setNgoOrgName(e.target.value)}
                    placeholder="NGO / Shelter Name"
                    className="w-full bg-oat border border-amber-900/15 rounded-xl px-3 py-2 outline-none"
                  />
                  <input
                    required
                    value={ngoArea}
                    onChange={(e) => setNgoArea(e.target.value)}
                    placeholder="Operating Locality & City"
                    className="w-full bg-oat border border-amber-900/15 rounded-xl px-3 py-2 outline-none"
                  />
                  <input
                    required
                    value={ngoLicense}
                    onChange={(e) => setNgoLicense(e.target.value)}
                    placeholder="Registration ID / NGO Darpan / 12A ID"
                    className="w-full bg-oat border border-amber-900/15 rounded-xl px-3 py-2 outline-none"
                  />
                  <label className="flex items-center justify-center gap-2 border border-dashed border-amber-900/30 rounded-xl p-2.5 cursor-pointer bg-oat">
                    <Camera className="w-4 h-4 text-forest" />
                    <span>{ngoDocFile ? ngoDocFile.name : 'Upload Registration / Darpan / 12A Proof'}</span>
                    <input
                      type="file"
                      accept="image/jpeg,image/png,image/webp"
                      onChange={(e) => setNgoDocFile(e.target.files?.[0] || null)}
                      className="hidden"
                    />
                  </label>
                  <button type="submit" className="w-full bg-forest text-white font-bold py-2.5 rounded-xl">
                    Apply as Verified NGO
                  </button>
                </form>

                <div className="border-t border-amber-900/10 pt-3 space-y-2">
                  <p className="font-bold text-espresso">Volunteer Runner (Instant Cedar Quota)</p>
                  <p className="text-[11px] text-espresso/70">
                    Help deliver Phase II surplus meals to hungry hotspots. Strictly governed by AWS Cedar (max 2 boxes/pickup, 4 runs/week).
                  </p>
                  <button
                    type="button"
                    onClick={handleRegisterRunner}
                    className="w-full bg-espresso text-amber-200 font-bold py-2.5 rounded-xl"
                  >
                    Enable Volunteer Runner Role
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      <LegalPrivacyModal
        open={Boolean(legalSection)}
        section={legalSection}
        onClose={() => setLegalSection(null)}
      />

      {/* Floating Help&Serve Care AI Assistant */}
      {floatingCareAiWidget}
    </div>
  );
}
