import { useEffect, useMemo, useRef, useState, type CSSProperties } from 'react';
import { createPortal } from 'react-dom';
import {
  AlertTriangle,
  Camera,
  CheckCircle2,
  Eye,
  EyeOff,
  ImagePlus,
  Loader2,
  LockKeyhole,
  Mail,
  ShieldCheck,
  Trash2,
  UserRound,
  X,
} from 'lucide-react';
import {
  changePassword,
  deleteMyAvatar,
  getApiErrorMessage,
  uploadMyAvatar,
} from '../api/service';
import { useAuthStore } from '../store/useAuthStore';
import { useCurrentModule } from '../components/moduleContext';
import { notifyError, notifySuccess, notifyWarning } from '../utils/notify';
import { normalizeRole } from '../utils/roles';
import { useUserAvatar } from '../hooks/useUserAvatar';
import { useScrollLock } from '../hooks/useScrollLock';
import { moduleGradient, moduleVisuals } from '../components/brand/moduleVisuals';

// Acento por defecto (azul institucional) cuando no hay módulo activo.
const DEFAULT_ACCENT = { from: '#1e73b4', to: '#00416a', glow: 'rgba(30,115,180,0.35)' };

interface PasswordRule {
  label: string;
  valid: boolean;
}

const ALLOWED_AVATAR_MIME_TYPES = new Set([
  'image/jpeg',
  'image/jpg',
  'image/png',
  'image/webp',
]);

const getRoleLabel = (role?: string | null): string => {
  const normalized = normalizeRole(role);
  if (normalized === 'ADMIN') {
    return 'Administrador';
  }
  if (normalized === 'EDITOR') {
    return 'Editor';
  }
  if (normalized === 'VIEWER') {
    return 'Visualizador';
  }
  return normalized || 'Usuario';
};

const getPasswordStrengthLabel = (score: number): string => {
  if (score <= 1) {
    return 'Muy débil';
  }
  if (score === 2) {
    return 'Débil';
  }
  if (score === 3) {
    return 'Aceptable';
  }
  if (score === 4) {
    return 'Fuerte';
  }
  return 'Muy fuerte';
};

const getPasswordStrengthColor = (score: number): string => {
  if (score <= 1) {
    return 'bg-[linear-gradient(90deg,#fda4af_0%,#f43f5e_100%)]';
  }
  if (score === 2) {
    return 'bg-[linear-gradient(90deg,#fcd34d_0%,#f59e0b_100%)]';
  }
  if (score === 3) {
    return 'bg-[linear-gradient(90deg,#7dd3fc_0%,#0ea5e9_100%)]';
  }
  if (score === 4) {
    return 'bg-[linear-gradient(90deg,#6ee7b7_0%,#10b981_100%)]';
  }
  return 'bg-[linear-gradient(90deg,#34d399_0%,#059669_100%)]';
};

const loadImageFromBlob = (blob: Blob): Promise<HTMLImageElement> =>
  new Promise((resolve, reject) => {
    const image = new Image();
    const objectUrl = URL.createObjectURL(blob);

    image.onload = () => {
      URL.revokeObjectURL(objectUrl);
      resolve(image);
    };

    image.onerror = () => {
      URL.revokeObjectURL(objectUrl);
      reject(new Error('No se pudo abrir la imagen'));
    };

    image.src = objectUrl;
  });

const buildAvatarFile = async (blob: Blob): Promise<File> => {
  const image = await loadImageFromBlob(blob);
  const canvas = document.createElement('canvas');
  canvas.width = 640;
  canvas.height = 640;

  const context = canvas.getContext('2d');
  if (!context) {
    throw new Error('No se pudo preparar la imagen del avatar');
  }

  const shortestEdge = Math.min(image.width, image.height);
  const sourceX = Math.floor((image.width - shortestEdge) / 2);
  const sourceY = Math.floor((image.height - shortestEdge) / 2);

  context.drawImage(
    image,
    sourceX,
    sourceY,
    shortestEdge,
    shortestEdge,
    0,
    0,
    canvas.width,
    canvas.height,
  );

  const avatarBlob = await new Promise<Blob | null>((resolve) => {
    canvas.toBlob(resolve, 'image/jpeg', 0.9);
  });

  if (!avatarBlob) {
    throw new Error('No se pudo convertir la imagen del avatar');
  }

  return new File([avatarBlob], `avatar-${Date.now()}.jpg`, {
    type: 'image/jpeg',
  });
};

