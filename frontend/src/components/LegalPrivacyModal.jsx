import React from 'react';
import { ShieldCheck, FileText, Trash2, X } from 'lucide-react';

export function LegalContent({ section = 'PRIVACY' }) {
  if (section === 'TERMS') {
    return (
      <div className="space-y-3 text-xs text-espresso/85 leading-relaxed">
        <p className="font-bold text-espresso">Help&amp;Serve Terms of Service (Mediator Platform)</p>
        <p>
          1. <strong>Mediator-Only Marketplace:</strong> Help&amp;Serve connects food businesses with buyers and verified shelters/volunteers. We never process payments, hold escrow, or handle cash/UPI transfers. Buyers inspect open boxes at the counter and pay stores directly.
        </p>
        <p>
          2. <strong>Vendor-Declared Food Safety:</strong> All dietary tags (Pure Veg, Jain Option, Eggless, Non-Veg), allergen chips, and cooked-at timestamps are vendor-declared. Buyers must visually inspect boxes at the counter before confirming pickup.
        </p>
        <p>
          3. <strong>Partner Compliance:</strong> Restaurants and bakeries must submit a valid 14-digit FSSAI Registration ID and await Owner-Admin approval before listing surplus items.
        </p>
        <p>
          4. <strong>Phase II Free Rescue (9:30 PM IST):</strong> Unclaimed safe boxes transition to ₹0 rescue for approved NGOs and quota-limited volunteer runners. Street drop-off photos are self-reported and verified ephemerally without coupon rewards.
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-3 text-xs text-espresso/85 leading-relaxed">
      <p className="font-bold text-espresso">Help&amp;Serve Privacy Policy (DPDP Act 2023 Compliant)</p>
      <p>
        1. <strong>Data We Collect:</strong> Mobile phone number or email address for OTP authentication; city/area and optional live GPS coordinates to discover nearby surplus stores and shelter hotspots; store FSSAI or NGO registration documents submitted voluntarily during partner onboarding.
      </p>
      <p>
        2. <strong>Privacy-First Street Handover AI:</strong> Street drop-off verification photos uploaded during Phase II runs are processed strictly in ephemeral server RAM and are <strong>never saved to Amazon S3, disks, or databases</strong>. No facial data is stored.
      </p>
      <p>
        3. <strong>Zero Financial Data:</strong> Because Help&amp;Serve operates zero in-app payments, we do not collect or store bank account, card, or UPI credentials.
      </p>
      <p>
        4. <strong>Encryption &amp; Retention:</strong> Data is encrypted in transit (HTTPS/TLS) and at rest on AWS (DynamoDB &amp; Private S3). OTP rate-limit records and expired listings auto-expire via TTL.
      </p>
      <p>
        5. <strong>Your Rights &amp; Data Deletion:</strong> You can permanently delete your account and anonymize/remove your personal data at any time using the <em>Delete Account</em> action inside your profile settings or by visiting <code>/delete-account</code>. Support: <code>support@helpandserve.in</code>.
      </p>
    </div>
  );
}

export default function LegalPrivacyModal({ open, section, onClose }) {
  if (!open) return null;
  return (
    <div className="fixed inset-0 z-50 bg-black/60 flex items-end sm:items-center justify-center p-4">
      <div className="bg-white rounded-3xl w-full max-w-md p-5 space-y-4 max-h-[82vh] flex flex-col">
        <div className="flex items-center justify-between border-b border-amber-900/10 pb-3">
          <h3 className="font-extrabold text-sm text-espresso flex items-center gap-1.5">
            {section === 'TERMS' ? (
              <>
                <FileText className="w-4 h-4 text-tangerine" /> Terms of Service
              </>
            ) : section === 'DELETE' ? (
              <>
                <Trash2 className="w-4 h-4 text-red-600" /> Account &amp; Data Deletion
              </>
            ) : (
              <>
                <ShieldCheck className="w-4 h-4 text-forest" /> Privacy Policy (DPDP Act)
              </>
            )}
          </h3>
          <button onClick={onClose} className="p-1 text-espresso/50 hover:text-espresso">
            <X className="w-4 h-4" />
          </button>
        </div>
        <div className="overflow-y-auto pr-1">
          {section === 'DELETE' ? (
            <div className="space-y-3 text-xs text-espresso/85 leading-relaxed">
              <p>
                Signed-in users can permanently delete their Help&amp;Serve account and erase personal identifiers (name, phone, email, FCM push token, Cognito profile) immediately from Account Settings inside the app.
              </p>
              <p>
                If you cannot access your device, email <code>support@helpandserve.in</code> with your registered phone number/email and subject <strong>DPDP Data Deletion Request</strong>; deletion completes within 72 hours.
              </p>
            </div>
          ) : (
            <LegalContent section={section} />
          )}
        </div>
        <button
          onClick={onClose}
          className="w-full bg-espresso text-white font-bold py-2.5 rounded-xl text-xs"
        >
          Close
        </button>
      </div>
    </div>
  );
}
