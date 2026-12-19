import React, { useState } from 'react';
import { Utensils, ArrowRight, ArrowLeft, Phone, Mail, ShieldCheck, User, MapPin } from 'lucide-react';
import { HelpServeAPI, setAuthToken } from '../api/client';
import LegalPrivacyModal from './LegalPrivacyModal';

export default function SplashAuth({ onAuthenticated, onBackToExplore = null, authPrompt = '' }) {
  const [channel, setChannel] = useState('PHONE'); // PHONE | EMAIL
  const [phone, setPhone] = useState('');
  const [email, setEmail] = useState('');
  const [name, setName] = useState('');
  const [area, setArea] = useState('Coimbatore');
  const [dpdpConsent, setDpdpConsent] = useState(false);
  const [otpSent, setOtpSent] = useState(false);
  const [otp, setOtp] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [legalSection, setLegalSection] = useState(null);

  async function handleRequestOtp(e) {
    e.preventDefault();
    setError('');
    if (!dpdpConsent) {
      setError('Please accept the Privacy Policy & Terms of Service to continue.');
      return;
    }
    setLoading(true);
    try {
      await HelpServeAPI.requestOtp({
        phone: channel === 'PHONE' ? phone : '',
        email: channel === 'EMAIL' ? email : '',
        name,
        area,
        accepted_dpdp_consent: dpdpConsent,
      });
      setOtpSent(true);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }

  async function handleVerifyOtp(e) {
    e.preventDefault();
    setError('');
    setLoading(true);
    try {
      const res = await HelpServeAPI.verifyOtp({
        phone: channel === 'PHONE' ? phone : '',
        email: channel === 'EMAIL' ? email : '',
        otp,
      });
      setAuthToken(res.token);
      onAuthenticated({
        user: res.user,
        activeRole: res.active_role || 'BUYER',
        cognitoGroups: res.cognito_groups || [],
      });
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="min-h-screen max-w-md mx-auto relative flex flex-col justify-end bg-espresso text-white overflow-hidden">
      <img
        src="https://images.unsplash.com/photo-1509440159596-0249088772ff?w=900&q=80"
        alt="Fresh bakery surplus"
        className="absolute inset-0 w-full h-full object-cover opacity-50"
      />
      <div className="absolute inset-0 bg-gradient-to-t from-espresso via-espresso/85 to-transparent" />

      <div className="relative z-10 p-6 space-y-4">
        {onBackToExplore && (
          <button
            type="button"
            onClick={onBackToExplore}
            className="inline-flex items-center gap-1.5 bg-white/15 hover:bg-white/25 backdrop-blur px-3 py-1.5 rounded-full text-xs font-bold text-amber-200 transition"
          >
            <ArrowLeft className="w-3.5 h-3.5" /> Back to Store Directory
          </button>
        )}

        <div className="inline-flex items-center gap-2 bg-white/15 backdrop-blur px-3 py-1.5 rounded-full text-xs font-semibold">
          <Utensils className="w-3.5 h-3.5 text-amber-300" />
          <span>Help&amp;Serve • Save Food, Feed India</span>
        </div>

        {authPrompt && (
          <div className="bg-amber-400/20 border border-amber-300/40 text-amber-100 rounded-xl px-3 py-2 text-xs font-semibold">
            {authPrompt}
          </div>
        )}

        <div>
          <h1 className="text-4xl font-extrabold leading-tight tracking-tight">
            Fresh Food.<br />60–80% Off.<br />Zero Waste.
          </h1>
          <p className="mt-2 text-sm text-amber-100/80">
            Reserve closing-hour surplus drops from verified local bakeries &amp; kitchens. Pay directly at the counter after inspecting.
          </p>
        </div>

        {/* Auth Channel Toggle (Phone SMS OTP or Email OTP for zero-cost launch) */}
        <div className="grid grid-cols-2 gap-1.5 bg-white/10 backdrop-blur p-1 rounded-xl">
          <button
            type="button"
            onClick={() => {
              setChannel('PHONE');
              setOtpSent(false);
              setError('');
            }}
            className={`py-1.5 rounded-lg text-xs font-semibold transition ${
              channel === 'PHONE' ? 'bg-tangerine text-white' : 'text-amber-100/80 hover:bg-white/10'
            }`}
          >
            Mobile OTP
          </button>
          <button
            type="button"
            onClick={() => {
              setChannel('EMAIL');
              setOtpSent(false);
              setError('');
            }}
            className={`py-1.5 rounded-lg text-xs font-semibold transition ${
              channel === 'EMAIL' ? 'bg-tangerine text-white' : 'text-amber-100/80 hover:bg-white/10'
            }`}
          >
            Email OTP
          </button>
        </div>

        {!otpSent ? (
          <form onSubmit={handleRequestOtp} className="space-y-2.5">
            {channel === 'PHONE' ? (
              <div className="flex items-center gap-2 bg-white/10 border border-white/20 rounded-xl px-3 py-2.5">
                <Phone className="w-4 h-4 text-amber-300" />
                <input
                  type="tel"
                  required
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  placeholder="+91 98765 43210"
                  className="bg-transparent w-full text-sm text-white placeholder-white/50 outline-none"
                />
              </div>
            ) : (
              <div className="flex items-center gap-2 bg-white/10 border border-white/20 rounded-xl px-3 py-2.5">
                <Mail className="w-4 h-4 text-amber-300" />
                <input
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="you@example.com"
                  className="bg-transparent w-full text-sm text-white placeholder-white/50 outline-none"
                />
              </div>
            )}

            <div className="grid grid-cols-2 gap-2">
              <div className="flex items-center gap-2 bg-white/10 border border-white/20 rounded-xl px-3 py-2">
                <User className="w-3.5 h-3.5 text-amber-300" />
                <input
                  type="text"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="Your Name"
                  className="bg-transparent w-full text-xs text-white placeholder-white/50 outline-none"
                />
              </div>
              <div className="flex items-center gap-2 bg-white/10 border border-white/20 rounded-xl px-3 py-2">
                <MapPin className="w-3.5 h-3.5 text-amber-300" />
                <input
                  type="text"
                  value={area}
                  onChange={(e) => setArea(e.target.value)}
                  placeholder="City / Area"
                  className="bg-transparent w-full text-xs text-white placeholder-white/50 outline-none"
                />
              </div>
            </div>

            <label className="flex items-start gap-2 text-[11px] text-amber-100/85 cursor-pointer pt-1">
              <input
                type="checkbox"
                checked={dpdpConsent}
                onChange={(e) => setDpdpConsent(e.target.checked)}
                className="mt-0.5 rounded accent-tangerine"
              />
              <span>
                I agree to the{' '}
                <button
                  type="button"
                  onClick={() => setLegalSection('PRIVACY')}
                  className="underline text-amber-300 font-semibold"
                >
                  Privacy Policy
                </button>{' '}
                and{' '}
                <button
                  type="button"
                  onClick={() => setLegalSection('TERMS')}
                  className="underline text-amber-300 font-semibold"
                >
                  Terms of Service
                </button>{' '}
                (DPDP Act consent).
              </span>
            </label>

            <button
              type="submit"
              disabled={loading}
              className="w-full bg-tangerine hover:bg-orange-600 text-white font-bold py-3 rounded-xl flex items-center justify-center gap-2 transition"
            >
              {loading ? 'Sending OTP...' : 'Continue with OTP'}
              <ArrowRight className="w-4 h-4" />
            </button>
          </form>
        ) : (
          <form onSubmit={handleVerifyOtp} className="space-y-3">
            <p className="text-xs text-amber-200 flex items-center gap-1.5">
              <ShieldCheck className="w-3.5 h-3.5" />
              Enter the 6-digit verification code sent to {channel === 'PHONE' ? phone : email}
            </p>
            <input
              type="text"
              required
              maxLength={6}
              value={otp}
              onChange={(e) => setOtp(e.target.value)}
              placeholder="6-digit OTP"
              className="w-full text-center tracking-[0.4em] text-lg font-bold bg-white/10 border border-white/20 rounded-xl px-4 py-2.5 text-white outline-none"
            />
            <button
              type="submit"
              disabled={loading}
              className="w-full bg-forest hover:bg-emerald-900 text-white font-bold py-3 rounded-xl transition"
            >
              {loading ? 'Verifying...' : 'Verify & Enter App'}
            </button>
            <button
              type="button"
              onClick={() => {
                setOtpSent(false);
                setOtp('');
              }}
              className="w-full text-xs text-amber-200/80 underline"
            >
              Change {channel === 'PHONE' ? 'mobile number' : 'email'}
            </button>
          </form>
        )}

        {error && <p className="text-xs text-red-300 font-medium">{error}</p>}
        <p className="text-[11px] text-center text-white/60">
          Zero in-app payments • Verified FSSAI &amp; NGO ecosystem
        </p>
      </div>

      <LegalPrivacyModal
        open={Boolean(legalSection)}
        section={legalSection}
        onClose={() => setLegalSection(null)}
      />
    </div>
  );
}
