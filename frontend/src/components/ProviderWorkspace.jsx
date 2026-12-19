import React, { useState, useEffect } from 'react';
import { Lock, Camera, CheckCircle2, Clock, Award, FileDown, X } from 'lucide-react';
import { HelpServeAPI } from '../api/client';

const TAG_OPTIONS = ['Pure Veg', 'Jain Option', 'Eggless', 'Contains Egg', 'Non-Veg'];
const ALLERGEN_OPTIONS = ['Contains Nuts', 'Contains Dairy', 'Gluten', 'Soy'];

function fileToBase64(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result);
    reader.onerror = reject;
    reader.readAsDataURL(file);
  });
}

export default function ProviderWorkspace({ user }) {
  const [menu, setMenu] = useState([]);
  const [selectedId, setSelectedId] = useState('');
  const [price, setPrice] = useState(114);
  const [tags, setTags] = useState(['Pure Veg', 'Eggless']);
  const [boxType, setBoxType] = useState('TRANSPARENT');
  const [allergens, setAllergens] = useState([]);
  const [cookedAt, setCookedAt] = useState('18:15');
  const [photo, setPhoto] = useState(null);
  const [statusMsg, setStatusMsg] = useState('');

  // Zero-Waste Streak & Impact Certificate
  const [impact, setImpact] = useState(null);
  const [showCertModal, setShowCertModal] = useState(false);

  // FSSAI Onboarding state for newly registered unverified stores
  const [storeName, setStoreName] = useState(user?.name || '');
  const [fssaiId, setFssaiId] = useState('');
  const [itemName, setItemName] = useState('Assorted Winter Surplus Box');
  const [itemMrp, setItemMrp] = useState(380);
  const [verifiedLocal, setVerifiedLocal] = useState(Boolean(user?.fssai_verified));

  function loadMenuAndImpact() {
    HelpServeAPI.getLockedMenu()
      .then((items) => {
        setMenu(items);
        if (items.length) {
          setSelectedId(items[0].item_id);
          setPrice(Math.round(items[0].locked_mrp * 0.3));
        }
      })
      .catch((e) => setStatusMsg(e.message));
    HelpServeAPI.getProviderImpact().then(setImpact).catch(() => {});
  }

  useEffect(() => {
    setVerifiedLocal(Boolean(user?.fssai_verified));
    loadMenuAndImpact();
  }, [user?.user_id, user?.fssai_verified]);

  const selectedItem = menu.find((m) => m.item_id === selectedId) || { name: '', locked_mrp: 380 };
  const minPrice = Math.round(selectedItem.locked_mrp * 0.2);
  const maxPrice = Math.round(selectedItem.locked_mrp * 0.4);
  const discountPct = Math.round(((selectedItem.locked_mrp - price) / selectedItem.locked_mrp) * 100);

  function toggleTag(tag) {
    setTags((prev) => (prev.includes(tag) ? prev.filter((t) => t !== tag) : [...prev, tag]));
  }

  function toggleAllergen(item) {
    setAllergens((prev) => (prev.includes(item) ? prev.filter((a) => a !== item) : [...prev, item]));
  }

  async function handleFssaiOnboard(e) {
    e.preventDefault();
    setStatusMsg('Submitting 14-digit FSSAI license for Owner Admin verification...');
    try {
      await HelpServeAPI.applyProvider({
        store_name: storeName || 'Partner Store',
        cuisine: 'Bakery & Cafe',
        address: user?.address || user?.area || 'India',
        area: user?.area || 'Coimbatore',
        lat: user?.lat ?? 11.0168,
        lng: user?.lng ?? 76.9558,
        fssai_number: fssaiId,
        fssai_doc_s3_key: '',
        initial_item_name: itemName,
        initial_item_category: 'BAKERY',
        initial_item_mrp: Number(itemMrp),
        initial_item_dietary: tags[0] === 'Jain Option' ? 'Jain' : tags[0] || 'Pure Veg',
      });
      setStatusMsg('FSSAI & Menu submitted! Your store is pending Owner Admin approval.');
      loadMenuAndImpact();
    } catch (err) {
      setStatusMsg(`Error: ${err.message}`);
    }
  }

  async function handlePublish(e) {
    e.preventDefault();
    setStatusMsg('Uploading photo & running VisionGate check...');
    try {
      let photoKey = '';
      let photoB64 = null;
      if (photo) {
        const [up, b64] = await Promise.all([
          HelpServeAPI.uploadToS3(photo, 'packed_today'),
          fileToBase64(photo),
        ]);
        photoKey = up.s3_key;
        photoB64 = b64;
      }
      const res = await HelpServeAPI.createBox({
        item_id: selectedItem.item_id,
        title: selectedItem.name,
        locked_mrp: selectedItem.locked_mrp,
        price,
        dietary_tags: tags,
        box_type: boxType,
        allergens,
        cooked_at_ist: cookedAt,
        packed_photo_s3_key: photoKey,
        packed_photo_b64: photoB64,
      });
      setStatusMsg(`Published! Box ${res.box_id} is live in Phase I.`);
    } catch (err) {
      setStatusMsg(`Error: ${err.message}`);
    }
  }

  return (
    <div className="space-y-4">
      {/* Zero-Waste Streak & Impact / CSR Certificate Card */}
      {impact && (
        <div className="bg-white rounded-2xl p-4 border border-amber-900/10 space-y-3 shadow-sm">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Award className="w-5 h-5 text-tangerine" />
              <div>
                <p className="text-xs font-extrabold text-espresso">{impact.vendor_name}</p>
                <p className="text-[10px] text-espresso/60">{impact.fssai_license}</p>
              </div>
            </div>
            <span
              className={`text-[10px] font-extrabold px-2.5 py-1 rounded-full ${
                impact.zero_waste_partner ? 'bg-emerald-100 text-forest' : 'bg-cream text-espresso/70'
              }`}
            >
              {impact.zero_waste_partner ? 'Zero-Waste Partner' : 'Building Streak'}
            </span>
          </div>

          <div className="grid grid-cols-3 gap-2 text-center bg-oat rounded-xl p-2.5">
            <div>
              <p className="text-[10px] text-espresso/60">Boxes Rescued</p>
              <p className="font-extrabold text-sm text-forest">{impact.boxes_rescued}</p>
            </div>
            <div>
              <p className="text-[10px] text-espresso/60">Food Saved</p>
              <p className="font-extrabold text-sm text-espresso">{impact.kg_food_saved} kg</p>
            </div>
            <div>
              <p className="text-[10px] text-espresso/60">CO₂ Avoided</p>
              <p className="font-extrabold text-sm text-tangerine">{impact.co2_avoided_kg} kg</p>
            </div>
          </div>

          <button
            type="button"
            onClick={() => setShowCertModal(true)}
            className="w-full border border-forest text-forest font-bold py-2 rounded-xl text-xs flex items-center justify-center gap-1.5 hover:bg-emerald-50"
          >
            <FileDown className="w-3.5 h-3.5" /> Download Impact Certificate
          </button>
        </div>
      )}

      {!verifiedLocal && (
        <form onSubmit={handleFssaiOnboard} className="bg-white rounded-2xl p-4 border-2 border-tangerine/50 space-y-2.5">
          <p className="text-xs font-extrabold text-tangerine flex items-center gap-1.5">
            <Lock className="w-3.5 h-3.5" /> Store FSSAI Gate (Pending Admin Approval)
          </p>
          <input
            value={storeName}
            onChange={(e) => setStoreName(e.target.value)}
            placeholder="Store / Hotel Name"
            className="w-full border rounded-xl p-2 text-xs bg-oat"
            required
          />
          <input
            value={fssaiId}
            onChange={(e) => setFssaiId(e.target.value)}
            placeholder="14-digit FSSAI License ID"
            maxLength={14}
            className="w-full border rounded-xl p-2 text-xs bg-oat font-mono"
            required
          />
          <div className="grid grid-cols-2 gap-2">
            <input
              value={itemName}
              onChange={(e) => setItemName(e.target.value)}
              placeholder="Menu Item"
              className="border rounded-xl p-2 text-xs bg-oat"
            />
            <input
              type="number"
              value={itemMrp}
              onChange={(e) => setItemMrp(e.target.value)}
              placeholder="True MRP (₹)"
              className="border rounded-xl p-2 text-xs bg-oat"
            />
          </div>
          <button className="w-full bg-espresso text-white font-bold py-2 rounded-xl text-xs">
            Submit FSSAI &amp; Menu for Approval
          </button>
        </form>
      )}

      <form onSubmit={handlePublish} className="space-y-4">
        <h2 className="font-extrabold text-base">List End-of-Day Surplus Box</h2>

        {/* Locked Menu Catalog Item */}
        <div className="bg-white rounded-2xl p-4 border border-amber-900/10 space-y-2">
          <label className="text-xs font-bold flex items-center gap-1.5 text-espresso/80">
            <Lock className="w-3.5 h-3.5 text-tangerine" /> Locked MenuCatalog Item (Anti-Fake-MRP)
          </label>
          <select
            value={selectedId}
            onChange={(e) => {
              setSelectedId(e.target.value);
              const next = menu.find((m) => m.item_id === e.target.value);
              if (next) setPrice(Math.round(next.locked_mrp * 0.3));
            }}
            className="w-full border rounded-xl p-2.5 text-xs font-semibold bg-oat"
          >
            {menu.length === 0 ? (
              <option value="">Complete FSSAI Verification above first</option>
            ) : (
              menu.map((m) => (
                <option key={m.item_id} value={m.item_id}>
                  {m.name} - Locked MRP ₹{m.locked_mrp}
                </option>
              ))
            )}
          </select>
        </div>

        {/* Mystery vs. Transparent Box Toggle */}
        <div className="bg-white rounded-2xl p-4 border border-amber-900/10 space-y-2">
          <p className="text-xs font-bold">Box Listing Mode</p>
          <div className="grid grid-cols-2 gap-1.5 bg-cream p-1 rounded-xl">
            <button
              type="button"
              onClick={() => setBoxType('TRANSPARENT')}
              className={`py-2 rounded-lg text-xs font-bold ${
                boxType === 'TRANSPARENT' ? 'bg-espresso text-white' : 'text-espresso/70'
              }`}
            >
              Transparent Box
            </button>
            <button
              type="button"
              onClick={() => setBoxType('MYSTERY')}
              className={`py-2 rounded-lg text-xs font-bold ${
                boxType === 'MYSTERY' ? 'bg-espresso text-white' : 'text-espresso/70'
              }`}
            >
              Mystery Assortment
            </button>
          </div>
        </div>

        {/* Hard 60-80% Math-Clamped Price Slider */}
        <div className="bg-white rounded-2xl p-4 border border-amber-900/10 space-y-3">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold">Discounted Price</span>
            <span className="bg-tangerine text-white text-xs font-extrabold px-2.5 py-1 rounded-full">
              ₹{price} ({discountPct}% OFF)
            </span>
          </div>
          <input
            type="range"
            min={minPrice}
            max={maxPrice}
            value={Math.min(maxPrice, Math.max(minPrice, price))}
            onChange={(e) => setPrice(Number(e.target.value))}
            className="w-full accent-tangerine"
          />
          <div className="flex justify-between text-[11px] text-espresso/60">
            <span>Min ₹{minPrice} (80% Off)</span>
            <span>Max ₹{maxPrice} (60% Off)</span>
          </div>
          <p className="text-[11px] text-forest bg-emerald-50 p-2 rounded-lg font-medium">
            Strictly clamped between 60% and 80% off locked Menu MRP.
          </p>
        </div>

        {/* Vendor-Declared Dietary Tags, Allergen Chips & cooked_at */}
        <div className="bg-white rounded-2xl p-4 border border-amber-900/10 space-y-3">
          <p className="text-xs font-bold">Vendor-Declared Dietary Tags</p>
          <div className="flex flex-wrap gap-1.5">
            {TAG_OPTIONS.map((t) => (
              <button
                key={t}
                type="button"
                onClick={() => toggleTag(t)}
                className={`px-2.5 py-1 rounded-full text-xs font-semibold border ${
                  tags.includes(t)
                    ? 'bg-forest text-white border-forest'
                    : 'bg-oat text-espresso/70 border-amber-900/15'
                }`}
              >
                {t}
              </button>
            ))}
          </div>

          <p className="text-xs font-bold pt-1">Allergen Chips (Vendor-Declared, Optional)</p>
          <div className="flex flex-wrap gap-1.5">
            {ALLERGEN_OPTIONS.map((a) => (
              <button
                key={a}
                type="button"
                onClick={() => toggleAllergen(a)}
                className={`px-2.5 py-1 rounded-full text-[11px] font-semibold border ${
                  allergens.includes(a)
                    ? 'bg-tangerine text-white border-tangerine'
                    : 'bg-oat text-espresso/70 border-amber-900/15'
                }`}
              >
                {a}
              </button>
            ))}
          </div>

          <div className="pt-1">
            <label className="text-xs font-bold flex items-center gap-1.5 mb-1">
              <Clock className="w-3.5 h-3.5 text-tangerine" /> Cooked At (IST - Vendor-Declared Safety Limit)
            </label>
            <input
              type="time"
              value={cookedAt}
              onChange={(e) => setCookedAt(e.target.value)}
              className="w-full border rounded-xl p-2 text-xs bg-oat"
              required
            />
          </div>
        </div>

        {/* Direct-to-S3 Live Box Photo + VisionGate */}
        <div className="bg-white rounded-2xl p-4 border border-amber-900/10 space-y-2">
          <p className="text-xs font-bold">Live &quot;Packed Today&quot; Photo (VisionGate Check)</p>
          <label className="flex items-center justify-center gap-2 border-2 border-dashed border-amber-900/20 rounded-xl p-4 text-xs cursor-pointer bg-oat">
            <Camera className="w-4 h-4 text-tangerine" />
            <span>{photo ? photo.name : 'Tap to snap live box photo (uploads to S3)'}</span>
            <input
              type="file"
              accept="image/*"
              capture="environment"
              className="hidden"
              onChange={(e) => setPhoto(e.target.files?.[0] || null)}
            />
          </label>
          {photo && (
            <p className="text-[11px] text-forest flex items-center gap-1 font-medium">
              <CheckCircle2 className="w-3.5 h-3.5" /> Ready for VisionGate visual spoilage check
            </p>
          )}
        </div>

        <button className="w-full bg-tangerine hover:bg-orange-600 text-white font-bold py-3 rounded-xl shadow-sm">
          Publish Phase I Box
        </button>

        {statusMsg && (
          <div className="text-xs bg-cream border border-amber-900/15 p-3 rounded-xl font-medium">
            {statusMsg}
          </div>
        )}
      </form>

      {/* Printable / Downloadable CSR Impact Certificate Modal */}
      {showCertModal && impact && (
        <div className="fixed inset-0 bg-black/50 z-50 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl p-6 w-full max-w-sm border-4 border-forest/30 space-y-4">
            <div className="flex justify-between items-start">
              <div>
                <p className="text-[10px] uppercase tracking-widest text-forest font-bold">Help&amp;Serve CSR Certificate</p>
                <h3 className="font-extrabold text-lg text-espresso mt-0.5">{impact.month_label} Impact</h3>
              </div>
              <button onClick={() => setShowCertModal(false)} className="text-espresso/60">
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="bg-oat rounded-xl p-4 border border-amber-900/15 space-y-2 text-xs">
              <p>Awarded to <span className="font-extrabold text-espresso">{impact.vendor_name}</span></p>
              <p className="text-espresso/70 font-mono text-[11px]">{impact.fssai_license}</p>
              <div className="grid grid-cols-2 gap-2 pt-2 font-bold">
                <div className="bg-white p-2 rounded-lg text-center">
                  <p className="text-lg text-forest">{impact.boxes_rescued}</p>
                  <p className="text-[10px] text-espresso/60">Meals Rescued</p>
                </div>
                <div className="bg-white p-2 rounded-lg text-center">
                  <p className="text-lg text-tangerine">{impact.co2_avoided_kg} kg</p>
                  <p className="text-[10px] text-espresso/60">CO₂ Avoided</p>
                </div>
              </div>
            </div>
            <button
              type="button"
              onClick={() => window.print()}
              className="w-full bg-forest text-white font-bold py-2.5 rounded-xl text-xs"
            >
              Print / Save PDF Certificate
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
