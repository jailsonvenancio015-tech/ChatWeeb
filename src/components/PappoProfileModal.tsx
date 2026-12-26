import React, { useRef, useState } from 'react';
import {
  Crosshair,
  ImagePlus,
  Link2,
  Plus,
  RotateCw,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import type { AvatarFrameStyle, ProfileLinkItem, UserProfile } from '../types/app';
import { canEditHandleOnce, validateUniqueIdentity } from '../utils/meshProtocol';
import { compressWallpaperDataUrl } from '../utils/pappoTools';
import {
  MAX_PROFILE_BIO_LENGTH,
  MAX_PROFILE_LINKS,
  PROFILE_ACCENT_SWATCHES,
  PROFILE_BIO_TEMPLATES,
  PROFILE_COVER_PRESETS,
  normalizeProfileLinks,
  resolveProfileCoverBackground,
} from '../utils/profileCode';

interface PappoProfileModalProps {
  profile: UserProfile;
  allProfiles: Record<string, UserProfile>;
  onClose: () => void;
  onSave: (updated: UserProfile) => void;
  onNotify?: (msg: string) => void;
}

type ModalTab = 'identity' | 'cover' | 'bio';

function getInitials(name: string): string {
  const parts = String(name || '')
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  if (!parts.length) return 'VC';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
}

export const PappoProfileModal: React.FC<PappoProfileModalProps> = ({
  profile,
  allProfiles,
  onClose,
  onSave,
  onNotify,
}) => {
  const [tab, setTab] = useState<ModalTab>('identity');
  const [name, setName] = useState(profile.name || '');
  const [handle, setHandle] = useState(profile.handle || '');
  const [status, setStatus] = useState<'online' | 'away' | 'busy' | 'offline'>(
    profile.status || 'online'
  );
  const [tagline, setTagline] = useState(profile.quickStatus || '');
  const [bio, setBio] = useState(profile.bio || '');
  const [email, setEmail] = useState(profile.email || '');
  const [phone, setPhone] = useState(profile.phone || '');
  const [location, setLocation] = useState(profile.location || '');
  const [accentColor, setAccentColor] = useState(profile.accentColor || '#18181b');
  const [avatarFrame, setAvatarFrame] = useState<AvatarFrameStyle>(
    profile.avatarFrame || 'circle'
  );
  const [links, setLinks] = useState<ProfileLinkItem[]>(() =>
    normalizeProfileLinks(profile.links)
  );
  const [coverUrl, setCoverUrl] = useState(profile.coverUrl || '');
  const [coverPreset, setCoverPreset] = useState(profile.coverPreset || 'graphite-mono');
  const [coverPosY, setCoverPosY] = useState(profile.coverPositionY ?? 50);
  const [uploadingCover, setUploadingCover] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Interactive pointer-drag photo cropper
  const [photoRaw, setPhotoRaw] = useState(profile.avatarUrl || '');
  const [cropX, setCropX] = useState(0);
  const [cropY, setCropY] = useState(0);
  const [zoom, setZoom] = useState(1);
  const [rotation, setRotation] = useState(0);
  const [photoDirty, setPhotoDirty] = useState(false);

  const dragRef = useRef<{ active: boolean; sx: number; sy: number; ox: number; oy: number }>({
    active: false,
    sx: 0,
    sy: 0,
    ox: 0,
    oy: 0,
  });
  const fileRef = useRef<HTMLInputElement>(null);
  const coverFileRef = useRef<HTMLInputElement>(null);
  const handleEditable = canEditHandleOnce(profile);

  const previewCover = resolveProfileCoverBackground({
    coverUrl,
    coverPreset,
    accentColor,
  });

  const handleUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      setPhotoRaw(String(reader.result || ''));
      setCropX(0);
      setCropY(0);
      setZoom(1);
      setRotation(0);
      setPhotoDirty(true);
    };
    reader.readAsDataURL(file);
    e.target.value = '';
  };

  const handleCoverUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploadingCover(true);
    try {
      const dataUrl = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result || ''));
        reader.onerror = () => reject(new Error('Falha ao ler capa'));
        reader.readAsDataURL(file);
      });
      const compressed = await compressWallpaperDataUrl(dataUrl, 1280, 0.8);
      setCoverUrl(compressed);
      setCoverPosY(50);
    } catch {
      // ignore
    } finally {
      setUploadingCover(false);
      e.target.value = '';
    }
  };

  const exportCroppedAvatar = (): Promise<string> => {
    if (!photoRaw) return Promise.resolve('');
    if (!photoDirty) return Promise.resolve(photoRaw);
    return new Promise((resolve) => {
      const img = new Image();
      img.crossOrigin = 'anonymous';
      img.onload = () => {
        const size = 256;
        const ratio = size / 88;
        const canvas = document.createElement('canvas');
        canvas.width = size;
        canvas.height = size;
        const ctx = canvas.getContext('2d');
        if (!ctx) return resolve(photoRaw);
        ctx.beginPath();
        ctx.arc(size / 2, size / 2, size / 2, 0, Math.PI * 2);
        ctx.clip();
        ctx.translate(size / 2 + cropX * ratio, size / 2 + cropY * ratio);
        ctx.rotate((rotation * Math.PI) / 180);
        ctx.scale(zoom, zoom);
        const w = size;
        const h = (img.height / Math.max(1, img.width)) * size;
        ctx.drawImage(img, -w / 2, -h / 2, w, h);
        try {
          const webp = canvas.toDataURL('image/webp', 0.86);
          resolve(webp.startsWith('data:image/webp') ? webp : canvas.toDataURL('image/jpeg', 0.86));
        } catch {
          resolve(photoRaw);
        }
      };
      img.onerror = () => resolve(photoRaw);
      img.src = photoRaw;
    });
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    const cleanName = name.trim();
    const cleanHandle = handle.trim().replace(/^@/, '').toLowerCase();
    const check = validateUniqueIdentity(cleanName, cleanHandle, profile.id, allProfiles);
    if (!check.ok && (cleanHandle !== profile.handle || !cleanName)) {
      setError(check.error);
      setTab('identity');
      return;
    }
    const avatarUrl = await exportCroppedAvatar();
    const handleChanged = handleEditable && cleanHandle && cleanHandle !== profile.handle;
    onSave({
      ...profile,
      name: cleanName || profile.name,
      handle: handleChanged ? cleanHandle : profile.handle,
      handleEditedCount: handleChanged ? (profile.handleEditedCount || 0) + 1 : profile.handleEditedCount,
      avatarUrl,
      avatarFrame,
      coverUrl,
      coverPreset,
      coverPositionY: coverPosY,
      accentColor,
      status,
      quickStatus: tagline.trim().slice(0, 80),
      bio: bio.trim().slice(0, MAX_PROFILE_BIO_LENGTH),
      email: email.trim().slice(0, 120),
      phone: phone.trim().slice(0, 40),
      location: location.trim().slice(0, 80),
      links: normalizeProfileLinks(links),
    });
    onNotify?.('Perfil sincronizado em tempo real!');
    onClose();
  };

  return (
    <div
      role="dialog"
      aria-label="Editar perfil"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      className="fixed inset-0 z-50 bg-black/55 backdrop-blur-[4px] flex items-end sm:items-center justify-center p-0 sm:p-5"
    >
      <div className="w-full max-w-lg max-h-[92dvh] bg-card border border-border rounded-t-[28px] sm:rounded-[26px] shadow-2xl flex flex-col overflow-hidden animate-pop-in">
        {/* Header */}
        <div className="px-4 sm:px-5 py-3.5 border-b border-border flex items-center justify-between shrink-0">
          <h3 className="text-[14.5px] font-semibold tracking-tight text-foreground">
            Editar perfil
          </h3>
          <button
            type="button"
            onClick={onClose}
            aria-label="Fechar perfil"
            className="h-8 w-8 rounded-full hover:bg-accent flex items-center justify-center text-muted-foreground cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Minimalist Section Tabs */}
        <div className="px-4 sm:px-5 border-b border-border flex items-center gap-1 shrink-0 bg-card">
          {(
            [
              { id: 'identity', label: 'Identidade' },
              { id: 'cover', label: 'Capa & Estilo' },
              { id: 'bio', label: 'Bio & Links' },
            ] as const
          ).map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setTab(t.id)}
              className={`px-3 py-2.5 text-xs font-semibold border-b-2 transition-colors cursor-pointer ${
                tab === t.id
                  ? 'border-foreground text-foreground'
                  : 'border-transparent text-muted-foreground hover:text-foreground'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>

        <form
          id="pappoProfileForm"
          onSubmit={handleSubmit}
          className="flex-1 overflow-y-auto custom-scroll p-4 sm:p-5 space-y-4"
        >
          {tab === 'identity' && (
            <>
              {/* Compact Avatar + Cropper Controls */}
              <div className="flex items-center gap-4 pb-4 border-b border-border">
                <div className="relative shrink-0">
                  <div
                    title="Arraste para posicionar"
                    onPointerDown={(e) => {
                      if (!photoRaw) return;
                      dragRef.current = {
                        active: true,
                        sx: e.clientX,
                        sy: e.clientY,
                        ox: cropX,
                        oy: cropY,
                      };
                      e.currentTarget.setPointerCapture(e.pointerId);
                    }}
                    onPointerMove={(e) => {
                      if (!dragRef.current.active) return;
                      setCropX(dragRef.current.ox + (e.clientX - dragRef.current.sx));
                      setCropY(dragRef.current.oy + (e.clientY - dragRef.current.sy));
                      setPhotoDirty(true);
                    }}
                    onPointerUp={() => {
                      dragRef.current.active = false;
                    }}
                    onPointerCancel={() => {
                      dragRef.current.active = false;
                    }}
                    className={`crop-stage relative h-[88px] w-[88px] overflow-hidden ring-2 ring-border bg-secondary shadow-sm flex items-center justify-center ${
                      avatarFrame === 'squircle' ? 'rounded-[28%]' : 'rounded-full'
                    }`}
                  >
                    {photoRaw ? (
                      <img
                        src={photoRaw}
                        alt={name}
                        draggable={false}
                        className="absolute select-none pointer-events-none max-w-none"
                        style={{
                          width: '88px',
                          transform: `translate(${cropX}px,${cropY}px) scale(${zoom}) rotate(${rotation}deg)`,
                        }}
                      />
                    ) : (
                      <span className="text-xl font-bold text-foreground">{getInitials(name)}</span>
                    )}
                  </div>
                </div>

                <div className="flex-1 min-w-0 space-y-2">
                  <div className="flex flex-wrap gap-1.5">
                    <button
                      type="button"
                      onClick={() => fileRef.current?.click()}
                      className="h-7 px-3 rounded-full bg-primary text-primary-foreground text-[11px] font-medium inline-flex items-center gap-1 cursor-pointer"
                    >
                      <Upload className="w-3 h-3" />
                      <span>Foto</span>
                    </button>
                    <button
                      type="button"
                      title="Diminuir"
                      onClick={() => {
                        setZoom((z) => Math.max(0.8, Number((z - 0.15).toFixed(2))));
                        setPhotoDirty(true);
                      }}
                      className="h-7 w-7 rounded-full bg-secondary hover:bg-accent text-xs font-bold flex items-center justify-center cursor-pointer"
                    >
                      −
                    </button>
                    <button
                      type="button"
                      title="Aumentar"
                      onClick={() => {
                        setZoom((z) => Math.min(3, Number((z + 0.15).toFixed(2))));
                        setPhotoDirty(true);
                      }}
                      className="h-7 w-7 rounded-full bg-secondary hover:bg-accent text-xs font-bold flex items-center justify-center cursor-pointer"
                    >
                      +
                    </button>
                    <button
                      type="button"
                      title="Girar"
                      onClick={() => {
                        setRotation((r) => (r + 90) % 360);
                        setPhotoDirty(true);
                      }}
                      className="h-7 w-7 rounded-full bg-secondary hover:bg-accent flex items-center justify-center cursor-pointer"
                    >
                      <RotateCw className="w-3 h-3" />
                    </button>
                    <button
                      type="button"
                      title="Centralizar"
                      onClick={() => {
                        setCropX(0);
                        setCropY(0);
                        setZoom(1);
                        setRotation(0);
                        setPhotoDirty(true);
                      }}
                      className="h-7 w-7 rounded-full bg-secondary hover:bg-accent flex items-center justify-center cursor-pointer"
                    >
                      <Crosshair className="w-3 h-3" />
                    </button>
                    <button
                      type="button"
                      title="Remover foto"
                      onClick={() => {
                        setPhotoRaw('');
                        setCropX(0);
                        setCropY(0);
                        setZoom(1);
                        setRotation(0);
                        setPhotoDirty(true);
                      }}
                      className="h-7 w-7 rounded-full text-rose-500 hover:bg-rose-500/10 flex items-center justify-center cursor-pointer"
                    >
                      <Trash2 className="w-3 h-3" />
                    </button>
                    <input
                      ref={fileRef}
                      type="file"
                      accept="image/*"
                      onChange={handleUpload}
                      className="hidden"
                    />
                  </div>
                  <p className="text-[11px] text-muted-foreground font-mono">
                    ID: {profile.appId || profile.id}
                  </p>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-[11px] font-medium text-muted-foreground mb-1">
                    Nome
                  </label>
                  <input
                    type="text"
                    maxLength={40}
                    required
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    className="w-full h-10 px-3.5 rounded-2xl bg-secondary border border-border focus:bg-background text-[13.5px] outline-none"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-medium text-muted-foreground mb-1">
                    @usuário
                  </label>
                  <div className="relative">
                    <span className="absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground text-xs">
                      @
                    </span>
                    <input
                      type="text"
                      maxLength={28}
                      required
                      disabled={!handleEditable}
                      value={handle}
                      onChange={(e) => setHandle(e.target.value)}
                      className="w-full h-10 pl-7 pr-3.5 rounded-2xl bg-secondary border border-border focus:bg-background text-[13.5px] outline-none disabled:opacity-60"
                    />
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-[11px] font-medium text-muted-foreground mb-1">
                    Status
                  </label>
                  <select
                    value={status}
                    onChange={(e) =>
                      setStatus(e.target.value as 'online' | 'away' | 'busy' | 'offline')
                    }
                    className="w-full h-10 px-3 rounded-2xl bg-secondary border border-border focus:bg-background text-[13.5px] outline-none"
                  >
                    <option value="online">Online</option>
                    <option value="away">Ausente</option>
                    <option value="busy">Não perturbe</option>
                    <option value="offline">Invisível</option>
                  </select>
                </div>
                <div>
                  <label className="block text-[11px] font-medium text-muted-foreground mb-1">
                    Recado rápido
                  </label>
                  <input
                    type="text"
                    maxLength={80}
                    value={tagline}
                    onChange={(e) => setTagline(e.target.value)}
                    placeholder="O que você está fazendo?"
                    className="w-full h-10 px-3.5 rounded-2xl bg-secondary border border-border focus:bg-background text-[13.5px] outline-none"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 pt-1">
                <div>
                  <label className="block text-[11px] text-muted-foreground mb-1">Localização</label>
                  <input
                    type="text"
                    maxLength={80}
                    value={location}
                    onChange={(e) => setLocation(e.target.value)}
                    placeholder="Cidade, País"
                    className="w-full h-9 px-3 rounded-xl bg-secondary border border-border text-xs outline-none"
                  />
                </div>
                <div>
                  <label className="block text-[11px] text-muted-foreground mb-1">E-mail</label>
                  <input
                    type="email"
                    maxLength={120}
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    className="w-full h-9 px-3 rounded-xl bg-secondary border border-border text-xs outline-none"
                  />
                </div>
                <div>
                  <label className="block text-[11px] text-muted-foreground mb-1">Telefone</label>
                  <input
                    type="text"
                    maxLength={40}
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                    className="w-full h-9 px-3 rounded-xl bg-secondary border border-border text-xs outline-none"
                  />
                </div>
              </div>
            </>
          )}

          {tab === 'cover' && (
            <div className="space-y-4">
              {/* Live Cover Preview */}
              <div
                className="relative h-32 w-full rounded-2xl overflow-hidden border border-border"
                style={{ background: previewCover.gradientCss }}
              >
                {previewCover.imageUrl && (
                  <img
                    src={previewCover.imageUrl}
                    alt="Prévia da capa"
                    className="absolute inset-0 w-full h-full object-cover"
                    style={{ objectPosition: `50% ${coverPosY}%` }}
                  />
                )}
                <div className="absolute bottom-2 right-2 flex items-center gap-1.5">
                  <button
                    type="button"
                    disabled={uploadingCover}
                    onClick={() => coverFileRef.current?.click()}
                    className="h-7 px-3 rounded-full bg-black/55 backdrop-blur-md text-white text-[11px] font-medium inline-flex items-center gap-1 cursor-pointer"
                  >
                    <ImagePlus className="w-3 h-3" />
                    <span>{uploadingCover ? 'Otimizando...' : 'Trocar capa'}</span>
                  </button>
                  {coverUrl && (
                    <button
                      type="button"
                      onClick={() => setCoverUrl('')}
                      aria-label="Remover capa"
                      className="h-7 w-7 rounded-full bg-black/55 backdrop-blur-md text-white flex items-center justify-center cursor-pointer"
                    >
                      <Trash2 className="w-3 h-3" />
                    </button>
                  )}
                </div>
                <input
                  ref={coverFileRef}
                  type="file"
                  accept="image/*"
                  onChange={handleCoverUpload}
                  className="hidden"
                />
              </div>

              {coverUrl && (
                <div className="space-y-1">
                  <div className="flex justify-between text-[11px] text-muted-foreground">
                    <span>Foco vertical</span>
                    <span className="font-mono tabular-nums">{coverPosY}%</span>
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={100}
                    value={coverPosY}
                    onChange={(e) => setCoverPosY(Number(e.target.value))}
                    className="w-full accent-primary cursor-pointer"
                  />
                </div>
              )}

              <div className="space-y-2">
                <p className="text-[11px] font-medium text-muted-foreground">Estilos de capa</p>
                <div className="grid grid-cols-4 gap-2">
                  {PROFILE_COVER_PRESETS.map((preset) => (
                    <button
                      key={preset.id}
                      type="button"
                      onClick={() => {
                        setCoverUrl('');
                        setCoverPreset(preset.id);
                      }}
                      className={`h-10 rounded-xl text-[10.5px] font-medium text-white flex items-end p-1.5 cursor-pointer transition-transform ${
                        !coverUrl && coverPreset === preset.id
                          ? 'ring-2 ring-offset-2 ring-foreground scale-[1.03]'
                          : 'opacity-90 hover:opacity-100'
                      }`}
                      style={{ background: preset.css }}
                    >
                      {preset.label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="space-y-2">
                <p className="text-[11px] font-medium text-muted-foreground">Cor pessoal</p>
                <div className="flex flex-wrap gap-2">
                  {PROFILE_ACCENT_SWATCHES.map((hex) => (
                    <button
                      key={hex}
                      type="button"
                      onClick={() => setAccentColor(hex)}
                      className={`h-8 w-8 rounded-full cursor-pointer ${
                        accentColor === hex ? 'ring-2 ring-offset-2 ring-foreground scale-105' : ''
                      }`}
                      style={{ backgroundColor: hex }}
                    />
                  ))}
                </div>
              </div>

              <div className="space-y-2">
                <p className="text-[11px] font-medium text-muted-foreground">Moldura do avatar</p>
                <div className="inline-flex items-center gap-1 p-1 rounded-2xl bg-secondary border border-border">
                  {(
                    [
                      { id: 'circle', label: 'Círculo' },
                      { id: 'squircle', label: 'Suave' },
                      { id: 'ring-glow', label: 'Destaque' },
                    ] as const
                  ).map((f) => (
                    <button
                      key={f.id}
                      type="button"
                      onClick={() => setAvatarFrame(f.id)}
                      className={`px-3 py-1.5 rounded-xl text-xs font-medium cursor-pointer ${
                        avatarFrame === f.id
                          ? 'bg-card text-foreground shadow-sm'
                          : 'text-muted-foreground hover:text-foreground'
                      }`}
                    >
                      {f.label}
                    </button>
                  ))}
                </div>
              </div>
            </div>
          )}

          {tab === 'bio' && (
            <div className="space-y-4">
              <div>
                <div className="flex justify-between mb-1">
                  <label className="text-[11px] font-medium text-muted-foreground">Biografia</label>
                  <span className="text-[10.5px] text-muted-foreground tabular-nums">
                    {bio.length}/{MAX_PROFILE_BIO_LENGTH}
                  </span>
                </div>
                <textarea
                  rows={3}
                  maxLength={MAX_PROFILE_BIO_LENGTH}
                  value={bio}
                  onChange={(e) => setBio(e.target.value)}
                  placeholder="Uma frase sobre você..."
                  className="w-full p-3 rounded-2xl bg-secondary border border-border focus:bg-background text-[13.5px] outline-none resize-none custom-scroll"
                />
                <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pt-2">
                  {PROFILE_BIO_TEMPLATES.map((tpl) => (
                    <button
                      key={tpl.label}
                      type="button"
                      onClick={() => setBio(tpl.text)}
                      className="h-7 px-2.5 rounded-full bg-secondary hover:bg-accent border border-border text-[11px] font-medium whitespace-nowrap shrink-0 cursor-pointer"
                    >
                      {tpl.label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="space-y-2.5 pt-2 border-t border-border">
                <div className="flex items-center justify-between">
                  <span className="inline-flex items-center gap-1.5 text-[11px] font-medium text-muted-foreground">
                    <Link2 className="w-3.5 h-3.5" />
                    <span>Links ({links.length}/{MAX_PROFILE_LINKS})</span>
                  </span>
                  {links.length < MAX_PROFILE_LINKS && (
                    <button
                      type="button"
                      onClick={() =>
                        setLinks((prev) => [
                          ...prev,
                          { id: `lnk-${Date.now()}`, title: '', url: '' },
                        ])
                      }
                      className="h-7 px-2.5 rounded-full bg-secondary hover:bg-accent text-[11px] font-medium inline-flex items-center gap-1 cursor-pointer"
                    >
                      <Plus className="w-3 h-3" />
                      <span>Adicionar</span>
                    </button>
                  )}
                </div>

                {links.map((lnk, idx) => (
                  <div key={lnk.id} className="flex items-center gap-2">
                    <input
                      type="text"
                      maxLength={40}
                      value={lnk.title}
                      onChange={(e) =>
                        setLinks((prev) =>
                          prev.map((item, i) => (i === idx ? { ...item, title: e.target.value } : item))
                        )
                      }
                      placeholder="Título"
                      className="w-28 sm:w-32 h-9 px-3 rounded-xl bg-secondary border border-border text-xs outline-none"
                    />
                    <input
                      type="text"
                      maxLength={300}
                      value={lnk.url}
                      onChange={(e) =>
                        setLinks((prev) =>
                          prev.map((item, i) => (i === idx ? { ...item, url: e.target.value } : item))
                        )
                      }
                      placeholder="https://..."
                      className="flex-1 min-w-0 h-9 px-3 rounded-xl bg-secondary border border-border text-xs outline-none"
                    />
                    <button
                      type="button"
                      aria-label="Remover link"
                      onClick={() => setLinks((prev) => prev.filter((_, i) => i !== idx))}
                      className="h-8 w-8 rounded-full hover:bg-rose-500/15 hover:text-rose-500 flex items-center justify-center shrink-0 cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                ))}
              </div>
            </div>
          )}

          {error && (
            <p className="text-xs text-rose-500 bg-rose-500/10 border border-rose-500/25 px-3 py-2 rounded-2xl">
              {error}
            </p>
          )}
        </form>

        <div className="px-5 py-3 border-t border-border flex justify-end gap-2 shrink-0 bg-card">
          <button
            type="button"
            onClick={onClose}
            className="h-9 px-4 rounded-full bg-secondary hover:bg-accent text-xs font-medium cursor-pointer"
          >
            Cancelar
          </button>
          <button
            type="submit"
            form="pappoProfileForm"
            className="h-9 px-5 rounded-full bg-primary text-primary-foreground text-xs font-semibold hover:opacity-90 cursor-pointer"
          >
            Salvar e sincronizar
          </button>
        </div>
      </div>
    </div>
  );
};
