import React, { useState, useEffect } from 'react';
import { Lock, Camera, CheckCircle2, Clock } from 'lucide-react';
import { HelpServeAPI } from '../api/client';

const TAG_OPTIONS = ['Pure Veg', 'Jain Option', 'Eggless', 'Contains Egg', 'Non-Veg'];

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
  const [cookedAt, setCookedAt] = useState('18:15');
  const [photo, setPhoto] = useState(null);
  const [statusMsg, setStatusMsg] = useState('');

  // FSSAI Onboarding state for newly registered unverified stores
  const [storeName, setStoreName] = useState(user?.name || '');
  const [fssaiId, setFssaiId] = useState('');
  const [itemName, setItemName] = useState('Assorted Winter Surplus Box');
  const [itemMrp, setItemMrp] = useState(380);
  const [verifiedLocal, setVerifiedLocal] = useState(Boolean(user?.fssai_verified));

  function loadMenu() {
    HelpServeAPI.getLockedMenu()
      .then((items) => {
        setMenu(items);
        if (items.length) {
          setSelectedId(items[0].item_id);
          setPrice(Math.round(items[0].locked_mrp * 0.3));
        }
      })
      .catch((e) => setStatusMsg(e.message));
  }

  useEffect(() => {
    setVerifiedLocal(Boolean(user?.fssai_verified));
    loadMenu();
  }, [user?.user_id, user?.fssai_verified]);

  const selectedItem = menu.find((m) => m.item_id === selectedId) || { name: '', locked_mrp: 380 };
  const minPrice = Math.round(selectedItem.locked_mrp * 0.2); // 80% off
  const maxPrice = Math.round(selectedItem.locked_mrp * 0.4); // 60% off
  const discountPct = Math.round(((selectedItem.locked_mrp - price) / selectedItem.locked_mrp) * 100);

  function toggleTag(tag) {
    setTags((prev) => (prev.includes(tag) ? prev.filter((t) => t !== tag) : [...prev, tag]));
  }

  async function handleFssaiOnboard(e) {
    e.preventDefault();
    setStatusMsg('Submitting 14-digit FSSAI license for Admin verification...');
    try {
      await HelpServeAPI.onboardProvider({
        store_name: storeName || 'Partner Store',
        fssai_number: fssaiId,
        initial_item_name: itemName,
        initial_item_category: 'BAKERY',
        initial_item_mrp: Number(itemMrp),
        initial_item_dietary: tags[0] === 'Jain Option' ? 'Jain' : tags[0] || 'Pure Veg',
      });
      setStatusMsg('FSSAI & Menu submitted! Switch to Admin tab to approve, then list your box.');
      loadMenu();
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

        {/* Vendor-Declared Dietary Tags & cooked_at */}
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

          <div className="pt-1">
            <label className="text-xs font-bold flex items-center gap-1.5 mb-1">
              <Clock className="w-3.5 h-3.5 text-tangerine" /> Cooked At (IST - Enforces Food Safety Limit)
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
    </div>
  );
}
