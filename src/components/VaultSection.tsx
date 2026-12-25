import React, { useEffect, useRef, useState } from 'react';
import {
  FileText,
  Image as ImageIcon,
  KeyRound,
  Lock,
  Phone,
  Plus,
  ShieldAlert,
  ShieldCheck,
  Trash2,
  Unlock,
  UserCheck,
  X,
} from 'lucide-react';
import { apiFetch, getVaultToken, setVaultToken, uploadMediaBlob } from '../lib/api.ts';
import type { User, VaultItem } from '../types.ts';

interface VaultSectionProps {
  currentUser: User;
  onPinConfigured: () => void;
  onStartCall: (name: string, phone: string, callType: 'voice' | 'video') => void;
}

export default function VaultSection({
  currentUser,
  onPinConfigured,
  onStartCall,
}: VaultSectionProps) {
  const [configured, setConfigured] = useState(currentUser.hasVaultPin);
  const [unlocked, setUnlocked] = useState(Boolean(getVaultToken()));
  const [pinInput, setPinInput] = useState('');
  const [confirmPinInput, setConfirmPinInput] = useState('');
  const [items, setItems] = useState<VaultItem[]>([]);
  const [activeCat, setActiveCat] = useState<'all' | 'note' | 'photo' | 'contact'>('all');
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  // Add Vault Item Modal
  const [showAdd, setShowAdd] = useState(false);
  const [newCat, setNewCat] = useState<'note' | 'photo' | 'contact'>('note');
  const [newTitle, setNewTitle] = useState('');
  const [newContent, setNewContent] = useState('');
  const [newPhone, setNewPhone] = useState('');
  const [newFile, setNewFile] = useState<File | null>(null);
  const [saving, setSaving] = useState(false);

  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const fetchVaultItems = async () => {
    try {
      const res = await apiFetch<{ items: VaultItem[] }>('/api/vault/items', {
        includeVaultToken: true,
      });
      setItems(res.items);
      setUnlocked(true);
    } catch {
      setVaultToken(null);
      setUnlocked(false);
    }
  };

  useEffect(() => {
    void (async () => {
      try {
        const status = await apiFetch<{ configured: boolean; unlocked: boolean }>('/api/vault/status', {
          includeVaultToken: true,
        });
        setConfigured(status.configured);
        setUnlocked(status.unlocked);
        if (status.unlocked) {
          await fetchVaultItems();
        }
      } catch {
        // ignore
      }
    })();
  }, []);

  const handleSetupPin = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!/^\d{4,6}$/.test(pinInput)) {
      setError('PIN must be 4 to 6 digits.');
      return;
    }
    if (pinInput !== confirmPinInput) {
      setError('PINs do not match.');
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const res = await apiFetch<{ configured: boolean; vaultToken: string }>('/api/vault/setup-pin', {
        method: 'POST',
        body: JSON.stringify({ pin: pinInput }),
      });
      setVaultToken(res.vaultToken);
      setConfigured(true);
      setUnlocked(true);
      setPinInput('');
      setConfirmPinInput('');
      onPinConfigured();
      await fetchVaultItems();
    } catch (err: any) {
      setError(err?.message || 'Failed to set Vault PIN.');
    } finally {
      setLoading(false);
    }
  };

  const handleUnlock = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!/^\d{4,6}$/.test(pinInput)) {
      setError('Enter your 4–6 digit Secret Vault PIN.');
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const res = await apiFetch<{ unlocked: boolean; vaultToken: string }>('/api/vault/unlock', {
        method: 'POST',
        body: JSON.stringify({ pin: pinInput }),
      });
      setVaultToken(res.vaultToken);
      setUnlocked(true);
      setPinInput('');
      await fetchVaultItems();
    } catch (err: any) {
      setError(err?.message || 'Incorrect PIN.');
    } finally {
      setLoading(false);
    }
  };

  const handleLockVault = () => {
    setVaultToken(null);
    setUnlocked(false);
    setItems([]);
  };

  const handleAddItem = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newTitle.trim()) return;
    setSaving(true);
    setError(null);
    try {
      let mediaUrl: string | undefined;
      if (newCat === 'photo' && newFile) {
        const up = await uploadMediaBlob(newFile, newFile.type);
        mediaUrl = up.url;
      }
      const res = await apiFetch<{ item: VaultItem }>('/api/vault/items', {
        method: 'POST',
        includeVaultToken: true,
        body: JSON.stringify({
          category: newCat,
          title: newTitle.trim(),
          content: newContent.trim(),
          phone: newCat === 'contact' ? newPhone.trim() : undefined,
          mediaUrl,
        }),
      });
      setItems((prev) => [res.item, ...prev]);
      setShowAdd(false);
      setNewTitle('');
      setNewContent('');
      setNewPhone('');
      setNewFile(null);
    } catch (err: any) {
      setError(err?.message || 'Could not save vault item.');
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteItem = async (id: string) => {
    try {
      await apiFetch(`/api/vault/items/${id}`, {
        method: 'DELETE',
        includeVaultToken: true,
      });
      setItems((prev) => prev.filter((i) => i.id !== id));
    } catch {
      // ignore
    }
  };

  if (!unlocked) {
    return (
      <div className="flex-1 flex items-center justify-center p-4 pb-24 lg:pb-8">
        <div className="w-full max-w-md rounded-3xl bg-[#0F1726] border border-amber-500/25 p-6 sm:p-8 space-y-6 text-center">
          <div className="w-16 h-16 rounded-2xl bg-amber-500/15 border border-amber-500/30 flex items-center justify-center mx-auto">
            <KeyRound className="w-8 h-8 text-amber-400" />
          </div>

          <div>
            <p className="text-xs font-semibold text-amber-400 uppercase tracking-wider mb-1">
              PIN-Protected Storage
            </p>
            <h2 className="text-2xl font-bold text-white">
              {configured ? 'Unlock Secret Vault' : 'Create Secret Vault PIN'}
            </h2>
            <p className="text-xs text-slate-400 mt-1.5">
              {configured
                ? 'Enter your 4–6 digit PIN to access private notes, locked photos, and hidden contacts.'
                : 'Set a 4–6 digit PIN hashed securely on the server to protect your private vault.'}
            </p>
          </div>

          <form onSubmit={configured ? handleUnlock : handleSetupPin} className="space-y-4 text-left">
            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1.5">
                {configured ? 'Enter Vault PIN' : 'New 4–6 Digit PIN'}
              </label>
              <input
                type="password"
                inputMode="numeric"
                maxLength={6}
                value={pinInput}
                onChange={(e) => setPinInput(e.target.value.replace(/\D/g, '').slice(0, 6))}
                placeholder="••••"
                className="w-full rounded-xl bg-[#162133] border border-slate-700 px-4 py-3 text-center text-xl tracking-[0.5em] font-mono text-white focus:outline-none focus:border-amber-400"
              />
            </div>

            {!configured && (
              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1.5">
                  Confirm PIN
                </label>
                <input
                  type="password"
                  inputMode="numeric"
                  maxLength={6}
                  value={confirmPinInput}
                  onChange={(e) => setConfirmPinInput(e.target.value.replace(/\D/g, '').slice(0, 6))}
                  placeholder="••••"
                  className="w-full rounded-xl bg-[#162133] border border-slate-700 px-4 py-3 text-center text-xl tracking-[0.5em] font-mono text-white focus:outline-none focus:border-amber-400"
                />
              </div>
            )}

            {error && (
              <div className="rounded-xl bg-rose-500/10 border border-rose-500/30 p-3 text-xs text-rose-300 flex items-center gap-2">
                <ShieldAlert className="w-4 h-4 shrink-0" />
                <span>{error}</span>
              </div>
            )}

            <button
              type="submit"
              disabled={loading}
              className="w-full min-h-[46px] rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold text-sm flex items-center justify-center gap-2 cursor-pointer"
            >
              <Unlock className="w-4 h-4" />
              <span>{loading ? 'Verifying...' : configured ? 'Unlock Vault' : 'Set PIN & Open Vault'}</span>
            </button>
          </form>
        </div>
      </div>
    );
  }

  const visibleItems = items.filter((i) => activeCat === 'all' || i.category === activeCat);

  return (
    <div className="flex-1 overflow-y-auto p-4 sm:p-6 pb-24 lg:pb-8 space-y-5 max-w-5xl mx-auto w-full">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h2 className="text-xl font-bold text-white flex items-center gap-2">
            <ShieldCheck className="w-5 h-5 text-amber-400" />
            <span>Secret Vault</span>
          </h2>
          <p className="text-xs text-slate-400">Private notes, locked photos, and hidden contacts</p>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setShowAdd(true)}
            className="min-h-[40px] px-4 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-semibold text-xs flex items-center gap-1.5 cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            <span>Add Secret Item</span>
          </button>
          <button
            type="button"
            onClick={handleLockVault}
            className="min-h-[40px] px-4 rounded-xl bg-[#151F32] hover:bg-slate-800 border border-slate-700 text-slate-200 font-semibold text-xs flex items-center gap-1.5 cursor-pointer"
          >
            <Lock className="w-4 h-4 text-amber-400" />
            <span>Lock Vault</span>
          </button>
        </div>
      </div>

      {/* Category Filter */}
      <div className="flex items-center gap-2 overflow-x-auto">
        {(
          [
            { id: 'all', label: 'All Items' },
            { id: 'note', label: 'Secret Notes' },
            { id: 'photo', label: 'Locked Photos' },
            { id: 'contact', label: 'Hidden Contacts' },
          ] as const
        ).map((tab) => (
          <button
            key={tab.id}
            type="button"
            onClick={() => setActiveCat(tab.id)}
            className={`px-3.5 py-1.5 rounded-full text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer ${
              activeCat === tab.id
                ? 'bg-amber-500 text-slate-950'
                : 'bg-[#121A2B] text-slate-300 border border-slate-800'
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {visibleItems.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-slate-800 bg-[#101827] p-8 text-center">
          <p className="text-sm font-medium text-slate-300">Your Secret Vault is empty</p>
          <p className="text-xs text-slate-500 mt-1">
            Add private notes, photos, or hidden phone contacts protected by your PIN.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {visibleItems.map((item) => (
            <div
              key={item.id}
              className="rounded-2xl bg-[#11192A] border border-slate-800/80 p-4 space-y-3"
            >
              <div className="flex items-start justify-between gap-2">
                <div className="flex items-center gap-2.5 min-w-0">
                  <div className="w-9 h-9 rounded-xl bg-amber-500/15 text-amber-400 flex items-center justify-center shrink-0">
                    {item.category === 'note' ? (
                      <FileText className="w-4 h-4" />
                    ) : item.category === 'photo' ? (
                      <ImageIcon className="w-4 h-4" />
                    ) : (
                      <UserCheck className="w-4 h-4" />
                    )}
                  </div>
                  <div className="min-w-0">
                    <h3 className="text-sm font-semibold text-white truncate">{item.title}</h3>
                    <p className="text-[11px] text-slate-400 capitalize">{item.category}</p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => void handleDeleteItem(item.id)}
                  className="w-8 h-8 rounded-lg hover:bg-rose-500/20 text-slate-400 hover:text-rose-400 flex items-center justify-center cursor-pointer"
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              </div>

              {item.mediaUrl && (
                <img
                  src={item.mediaUrl}
                  alt={item.title}
                  referrerPolicy="no-referrer"
                  className="w-full max-h-52 object-cover rounded-xl border border-slate-800"
                />
              )}

              {item.phone && (
                <div className="flex items-center justify-between rounded-xl bg-[#162133] px-3 py-2">
                  <span className="text-sm font-mono text-white tabular-nums">{item.phone}</span>
                  <button
                    type="button"
                    onClick={() => onStartCall(item.title, item.phone!, 'voice')}
                    className="px-3 py-1 rounded-lg bg-emerald-500 text-slate-950 text-xs font-semibold flex items-center gap-1 cursor-pointer"
                  >
                    <Phone className="w-3 h-3" />
                    <span>Call</span>
                  </button>
                </div>
              )}

              {item.content && (
                <p className="text-xs text-slate-300 whitespace-pre-wrap leading-relaxed">
                  {item.content}
                </p>
              )}
            </div>
          ))}
        </div>
      )}

      {/* Add Vault Item Modal */}
      {showAdd && (
        <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-center justify-center p-4">
          <form
            onSubmit={handleAddItem}
            className="w-full max-w-md rounded-3xl bg-[#0F1726] border border-slate-800 p-6 space-y-4"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-lg font-bold text-white">Add to Secret Vault</h3>
              <button
                type="button"
                onClick={() => setShowAdd(false)}
                className="w-9 h-9 rounded-xl hover:bg-slate-800 flex items-center justify-center text-slate-400 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="grid grid-cols-3 gap-1 p-1 rounded-xl bg-[#162133]">
              {(['note', 'photo', 'contact'] as const).map((c) => (
                <button
                  key={c}
                  type="button"
                  onClick={() => setNewCat(c)}
                  className={`py-2 rounded-lg text-xs font-semibold capitalize cursor-pointer ${
                    newCat === c ? 'bg-amber-500 text-slate-950' : 'text-slate-300'
                  }`}
                >
                  {c}
                </button>
              ))}
            </div>

            <input
              type="text"
              value={newTitle}
              onChange={(e) => setNewTitle(e.target.value)}
              placeholder={newCat === 'contact' ? 'Contact Name' : 'Title'}
              required
              className="w-full rounded-xl bg-[#162133] border border-slate-700 px-3.5 py-2.5 text-sm text-white focus:outline-none focus:border-amber-400"
            />

            {newCat === 'contact' && (
              <input
                type="tel"
                value={newPhone}
                onChange={(e) => setNewPhone(e.target.value)}
                placeholder="10-digit mobile number"
                required
                className="w-full rounded-xl bg-[#162133] border border-slate-700 px-3.5 py-2.5 text-sm text-white font-mono tabular-nums focus:outline-none focus:border-amber-400"
              />
            )}

            {newCat === 'photo' && (
              <>
                <input
                  ref={fileInputRef}
                  type="file"
                  accept="image/*"
                  onChange={(e) => setNewFile(e.target.files?.[0] ?? null)}
                  className="hidden"
                />
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  className="w-full py-2.5 rounded-xl bg-[#162133] border border-slate-700 text-xs font-medium text-slate-200 flex items-center justify-center gap-2 cursor-pointer"
                >
                  <ImageIcon className="w-4 h-4 text-amber-400" />
                  <span>{newFile ? newFile.name : 'Choose Private Photo'}</span>
                </button>
              </>
            )}

            <textarea
              rows={3}
              value={newContent}
              onChange={(e) => setNewContent(e.target.value)}
              placeholder="Private note or details..."
              className="w-full rounded-xl bg-[#162133] border border-slate-700 p-3.5 text-sm text-white focus:outline-none focus:border-amber-400"
            />

            <button
              type="submit"
              disabled={saving || !newTitle.trim()}
              className="w-full min-h-[44px] rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-semibold text-sm cursor-pointer"
            >
              {saving ? 'Encrypting & Saving...' : 'Save to Vault'}
            </button>
          </form>
        </div>
      )}
    </div>
  );
}