export const ProfilePage = () => {
  const user = useAuthStore((state) => state.user);
  const setUser = useAuthStore((state) => state.setUser);
  const activeModule = useCurrentModule();
  const accent = activeModule ? moduleVisuals[activeModule] : DEFAULT_ACCENT;
  const { avatarUrl, loading: avatarLoading } = useUserAvatar();

  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showNewPassword, setShowNewPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  const [avatarSubmitting, setAvatarSubmitting] = useState(false);
  const [isCameraModalOpen, setIsCameraModalOpen] = useState(false);
  useScrollLock(isCameraModalOpen);
  const [cameraLoading, setCameraLoading] = useState(false);
  const [capturingFromCamera, setCapturingFromCamera] = useState(false);

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const captureInputRef = useRef<HTMLInputElement | null>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);

  const displayName = useMemo(
    () => user?.full_name ?? user?.name ?? 'Usuario',
    [user?.full_name, user?.name],
  );
  const displayEmail = user?.email ?? 'sin-correo@local';
  const roleLabel = getRoleLabel(user?.role);

  const avatarInitials = displayName
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((chunk) => chunk[0]?.toUpperCase() ?? '')
    .join('');

  const stopCameraStream = () => {
    const activeStream = streamRef.current;
    if (!activeStream) {
      return;
    }

    activeStream.getTracks().forEach((track) => track.stop());
    streamRef.current = null;

    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }
  };

  useEffect(
    () => () => {
      stopCameraStream();
    },
    [],
  );

  useEffect(() => {
    if (!isCameraModalOpen || !videoRef.current || !streamRef.current) {
      return;
    }

    const videoElement = videoRef.current;
    videoElement.srcObject = streamRef.current;

    const playPromise = videoElement.play();
    if (playPromise && typeof playPromise.catch === 'function') {
      playPromise.catch(() => undefined);
    }

    return () => {
      videoElement.srcObject = null;
    };
  }, [isCameraModalOpen]);

  const passwordRules = useMemo<PasswordRule[]>(() => {
    const emailLocalPart = displayEmail.split('@')[0]?.toLowerCase() ?? '';
    return [
      { label: 'Mínimo 12 caracteres', valid: newPassword.length >= 12 },
      { label: 'Al menos una mayúscula', valid: /[A-Z]/.test(newPassword) },
      { label: 'Al menos una minúscula', valid: /[a-z]/.test(newPassword) },
      { label: 'Al menos un número', valid: /\d/.test(newPassword) },
      {
        label: 'Al menos un símbolo (@$!%*?&._-)',
        valid: /[^A-Za-z0-9]/.test(newPassword),
      },
      { label: 'Sin espacios en blanco', valid: !/\s/.test(newPassword) },
      {
        label: 'No debe incluir tu correo',
        valid:
          emailLocalPart.length === 0 ||
          !newPassword.toLowerCase().includes(emailLocalPart),
      },
    ];
  }, [newPassword, displayEmail]);

  const passwordScore = passwordRules.filter((rule) => rule.valid).length;
  const passwordsMatch =
    confirmPassword.length > 0 && newPassword === confirmPassword;
  const allRulesValid = passwordRules.every((rule) => rule.valid);
  const canSubmit =
    !submitting &&
    newPassword.length > 0 &&
    confirmPassword.length > 0 &&
    allRulesValid &&
    passwordsMatch;

  const uploadAvatarFromBlob = async (blob: Blob) => {
    const normalizedType = blob.type.trim().toLowerCase();
    if (!ALLOWED_AVATAR_MIME_TYPES.has(normalizedType)) {
      notifyWarning('Formato no permitido. Usa JPG, PNG o WEBP');
      return;
    }

    if ('size' in blob && blob.size > 5 * 1024 * 1024) {
      notifyWarning('La imagen no debe superar 5 MB');
      return;
    }

    setAvatarSubmitting(true);
    try {
      const avatarFile = await buildAvatarFile(blob);
      const updatedProfile = await uploadMyAvatar(avatarFile);
      const mergedUser = user
        ? { ...user, ...updatedProfile, mustChangePassword: user.mustChangePassword }
        : updatedProfile;

      setUser(mergedUser);
      notifySuccess('Foto de perfil actualizada correctamente');
    } catch (error) {
      notifyError(getApiErrorMessage(error, 'No se pudo actualizar la foto de perfil'));
    } finally {
      setAvatarSubmitting(false);
    }
  };

  const handleAvatarInputChange = async (
    event: React.ChangeEvent<HTMLInputElement>,
  ) => {
    const selectedFile = event.target.files?.[0];
    event.target.value = '';

    if (!selectedFile) {
      return;
    }

    await uploadAvatarFromBlob(selectedFile);
  };

  const openCameraModal = async () => {
    if (!navigator.mediaDevices?.getUserMedia) {
      notifyWarning('La cámara en vivo no está disponible en este navegador');
      return;
    }

    setCameraLoading(true);
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: {
          facingMode: 'user',
          width: { ideal: 1280 },
          height: { ideal: 720 },
        },
        audio: false,
      });

      streamRef.current = stream;
      setIsCameraModalOpen(true);
    } catch (error) {
      notifyError(getApiErrorMessage(error, 'No se pudo abrir la cámara'));
    } finally {
      setCameraLoading(false);
    }
  };

  const closeCameraModal = () => {
    stopCameraStream();
    setIsCameraModalOpen(false);
    setCapturingFromCamera(false);
  };

  const captureCameraPhoto = async () => {
    const videoElement = videoRef.current;
    if (!videoElement || videoElement.videoWidth === 0 || videoElement.videoHeight === 0) {
      notifyWarning('La cámara aún no está lista');
      return;
    }

    setCapturingFromCamera(true);
    try {
      const squareSize = Math.min(videoElement.videoWidth, videoElement.videoHeight);
      const sourceX = Math.floor((videoElement.videoWidth - squareSize) / 2);
      const sourceY = Math.floor((videoElement.videoHeight - squareSize) / 2);

      const canvas = document.createElement('canvas');
      canvas.width = 640;
      canvas.height = 640;

      const context = canvas.getContext('2d');
      if (!context) {
        throw new Error('No se pudo inicializar la captura');
      }

      context.drawImage(
        videoElement,
        sourceX,
        sourceY,
        squareSize,
        squareSize,
        0,
        0,
        canvas.width,
        canvas.height,
      );

      const capturedBlob = await new Promise<Blob | null>((resolve) => {
        canvas.toBlob(resolve, 'image/jpeg', 0.9);
      });

      if (!capturedBlob) {
        throw new Error('No se pudo capturar la foto');
      }

      await uploadAvatarFromBlob(capturedBlob);
      closeCameraModal();
    } catch (error) {
      notifyError(getApiErrorMessage(error, 'No se pudo capturar la foto'));
    } finally {
      setCapturingFromCamera(false);
    }
  };

  const handleRemoveAvatar = async () => {
    if (!user?.avatar_path) {
      notifyWarning('No tienes una foto de perfil configurada');
      return;
    }

    setAvatarSubmitting(true);
    try {
      await deleteMyAvatar();
      setUser({ ...user, avatar_path: '' });
      notifySuccess('Foto de perfil eliminada correctamente');
    } catch (error) {
      notifyError(getApiErrorMessage(error, 'No se pudo eliminar la foto de perfil'));
    } finally {
      setAvatarSubmitting(false);
    }
  };

  const handleChangePassword = async (event: React.FormEvent) => {
    event.preventDefault();

    if (!allRulesValid) {
      notifyWarning('La nueva contraseña no cumple con la política de seguridad');
      return;
    }

    if (!passwordsMatch) {
      notifyWarning('La confirmación de contraseña no coincide');
      return;
    }

    setSubmitting(true);
    try {
      await changePassword(newPassword);
      setNewPassword('');
      setConfirmPassword('');
      setShowNewPassword(false);
      setShowConfirmPassword(false);
      notifySuccess('Contraseña actualizada correctamente');
    } catch (error) {
      notifyError(getApiErrorMessage(error, 'No se pudo actualizar la contraseña'));
    } finally {
      setSubmitting(false);
    }
  };

  const accentVars = {
    '--accent-from': accent.from,
    '--accent-to': accent.to,
    '--accent-glow': accent.glow,
  } as CSSProperties;
  const accentGradient = moduleGradient(accent, 135);
  const glassButton =
    'inline-flex items-center gap-2 rounded-xl bg-white/15 px-3 py-2 text-xs font-semibold text-white ring-1 ring-white/30 backdrop-blur transition hover:-translate-y-0.5 hover:bg-white/25 disabled:cursor-not-allowed disabled:translate-y-0 disabled:opacity-50';
  const card =
    'rounded-2xl border border-white/80 bg-white/70 p-6 ring-1 ring-slate-900/[0.04] backdrop-blur-xl shadow-[0_1px_2px_rgba(15,23,42,0.04),0_14px_36px_-20px_rgba(15,23,42,0.18)]';
  const infoTile = 'group rounded-xl border border-slate-200/70 bg-white/60 p-4 transition duration-200 hover:-translate-y-0.5 hover:border-slate-300/80 hover:bg-white/90';
  const tileLabel = 'text-[11px] font-semibold uppercase tracking-[0.08em] text-slate-500';
  const passwordInput =
    'w-full rounded-xl border border-slate-200/80 bg-white/80 py-2.5 pl-10 pr-11 text-sm text-slate-800 outline-none transition placeholder:text-slate-400 hover:border-slate-300 focus:border-[var(--accent-from)] focus:ring-4 focus:ring-[var(--accent-glow)]';
  const eyeButton = 'absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 transition hover:text-[var(--accent-to)]';

  return (
    <div style={accentVars}>
      <input
        ref={fileInputRef}
        type="file"
        accept="image/jpeg,image/jpg,image/png,image/webp"
        className="hidden"
        onChange={(event) => void handleAvatarInputChange(event)}
      />
      <input
        ref={captureInputRef}
        type="file"
        accept="image/jpeg,image/jpg,image/png,image/webp"
        capture="user"
        className="hidden"
        onChange={(event) => void handleAvatarInputChange(event)}
      />

      <div className="space-y-6">
        <section
          className="myv-rise relative isolate overflow-hidden rounded-3xl p-6 text-white lg:p-8"
          style={{ background: accentGradient, boxShadow: `0 30px 60px -30px ${accent.glow}` }}
        >
          <span className="q-aurora pointer-events-none absolute -right-16 -top-20 -z-10 h-64 w-64 rounded-full bg-white/20 blur-3xl" aria-hidden />
          <span className="q-aurora-slow pointer-events-none absolute -bottom-24 -left-12 -z-10 h-64 w-64 rounded-full bg-white/10 blur-3xl" aria-hidden />
          <UserRound className="myv-float pointer-events-none absolute -bottom-8 right-8 -z-10 text-white/10" size={160} strokeWidth={1.1} aria-hidden />

          <div className="flex flex-col gap-6 lg:flex-row lg:items-center lg:justify-between">
            <div className="flex items-center gap-5">
              <div className="relative shrink-0">
                <div className="relative h-24 w-24 overflow-hidden rounded-3xl bg-white/15 ring-4 ring-white/30 shadow-xl shadow-black/10 backdrop-blur">
                  {avatarUrl ? (
                    <img
                      src={avatarUrl}
                      alt={`Avatar de ${displayName}`}
                      className="h-full w-full object-cover"
                    />
                  ) : (
                    <div className="flex h-full w-full items-center justify-center text-2xl font-semibold tracking-tight text-white">
                      {avatarInitials || 'U'}
                    </div>
                  )}

                  {avatarLoading && (
                    <div className="absolute inset-0 flex items-center justify-center bg-slate-900/40">
                      <Loader2 size={18} className="animate-spin text-white" />
                    </div>
                  )}
                </div>
                <span className="absolute -bottom-2 -right-2 inline-flex h-8 w-8 items-center justify-center rounded-full bg-white text-[var(--accent-to)] shadow-lg shadow-black/10">
                  <ShieldCheck size={14} />
                </span>
              </div>

              <div className="min-w-0">
                <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-white/70">Perfil personal</p>
                <h1 className="mt-1 truncate text-2xl font-semibold tracking-tight">{displayName}</h1>
                <p className="mt-1 inline-flex items-center gap-1.5 truncate text-sm text-white/80">
                  <Mail size={14} className="shrink-0" />
                  {displayEmail}
                </p>
              </div>
            </div>

            <div className="flex flex-col gap-3">
              <div className="inline-flex items-center gap-2 self-start rounded-full bg-white/15 px-3 py-1.5 text-xs font-semibold ring-1 ring-white/30 backdrop-blur">
                <ShieldCheck size={14} />
                Acceso activo: {roleLabel}
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  disabled={avatarSubmitting}
                  className={glassButton}
                >
                  {avatarSubmitting ? <Loader2 size={14} className="animate-spin" /> : <ImagePlus size={14} />}
                  Subir foto
                </button>
                <button
                  type="button"
                  onClick={() => void openCameraModal()}
                  disabled={cameraLoading || avatarSubmitting}
                  className={glassButton}
                >
                  {cameraLoading ? <Loader2 size={14} className="animate-spin" /> : <Camera size={14} />}
                  Cámara en vivo
                </button>
                <button
                  type="button"
                  onClick={() => void handleRemoveAvatar()}
                  disabled={avatarSubmitting || !user?.avatar_path}
                  className={`${glassButton} hover:bg-rose-500/30`}
                >
                  <Trash2 size={14} />
                  Quitar foto
                </button>
              </div>
              <p className="text-[11px] text-white/70">
                Tu avatar se guarda de forma segura en el servidor y se sincroniza entre dispositivos.
              </p>
            </div>
          </div>
        </section>

        <div className="grid grid-cols-1 gap-6 xl:grid-cols-3">
          <section className={`myv-rise ${card} xl:col-span-1`} style={{ animationDelay: '80ms' }}>
            <h2 className="flex items-center gap-2 text-base font-semibold tracking-tight text-slate-900">
              <span className="flex h-8 w-8 items-center justify-center rounded-xl text-white" style={{ background: accentGradient }}>
                <UserRound size={15} />
              </span>
              Información de cuenta
            </h2>
            <div className="mt-5 space-y-3">
              <div className={infoTile}>
                <p className={tileLabel}>Nombre</p>
                <p className="mt-1 text-sm font-semibold text-slate-800">{displayName}</p>
              </div>
              <div className={infoTile}>
                <p className={tileLabel}>Correo institucional</p>
                <p className="mt-1 inline-flex items-center gap-2 break-all text-sm font-semibold text-slate-800">
                  <Mail size={14} className="shrink-0 text-[var(--accent-to)]" />
                  {displayEmail}
                </p>
              </div>
              <div className={infoTile}>
                <p className={tileLabel}>Rol</p>
                <p className="mt-1 inline-flex items-center gap-2 text-sm font-semibold text-slate-800">
                  <UserRound size={14} className="text-[var(--accent-to)]" />
                  {roleLabel}
                </p>
              </div>
              <div className="rounded-xl bg-amber-50/80 p-4 ring-1 ring-amber-600/15">
                <p className="inline-flex items-center gap-2 text-xs font-semibold text-amber-800">
                  <AlertTriangle size={14} />
                  Recomendación de seguridad
                </p>
                <p className="mt-2 text-xs leading-5 text-amber-900/80">
                  Actualiza tu contraseña periódicamente y evita reutilizar claves de otros sistemas.
                </p>
              </div>
            </div>
          </section>

          <section className={`myv-rise ${card} xl:col-span-2`} style={{ animationDelay: '160ms' }}>
            <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
              <h2 className="flex items-center gap-2 text-base font-semibold tracking-tight text-slate-900">
                <span className="flex h-8 w-8 items-center justify-center rounded-xl text-white" style={{ background: accentGradient }}>
                  <LockKeyhole size={15} />
                </span>
                Seguridad y contraseña
              </h2>
              <span className="text-xs text-slate-500">
                La clave debe cumplir política corporativa de complejidad
              </span>
            </div>

            <form onSubmit={handleChangePassword} className="mt-6 space-y-5">
              <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
                <div>
                  <label className="mb-1.5 block text-[11px] font-semibold uppercase tracking-[0.08em] text-slate-500">Nueva contraseña</label>
                  <div className="relative">
                    <LockKeyhole className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" size={16} />
                    <input
                      type={showNewPassword ? 'text' : 'password'}
                      autoComplete="new-password"
                      value={newPassword}
                      onChange={(event) => setNewPassword(event.target.value)}
                      placeholder="NuevaClaveSegura123*"
                      className={passwordInput}
                    />
                    <button
                      type="button"
                      onClick={() => setShowNewPassword((value) => !value)}
                      className={eyeButton}
                      aria-label={showNewPassword ? 'Ocultar contraseña' : 'Mostrar contraseña'}
                    >
                      {showNewPassword ? <EyeOff size={16} /> : <Eye size={16} />}
                    </button>
                  </div>
                </div>

                <div>
                  <label className="mb-1.5 block text-[11px] font-semibold uppercase tracking-[0.08em] text-slate-500">Confirmar contraseña</label>
                  <div className="relative">
                    <LockKeyhole className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" size={16} />
                    <input
                      type={showConfirmPassword ? 'text' : 'password'}
                      autoComplete="new-password"
                      value={confirmPassword}
                      onChange={(event) => setConfirmPassword(event.target.value)}
                      placeholder="Repite la nueva contraseña"
                      className={passwordInput}
                    />
                    <button
                      type="button"
                      onClick={() => setShowConfirmPassword((value) => !value)}
                      className={eyeButton}
                      aria-label={showConfirmPassword ? 'Ocultar contraseña' : 'Mostrar contraseña'}
                    >
                      {showConfirmPassword ? <EyeOff size={16} /> : <Eye size={16} />}
                    </button>
                  </div>
                </div>
              </div>

              <div className="rounded-xl border border-slate-200/70 bg-slate-50/60 p-4">
                <div className="mb-3 flex items-center justify-between">
                  <p className="text-[11px] font-semibold uppercase tracking-[0.08em] text-slate-500">
                    Fortaleza de contraseña
                  </p>
                  <p className="text-xs font-semibold text-slate-800">
                    {getPasswordStrengthLabel(passwordScore)}
                  </p>
                </div>
                <div className="h-2 overflow-hidden rounded-full bg-slate-200/70">
                  <div
                    className={`h-full rounded-full transition-all duration-500 ${getPasswordStrengthColor(passwordScore)}`}
                    style={{ width: `${(passwordScore / passwordRules.length) * 100}%` }}
                  />
                </div>
                <div className="mt-4 grid grid-cols-1 gap-2 lg:grid-cols-2">
                  {passwordRules.map((rule) => (
                    <p
                      key={rule.label}
                      className={`inline-flex items-center gap-2 text-xs transition-colors ${
                        rule.valid ? 'font-medium text-emerald-700' : 'text-slate-400'
                      }`}
                    >
                      <CheckCircle2 size={14} />
                      {rule.label}
                    </p>
                  ))}
                  <p
                    className={`inline-flex items-center gap-2 text-xs transition-colors ${
                      passwordsMatch ? 'font-medium text-emerald-700' : 'text-slate-400'
                    }`}
                  >
                    <CheckCircle2 size={14} />
                    Confirmación coincide
                  </p>
                </div>
              </div>

              <div className="flex justify-end">
                <button
                  type="submit"
                  disabled={!canSubmit}
                  className="q-sheen inline-flex min-w-56 items-center justify-center gap-2 rounded-xl px-4 py-2.5 text-sm font-semibold text-white transition hover:-translate-y-0.5 hover:brightness-105 disabled:cursor-not-allowed disabled:translate-y-0 disabled:opacity-45 disabled:shadow-none"
                  style={{ background: accentGradient, boxShadow: `0 12px 24px -12px ${accent.glow}` }}
                >
                  {submitting ? (
                    <>
                      <Loader2 size={16} className="animate-spin" />
                      Actualizando...
                    </>
                  ) : (
                    'Actualizar contraseña'
                  )}
                </button>
              </div>
            </form>
          </section>
        </div>
      </div>

      {isCameraModalOpen &&
        createPortal(
          <div
            className="module-switch-fade fixed inset-0 z-[60] flex items-center justify-center bg-slate-900/35 p-4 backdrop-blur-sm"
            role="dialog"
            aria-modal="true"
            aria-label="Captura de avatar"
            style={accentVars}
          >
            <div
              className="myv-rise flex max-h-[92vh] w-full max-w-2xl flex-col overflow-hidden rounded-3xl bg-white/95 ring-1 ring-white/60 backdrop-blur-xl"
              style={{ boxShadow: `0 40px 80px -30px ${accent.glow}` }}
            >
              <div className="relative isolate shrink-0 overflow-hidden px-6 pb-5 pt-5 text-white" style={{ background: moduleGradient(accent, 125) }}>
                <span className="q-aurora pointer-events-none absolute -right-12 -top-16 -z-10 h-44 w-44 rounded-full bg-white/20 blur-2xl" aria-hidden />
                <Camera className="myv-float pointer-events-none absolute -bottom-5 right-6 -z-10 text-white/10" size={100} strokeWidth={1.2} aria-hidden />
                <div className="flex items-start justify-between gap-3">
                  <span className="flex h-11 w-11 items-center justify-center rounded-2xl bg-white/15 ring-1 ring-white/30 backdrop-blur">
                    <Camera size={20} />
                  </span>
                  <button
                    type="button"
                    onClick={closeCameraModal}
                    className="rounded-full p-1.5 text-white/80 transition hover:bg-white/15 hover:text-white"
                    aria-label="Cerrar cámara"
                  >
                    <X size={18} />
                  </button>
                </div>
                <p className="mt-4 text-[11px] font-semibold uppercase tracking-[0.14em] text-white/70">Perfil personal</p>
                <h2 className="text-xl font-semibold tracking-tight">Captura de avatar</h2>
                <p className="mt-1 text-sm text-white/80">Alinea tu rostro al centro y toma la foto</p>
              </div>

              <div className="min-h-0 flex-1 overflow-y-auto px-6 py-5">
                <div className="overflow-hidden rounded-2xl bg-slate-900/5 ring-1 ring-slate-900/[0.06]">
                  <video
                    ref={videoRef}
                    autoPlay
                    playsInline
                    muted
                    className="h-full max-h-[60vh] w-full object-cover"
                  />
                </div>
              </div>

              <div className="flex shrink-0 flex-wrap justify-end gap-2 border-t border-slate-100 bg-slate-50/60 px-6 py-3.5">
                <button
                  type="button"
                  onClick={closeCameraModal}
                  className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-slate-200/80 bg-white/70 px-3.5 py-2 text-sm font-medium text-slate-700 transition hover:border-slate-300 hover:bg-white"
                >
                  Cancelar
                </button>
                <button
                  type="button"
                  onClick={() => void captureCameraPhoto()}
                  disabled={capturingFromCamera || avatarSubmitting}
                  className="q-sheen inline-flex items-center gap-2 rounded-xl px-4 py-2 text-sm font-semibold text-white transition hover:-translate-y-0.5 hover:brightness-105 disabled:cursor-not-allowed disabled:translate-y-0 disabled:opacity-50"
                  style={{ background: accentGradient, boxShadow: `0 12px 24px -12px ${accent.glow}` }}
                >
                  {capturingFromCamera ? (
                    <Loader2 size={16} className="animate-spin" />
                  ) : (
                    <Camera size={16} />
                  )}
                  Capturar foto
                </button>
              </div>
            </div>
          </div>,
          document.body,
        )}
    </div>
  );
};
