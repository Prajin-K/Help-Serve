import React, { useState } from 'react';
import { Utensils, ArrowRight, Phone, Shield } from 'lucide-react';
import { HelpServeAPI, setAuthToken } from '../api/client';

const ROLE_OPTIONS = [
  { id: 'BUYER', label: 'Buyer', defaultPhone: '+919000000002' },
  { id: 'PROVIDER', label: 'Provider', defaultPhone: '+919000000001' },
  { id: 'NGO_RUNNER', label: 'NGO / Runner', defaultPhone: '+919000000003' },
  { id: 'ADMIN', label: 'Admin', defaultPhone: '+919000000005' },
];

export default function SplashAuth({ onAuthenticated }) {
  const [role, setRole] = useState('BUYER');
  const [phone, setPhone] = useState('+919000000002');
  const [otpSent, setOtpSent] = useState(false);
  const [otp, setOtp] = useState('');
  const [demoHint, setDemoHint] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  function handleSelectRole(r) {
    setRole(r.id);
    setPhone(r.defaultPhone);
    setOtpSent(false);
    setError('');
  }

  async function handleRequestOtp(e) {
    e.preventDefault();
    setError('');
    setLoading(true);
    try {
      const res = await HelpServeAPI.requestOtp(phone, role);
      setOtpSent(true);
      if (res.demo_otp) setDemoHint(`Test number detected - Demo OTP: ${res.demo_otp}`);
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
      const res = await HelpServeAPI.verifyOtp(phone, otp, role);
      setAuthToken(res.token);
      onAuthenticated(res.user || { phone, role });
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
        className="absolute inset-0 w-full h-full object-cover opacity-55"
      />
      <div className="absolute inset-0 bg-gradient-to-t from-espresso via-espresso/80 to-transparent" />

      <div className="relative z-10 p-6 space-y-5">
        <div className="inline-flex items-center gap-2 bg-white/15 backdrop-blur px-3 py-1.5 rounded-full text-xs font-semibold">
          <Utensils className="w-3.5 h-3.5 text-amber-300" />
          <span>Help&amp;Serve • Save Food, Feed India</span>
        </div>

        <div>
          <h1 className="text-4xl font-extrabold leading-tight tracking-tight">
            Fresh Food.<br />60–80% Off.<br />Zero Waste.
          </h1>
          <p className="mt-2 text-sm text-amber-100/80">
            Reserve closing-hour drops from local bakeries &amp; cafes. Pay directly at the counter after inspecting.
          </p>
        </div>

        {/* Role Selector */}
        <div className="grid grid-cols-4 gap-1.5 bg-white/10 backdrop-blur p-1.5 rounded-xl">
          {ROLE_OPTIONS.map((r) => (
            <button
              key={r.id}
              type="button"
              onClick={() => handleSelectRole(r)}
              className={`py-1.5 rounded-lg text-[11px] font-semibold transition ${
                role === r.id ? 'bg-tangerine text-white' : 'text-amber-100/80 hover:bg-white/10'
              }`}
            >
              {r.label}
            </button>
          ))}
        </div>

        {!otpSent ? (
          <form onSubmit={handleRequestOtp} className="space-y-3">
            <div className="flex items-center gap-2 bg-white/10 border border-white/20 rounded-xl px-3 py-2.5">
              <Phone className="w-4 h-4 text-amber-300" />
              <input
                type="tel"
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                placeholder="+919876543210"
                className="bg-transparent w-full text-sm outline-none placeholder:text-amber-100/50"
                required
              />
            </div>
            <button
              disabled={loading}
              className="w-full bg-tangerine hover:bg-orange-600 text-white font-bold py-3 rounded-xl flex items-center justify-center gap-2 shadow-lg transition"
            >
              {loading ? 'Sending OTP...' : 'Login with Phone OTP'}
              <ArrowRight className="w-4 h-4" />
            </button>
          </form>
        ) : (
          <form onSubmit={handleVerifyOtp} className="space-y-3">
            {demoHint && (
              <div className="text-xs bg-amber-500/20 border border-amber-400/40 text-amber-200 px-3 py-2 rounded-lg">
                {demoHint}
              </div>
            )}
            <input
              type="text"
              maxLength={6}
              value={otp}
              onChange={(e) => setOtp(e.target.value)}
              placeholder="Enter 6-digit OTP"
              className="w-full bg-white/10 border border-white/20 rounded-xl px-4 py-2.5 text-center tracking-[0.4em] font-bold text-lg outline-none"
              required
            />
            <button
              disabled={loading}
              className="w-full bg-tangerine hover:bg-orange-600 text-white font-bold py-3 rounded-xl shadow-lg"
            >
              {loading ? 'Verifying...' : 'Verify & Continue'}
            </button>
          </form>
        )}

        {error && <p className="text-xs text-red-300 text-center">{error}</p>}
        <p className="text-[11px] text-amber-100/60 flex items-center justify-center gap-1">
          <Shield className="w-3 h-3" /> Cognito Phone Auth • Zero in-app payments
        </p>
      </div>
    </div>
  );
}
