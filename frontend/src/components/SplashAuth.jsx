import React, { useState, useEffect } from 'react';
import {
  Utensils,
  ArrowRight,
  ArrowLeft,
  Phone,
  ShieldCheck,
  User,
  MapPin,
  Store,
  HeartHandshake,
  Upload,
  Camera,
  FileText,
} from 'lucide-react';
import { HelpServeAPI, setAuthToken } from '../api/client';
import LegalPrivacyModal from './LegalPrivacyModal';

const TABS = [
  { id: 'USER', label: 'User', Icon: User },
  { id: 'PROVIDER', label: 'Store Owner', Icon: Store },
  { id: 'NGO', label: 'NGO', Icon: HeartHandshake },
];

function normalizeIndianPhone(raw) {
  const cleaned = String(raw || '').replace(/[\s\-()]/g, '').trim();
  if (/^0\d{10}$/.test(cleaned)) return `+91${cleaned.slice(1)}`;
  if (/^91\d{10}$/.test(cleaned)) return `+${cleaned}`;
  if (/^\d{10}$/.test(cleaned)) return `+91${cleaned}`;
  return cleaned;
}

export default function SplashAuth({
  onAuthenticated,
  onBackToExplore = null,
  authPrompt = '',
  initialRoleTab = 'USER',
  initialSubMode = 'REGISTER',
}) {
  const [roleTab, setRoleTab] = useState(initialRoleTab); // USER | PROVIDER | NGO
  const [subMode, setSubMode] = useState(initialSubMode); // REGISTER | LOGIN

  // Shared OTP fields (Mobile OTP only)
  const [phone, setPhone] = useState('');
  const [name, setName] = useState('');
  const [area, setArea] = useState('Coimbatore');
  const [dpdpConsent, setDpdpConsent] = useState(false);

  // Store Owner (Register New Store) fields
  const [storeName, setStoreName] = useState('');
  const [storeArea, setStoreArea] = useState('');
  const [fssaiNumber, setFssaiNumber] = useState('');
  const [fssaiCertFile, setFssaiCertFile] = useState(null);
  const [storePhotoFile, setStorePhotoFile] = useState(null);

  // NGO (Register New NGO) fields
  const [ngoOrgName, setNgoOrgName] = useState('');
  const [ngoArea, setNgoArea] = useState('');
  const [ngoRegId, setNgoRegId] = useState('');
  const [ngoDocFile, setNgoDocFile] = useState(null);

  const [otpSent, setOtpSent] = useState(false);
  const [otp, setOtp] = useState('');
  const [sandboxOtpBanner, setSandboxOtpBanner] = useState('');
  const [loading, setLoading] = useState(false);
  const [stepMsg, setStepMsg] = useState('');
  const [error, setError] = useState('');
  const [legalSection, setLegalSection] = useState(null);

  useEffect(() => {
    setRoleTab(initialRoleTab || 'USER');
    setSubMode(initialSubMode || 'REGISTER');
    setOtpSent(false);
    setOtp('');
    setSandboxOtpBanner('');
    setError('');
  }, [initialRoleTab, initialSubMode]);

  function handleSelectTab(nextTab) {
    setRoleTab(nextTab);
    setSubMode(nextTab === 'USER' ? 'LOGIN' : initialSubMode || 'REGISTER');
    setOtpSent(false);
    setOtp('');
    setSandboxOtpBanner('');
    setError('');
  }

  function validateRegistrationBeforeOtp() {
    if (roleTab === 'PROVIDER' && subMode === 'REGISTER') {
      const fssaiClean = fssaiNumber.replace(/\s+/g, '');
      if (!storeName.trim() || !storeArea.trim()) {
        return 'Enter your Store / Bakery Name and Area / Address.';
      }
      if (!/^\d{14}$/.test(fssaiClean)) {
        return 'FSSAI License Number must be exactly 14 digits.';
      }
      if (!fssaiCertFile) {
        return 'Please upload your FSSAI Certificate (image or PDF).';
      }
      if (!storePhotoFile) {
        return 'Please upload a Storefront / Kitchen photo.';
      }
    }
    if (roleTab === 'NGO' && subMode === 'REGISTER') {
      if (!ngoOrgName.trim() || !ngoArea.trim()) {
        return 'Enter your NGO / Organization Name and Operating Area.';
      }
      if (ngoRegId.trim().length < 5) {
        return 'Enter a valid Official NGO Registration ID (Darpan / 12A / 80G / Society Reg No.).';
      }
      if (!ngoDocFile) {
        return 'Please upload your Official NGO Registration Certificate / Proof (image or PDF).';
      }
    }
    return null;
  }

  async function handleRequestOtp(e) {
    e.preventDefault();
    setError('');

    const isLoginOnly = roleTab !== 'USER' && subMode === 'LOGIN';
    if (!isLoginOnly && !dpdpConsent) {
      setError('Please accept the Privacy Policy & Terms of Service to continue.');
      return;
    }
    const validationErr = validateRegistrationBeforeOtp();
    if (validationErr) {
      setError(validationErr);
      return;
    }

    setLoading(true);
    setSandboxOtpBanner('');
    try {
      const normalizedPhone = normalizeIndianPhone(phone);
      if (!/^\+91\d{10}$/.test(normalizedPhone) && !/^\+\d{10,15}$/.test(normalizedPhone)) {
        throw new Error('Enter a valid 10-digit mobile number.');
      }
      const applicantName =
        roleTab === 'PROVIDER' && subMode === 'REGISTER'
          ? storeName
          : roleTab === 'NGO' && subMode === 'REGISTER'
          ? ngoOrgName
          : name;
      const applicantArea =
        roleTab === 'PROVIDER' && subMode === 'REGISTER'
          ? storeArea
          : roleTab === 'NGO' && subMode === 'REGISTER'
          ? ngoArea
          : area;

      const otpRes = await HelpServeAPI.requestOtp({
        phone: normalizedPhone,
        email: '',
        name: applicantName,
        area: applicantArea || 'Coimbatore',
        accepted_dpdp_consent: isLoginOnly ? true : dpdpConsent,
      });
      if (otpRes?.sandbox_otp) {
        setSandboxOtpBanner(String(otpRes.sandbox_otp));
      }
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
    setStepMsg('');
    setLoading(true);
    try {
      const normalizedPhone = normalizeIndianPhone(phone);
      const res = await HelpServeAPI.verifyOtp({
        phone: normalizedPhone,
        email: '',
        otp,
      });
      setAuthToken(res.token);
      let finalUser = res.user;
      let finalRole = res.active_role || 'BUYER';
      let finalGroups = res.cognito_groups || [];
      let notice = '';

      if (roleTab === 'PROVIDER' && subMode === 'REGISTER') {
        setStepMsg('Uploading FSSAI Certificate & Storefront photo securely...');
        const [fssaiUp, storeUp] = await Promise.all([
          HelpServeAPI.uploadToS3(fssaiCertFile, 'fssai_doc'),
          HelpServeAPI.uploadToS3(storePhotoFile, 'store_photo'),
        ]);
        setStepMsg('Submitting Store application for Owner Admin verification...');
        await HelpServeAPI.applyProvider({
          store_name: storeName.trim(),
          cuisine: 'Bakery & Cafe',
          address: storeArea.trim(),
          area: storeArea.trim(),
          fssai_number: fssaiNumber.replace(/\s+/g, ''),
          fssai_doc_s3_key: fssaiUp.s3_key,
          store_photo_s3_key: storeUp.s3_key,
          store_photo_url: storeUp.s3_key,
        });
        const me = await HelpServeAPI.getMe();
        finalUser = me.user;
        finalRole = me.active_role || 'BUYER';
        notice = 'Store submitted! Your 14-digit FSSAI application is Pending Owner Admin approval.';
      } else if (roleTab === 'NGO' && subMode === 'REGISTER') {
        setStepMsg('Uploading Official NGO Proof securely...');
        const ngoUp = await HelpServeAPI.uploadToS3(ngoDocFile, 'ngo_doc');
        setStepMsg('Submitting NGO application for Owner Admin verification...');
        await HelpServeAPI.applyNgo({
          org_name: ngoOrgName.trim(),
          area: ngoArea.trim(),
          ngo_license_id: ngoRegId.trim(),
          ngo_doc_s3_key: ngoUp.s3_key,
        });
        const me = await HelpServeAPI.getMe();
        finalUser = me.user;
        finalRole = me.active_role || 'BUYER';
        notice = 'NGO submitted! Your registration proof is Pending Owner Admin approval.';
      } else if (roleTab === 'PROVIDER' && subMode === 'LOGIN') {
        if (finalUser.roles?.includes('PROVIDER')) {
          const sw = await HelpServeAPI.switchRole('PROVIDER');
          finalUser = sw.user;
          finalRole = sw.active_role || 'PROVIDER';
          finalGroups = sw.cognito_groups || finalGroups;
        } else {
          notice =
            finalUser.status === 'PENDING_APPROVAL'
              ? 'Your Store application is still Pending Owner Admin approval.'
              : 'This number does not have an approved Store role yet. Apply via Register New Store.';
        }
      } else if (roleTab === 'NGO' && subMode === 'LOGIN') {
        if (finalUser.roles?.includes('NGO')) {
          const sw = await HelpServeAPI.switchRole('NGO');
          finalUser = sw.user;
          finalRole = sw.active_role || 'NGO';
          finalGroups = sw.cognito_groups || finalGroups;
        } else if (finalUser.roles?.includes('RUNNER')) {
          const sw = await HelpServeAPI.switchRole('RUNNER');
          finalUser = sw.user;
          finalRole = sw.active_role || 'RUNNER';
          finalGroups = sw.cognito_groups || finalGroups;
        } else {
          notice =
            finalUser.status === 'PENDING_APPROVAL'
              ? 'Your NGO application is still Pending Owner Admin approval.'
              : 'This number is not yet an approved NGO. Apply via Register New NGO.';
        }
      }

      onAuthenticated({
        user: finalUser,
        activeRole: finalRole,
        cognitoGroups: finalGroups,
        notice,
      });
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
      setStepMsg('');
    }
  }

  const submitLabel =
    roleTab === 'PROVIDER' && subMode === 'REGISTER'
      ? 'Verify OTP & Submit Store'
      : roleTab === 'NGO' && subMode === 'REGISTER'
      ? 'Verify OTP & Submit NGO'
      : 'Verify & Enter App';

  return (
    <div className="min-h-screen max-w-md mx-auto relative flex flex-col justify-end bg-espresso text-white overflow-y-auto">
      <img
        src="https://images.unsplash.com/photo-1509440159596-0249088772ff?w=900&q=80"
        alt="Fresh bakery surplus"
        className="absolute inset-0 w-full h-full object-cover opacity-45"
      />
      <div className="absolute inset-0 bg-gradient-to-t from-espresso via-espresso/90 to-espresso/40" />

      <div className="relative z-10 p-5 space-y-3.5">
        {onBackToExplore && (
          <button
            type="button"
            onClick={onBackToExplore}
            className="inline-flex items-center gap-1.5 bg-white/15 hover:bg-white/25 backdrop-blur px-3 py-1.5 rounded-full text-xs font-bold text-amber-200 transition"
          >
            <ArrowLeft className="w-3.5 h-3.5" /> Back to Store Directory
          </button>
        )}

        <div className="inline-flex items-center gap-2 bg-white/15 backdrop-blur px-3 py-1 rounded-full text-[11px] font-semibold">
          <Utensils className="w-3.5 h-3.5 text-amber-300" />
          <span>Help&amp;Serve • Save Food, Feed India</span>
        </div>

        {authPrompt && (
          <div className="bg-amber-400/20 border border-amber-300/40 text-amber-100 rounded-xl px-3 py-2 text-xs font-semibold">
            {authPrompt}
          </div>
        )}

        <div>
          <h1 className="text-3xl font-extrabold leading-tight tracking-tight">
            Fresh Food. 60–80% Off.<br />Zero Waste.
          </h1>
          <p className="mt-1 text-xs text-amber-100/80">
            Mobile OTP authentication • Zero in-app payments • Owner-Admin verified partners.
          </p>
        </div>

        {/* 3 Role Tabs (Admin intentionally hidden; elevated strictly via backend SSM) */}
        <div className="grid grid-cols-3 gap-1 bg-white/10 backdrop-blur p-1 rounded-xl">
          {TABS.map(({ id, label, Icon }) => (
            <button
              key={id}
              type="button"
              onClick={() => handleSelectTab(id)}
              className={`py-2 px-1 rounded-lg text-[11px] font-bold flex items-center justify-center gap-1 transition ${
                roleTab === id ? 'bg-tangerine text-white shadow-sm' : 'text-amber-100/80 hover:bg-white/10'
              }`}
            >
              <Icon className="w-3.5 h-3.5" /> {label}
            </button>
          ))}
        </div>

        {/* Sub-toggle for Store Owner & NGO */}
        {roleTab !== 'USER' && !otpSent && (
          <div className="grid grid-cols-2 gap-1 bg-white/10 p-1 rounded-xl text-[11px] font-bold">
            <button
              type="button"
              onClick={() => {
                setSubMode('REGISTER');
                setError('');
              }}
              className={`py-1.5 rounded-lg transition ${
                subMode === 'REGISTER' ? 'bg-white text-espresso' : 'text-amber-100/80'
              }`}
            >
              {roleTab === 'PROVIDER' ? 'Register New Store' : 'Register New NGO'}
            </button>
            <button
              type="button"
              onClick={() => {
                setSubMode('LOGIN');
                setError('');
              }}
              className={`py-1.5 rounded-lg transition ${
                subMode === 'LOGIN' ? 'bg-white text-espresso' : 'text-amber-100/80'
              }`}
            >
              {roleTab === 'PROVIDER' ? 'Existing Store Login' : 'Existing NGO Login'}
            </button>
          </div>
        )}

        {!otpSent ? (
          <form onSubmit={handleRequestOtp} className="space-y-2.5">
            {/* Mobile Number with fixed non-editable +91 pill (all tabs) */}
            <div className="flex items-center gap-2 bg-white/10 border border-white/20 rounded-xl px-3 py-2">
              <Phone className="w-4 h-4 text-amber-300 shrink-0" />
              <span className="bg-white/15 border border-white/20 text-amber-200 font-bold text-xs px-2 py-1 rounded-lg select-none shrink-0">
                +91
              </span>
              <input
                type="tel"
                inputMode="numeric"
                pattern="[0-9]{10}"
                maxLength={10}
                required
                value={phone}
                onChange={(e) => setPhone(e.target.value.replace(/\D/g, '').slice(0, 10))}
                placeholder="Enter 10-digit mobile number"
                className="bg-transparent w-full text-sm text-white placeholder-white/50 outline-none tracking-wider"
              />
            </div>

            {/* Tab 1 — User (Buyer) Fields */}
            {roleTab === 'USER' && (
              <div className="grid grid-cols-2 gap-2">
                <div className="flex items-center gap-2 bg-white/10 border border-white/20 rounded-xl px-3 py-2">
                  <User className="w-3.5 h-3.5 text-amber-300 shrink-0" />
                  <input
                    type="text"
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder="Your Name"
                    className="bg-transparent w-full text-xs text-white placeholder-white/50 outline-none"
                  />
                </div>
                <div className="flex items-center gap-2 bg-white/10 border border-white/20 rounded-xl px-3 py-2">
                  <MapPin className="w-3.5 h-3.5 text-amber-300 shrink-0" />
                  <input
                    type="text"
                    value={area}
                    onChange={(e) => setArea(e.target.value)}
                    placeholder="City (Coimbatore)"
                    className="bg-transparent w-full text-xs text-white placeholder-white/50 outline-none"
                  />
                </div>
              </div>
            )}

            {/* Tab 2 — Store Owner Register New Store Fields */}
            {roleTab === 'PROVIDER' && subMode === 'REGISTER' && (
              <div className="space-y-2">
                <input
                  required
                  value={storeName}
                  onChange={(e) => setStoreName(e.target.value)}
                  placeholder="Store / Bakery Name"
                  className="w-full bg-white/10 border border-white/20 rounded-xl px-3 py-2 text-xs text-white placeholder-white/50 outline-none"
                />
                <input
                  required
                  value={storeArea}
                  onChange={(e) => setStoreArea(e.target.value)}
                  placeholder="Area & Address (e.g., RS Puram, Coimbatore)"
                  className="w-full bg-white/10 border border-white/20 rounded-xl px-3 py-2 text-xs text-white placeholder-white/50 outline-none"
                />
                <input
                  required
                  maxLength={14}
                  value={fssaiNumber}
                  onChange={(e) => setFssaiNumber(e.target.value)}
                  placeholder="14-Digit FSSAI License Number"
                  className="w-full bg-white/10 border border-white/20 rounded-xl px-3 py-2 text-xs text-white placeholder-white/50 font-mono outline-none"
                />
                <div className="grid grid-cols-2 gap-2">
                  <label className="flex items-center gap-1.5 bg-white/10 border border-dashed border-white/30 rounded-xl px-2.5 py-2 text-[11px] cursor-pointer">
                    <FileText className="w-3.5 h-3.5 text-amber-300 shrink-0" />
                    <span className="truncate">
                      {fssaiCertFile ? fssaiCertFile.name : 'FSSAI Certificate (Img/PDF)'}
                    </span>
                    <input
                      type="file"
                      accept="image/jpeg,image/png,image/webp,application/pdf"
                      onChange={(e) => setFssaiCertFile(e.target.files?.[0] || null)}
                      className="hidden"
                    />
                  </label>
                  <label className="flex items-center gap-1.5 bg-white/10 border border-dashed border-white/30 rounded-xl px-2.5 py-2 text-[11px] cursor-pointer">
                    <Camera className="w-3.5 h-3.5 text-amber-300 shrink-0" />
                    <span className="truncate">
                      {storePhotoFile ? storePhotoFile.name : 'Storefront / Kitchen Photo'}
                    </span>
                    <input
                      type="file"
                      accept="image/jpeg,image/png,image/webp"
                      onChange={(e) => setStorePhotoFile(e.target.files?.[0] || null)}
                      className="hidden"
                    />
                  </label>
                </div>
              </div>
            )}

            {/* Tab 3 — NGO Register New NGO Fields */}
            {roleTab === 'NGO' && subMode === 'REGISTER' && (
              <div className="space-y-2">
                <input
                  required
                  value={ngoOrgName}
                  onChange={(e) => setNgoOrgName(e.target.value)}
                  placeholder="NGO / Organization Name"
                  className="w-full bg-white/10 border border-white/20 rounded-xl px-3 py-2 text-xs text-white placeholder-white/50 outline-none"
                />
                <input
                  required
                  value={ngoArea}
                  onChange={(e) => setNgoArea(e.target.value)}
                  placeholder="Operating Area (e.g., Peelamedu, Coimbatore)"
                  className="w-full bg-white/10 border border-white/20 rounded-xl px-3 py-2 text-xs text-white placeholder-white/50 outline-none"
                />
                <input
                  required
                  value={ngoRegId}
                  onChange={(e) => setNgoRegId(e.target.value)}
                  placeholder="NGO Registration ID (Darpan / 12A / 80G / Society Reg No.)"
                  className="w-full bg-white/10 border border-white/20 rounded-xl px-3 py-2 text-xs text-white placeholder-white/50 outline-none"
                />
                <label className="flex items-center justify-center gap-2 bg-white/10 border border-dashed border-white/30 rounded-xl px-3 py-2 text-[11px] cursor-pointer">
                  <Upload className="w-3.5 h-3.5 text-emerald-300 shrink-0" />
                  <span className="truncate">
                    {ngoDocFile ? ngoDocFile.name : 'Upload Official Registration Proof (Img/PDF)'}
                  </span>
                  <input
                    type="file"
                    accept="image/jpeg,image/png,image/webp,application/pdf"
                    onChange={(e) => setNgoDocFile(e.target.files?.[0] || null)}
                    className="hidden"
                  />
                </label>
              </div>
            )}

            {(roleTab === 'USER' || subMode === 'REGISTER') && (
              <label className="flex items-start gap-2 text-[11px] text-amber-100/85 cursor-pointer pt-0.5">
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
            )}

            <button
              type="submit"
              disabled={loading}
              className="w-full bg-tangerine hover:bg-orange-600 text-white font-bold py-3 rounded-xl flex items-center justify-center gap-2 text-sm transition"
            >
              {loading
                ? 'Sending OTP...'
                : roleTab === 'USER'
                ? 'Continue with OTP'
                : subMode === 'REGISTER'
                ? roleTab === 'PROVIDER'
                  ? 'Continue to Verify & Submit Store'
                  : 'Continue to Verify & Submit NGO'
                : 'Send Login OTP'}
              <ArrowRight className="w-4 h-4" />
            </button>
          </form>
        ) : (
          <form onSubmit={handleVerifyOtp} className="space-y-3">
            <p className="text-xs text-amber-200 flex items-center gap-1.5">
              <ShieldCheck className="w-3.5 h-3.5" />
              Enter the 6-digit verification code sent to {normalizeIndianPhone(phone)}
            </p>
            {sandboxOtpBanner && (
              <div className="bg-amber-400/20 border border-amber-300/50 rounded-xl px-3 py-2 text-xs text-amber-100">
                <span className="font-bold text-amber-300 block">
                  Sandbox Verification Code: <span className="tracking-widest text-sm">{sandboxOtpBanner}</span>
                </span>
                <span className="text-[10px] text-amber-100/80">
                  AWS SNS SMS Sandbox / DLT pending — enter this 6-digit code below to continue.
                </span>
              </div>
            )}
            <input
              type="text"
              required
              maxLength={6}
              value={otp}
              onChange={(e) => setOtp(e.target.value)}
              placeholder="6-digit OTP"
              className="w-full text-center tracking-[0.4em] text-lg font-bold bg-white/10 border border-white/20 rounded-xl px-4 py-2.5 text-white outline-none"
            />
            {stepMsg && <p className="text-xs text-emerald-300 font-semibold">{stepMsg}</p>}
            <button
              type="submit"
              disabled={loading}
              className="w-full bg-forest hover:bg-emerald-900 text-white font-bold py-3 rounded-xl text-sm transition"
            >
              {loading ? stepMsg || 'Verifying...' : submitLabel}
            </button>
            <button
              type="button"
              onClick={() => {
                setOtpSent(false);
                setOtp('');
              }}
              className="w-full text-xs text-amber-200/80 underline"
            >
              Change mobile number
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
