import { useEffect, useState } from 'react';
import { ArrowRight, Eye, EyeOff, Loader2, Lock, Mail } from 'lucide-react';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import { Link, Navigate, useLocation, useNavigate } from 'react-router-dom';
import { getApiErrorMessage, login } from '../api/service';
import { FormFieldError } from '../components/FormFieldError';
import { useNativeFormValidation } from '../hooks/useNativeFormValidation';
import { useAuthStore } from '../store/useAuthStore';
import { tokenRequiresPasswordChange } from '../utils/auth';
import unilaborIcon from '../assets/icono-UNILABOR.png';
import { LoginShowcase } from '../components/auth/LoginShowcase';
import { AuroraBackground } from '../components/brand/AuroraBackground';
import { getModuleHomePath } from '../utils/modules';

const EASE = [0.22, 1, 0.36, 1] as const;
/** Borde del formulario: recorre los colores de los modulos. */
const BORDER_GRADIENT = 'conic-gradient(from 0deg, #0ea5a4, #8b5cf6, #ec4899, #f59e0b, #0ea5e9, #4f46e5, #0ea5a4)';

const inputClass = (hasError: boolean, withRightIcon: boolean) =>
  `peer w-full rounded-2xl border py-3.5 pl-11 ${withRightIcon ? 'pr-11' : 'pr-4'} text-sm text-[var(--unilabor-ink)] outline-none transition duration-200 ${
    hasError
      ? 'border-rose-300 bg-rose-50 placeholder:text-rose-300 focus:border-rose-400 focus:ring-4 focus:ring-rose-500/15'
      : 'border-[rgba(15,23,42,0.12)] bg-white/80 placeholder:text-slate-400 hover:border-[rgba(15,23,42,0.22)] focus:border-[#8b5cf6] focus:bg-white focus:ring-4 focus:ring-[rgba(139,92,246,0.15)]'
  }`;

export const LoginPage = () => {
  const navigate = useNavigate();
  const location = useLocation();
  const reduce = useReducedMotion() ?? false;
  const setAuth = useAuthStore((state) => state.setAuth);
  const token = useAuthStore((state) => state.token);
  const user = useAuthStore((state) => state.user);
  const availableModules = useAuthStore((state) => state.availableModules);
  const activeModule = useAuthStore((state) => state.activeModule);
  const infoMessage =
    location.state && typeof location.state === 'object' && 'message' in location.state
      ? String((location.state as { message?: string }).message ?? '')
      : '';

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const validation = useNativeFormValidation();
  // No depende de email/password: Chrome autocompleta sin avisar a React hasta
  // el primer clic o tecla. Los campos vacios los detiene la validacion nativa.
  const canSubmit = !loading;

  const emailError = validation.getFieldError('email');
  const passwordError = validation.getFieldError('password');

  useEffect(() => {
    const previousBodyOverflow = document.body.style.overflow;
    const previousHtmlOverflow = document.documentElement.style.overflow;

    document.body.style.overflow = 'hidden';
    document.documentElement.style.overflow = 'hidden';

    return () => {
      document.body.style.overflow = previousBodyOverflow;
      document.documentElement.style.overflow = previousHtmlOverflow;
    };
  }, []);

  const handleSubmit = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    // Se leen del formulario por si el autocompletado no actualizo el estado.
    const formData = new FormData(event.currentTarget);
    const credentials = {
      email: String(formData.get('email') ?? ''),
      password: String(formData.get('password') ?? ''),
    };
    setLoading(true);
    setError('');

    try {
      const { token, user, availableModules, permissions } = await login(credentials);
      setAuth(token, user, availableModules, permissions);

      // replace: /login no debe quedar en el historial; el boton "atras" del
      // navegador no tiene que regresar a la pantalla de acceso con sesion viva.
      if (user.mustChangePassword) {
        navigate('/change-password', { replace: true });
        return;
      }

      // El unico modulo o el ultimo que uso; el selector solo si aun no hay ultimo.
      const targetModule = useAuthStore.getState().activeModule ?? (availableModules.length === 0 ? 'QUALITY' : null);
      navigate(targetModule ? getModuleHomePath(targetModule) : '/select-module', { replace: true });
    } catch (err: unknown) {
      setError(getApiErrorMessage(err, 'Error al conectar con el servidor'));
    } finally {
      setLoading(false);
    }
  };

  // Sesion viva: no mostrar el login (p. ej. al volver con "atras" desde
  // /select-module o al escribir /login a mano). Si la cuenta no tiene modulos
  // se queda aqui para mostrar el aviso que envia ModuleSelectorPage.
  if (token && user && availableModules.length > 0) {
    if (user.mustChangePassword || tokenRequiresPasswordChange(token)) {
      return <Navigate to="/change-password" replace />;
    }
    if (availableModules.length === 1) {
      return <Navigate to={getModuleHomePath(availableModules[0].code)} replace />;
    }
    if (activeModule && availableModules.some((moduleAccess) => moduleAccess.code === activeModule)) {
      return <Navigate to={getModuleHomePath(activeModule)} replace />;
    }
    return <Navigate to="/select-module" replace />;
  }

  return (
    <div className="relative isolate flex h-dvh overflow-hidden bg-[linear-gradient(160deg,#f8fbfd_0%,#eef4fb_45%,#e6eef8_100%)] text-[var(--unilabor-ink)]">
      <AuroraBackground reduce={reduce} />

      <section className="relative hidden h-dvh overflow-y-auto lg:flex lg:w-[55%] [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
        <LoginShowcase reduce={reduce} />
      </section>

      <section className="relative flex h-dvh w-full items-center justify-center overflow-y-auto px-6 py-6 sm:px-10 lg:w-[45%] [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
        <motion.div
          initial={reduce ? false : { opacity: 0, y: 24, scale: 0.98 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          transition={{ duration: 0.6, delay: 0.15, ease: EASE }}
          className="w-full max-w-md"
        >
          <div className="mb-6 flex items-center gap-3 lg:hidden">
            <img src={unilaborIcon} alt="UNILABOR" className="h-11 w-11 rounded-2xl bg-white p-1.5 shadow-lg shadow-[rgba(15,23,42,0.12)]" />
            <div>
              <p className="text-xs font-bold uppercase tracking-[0.3em] text-[var(--color-brand-500)]">SafeDoc · UNILABOR</p>
              <p className="text-sm font-semibold text-[var(--color-brand-700)]">Sistema electrónico documental</p>
            </div>
          </div>

          {/* Borde animado con los colores de los modulos */}
          <div className="relative overflow-hidden rounded-[1.75rem] p-[1.5px] shadow-[0_30px_80px_-30px_rgba(15,23,42,0.45)]">
            <motion.div
              className="absolute left-1/2 top-1/2 aspect-square w-[160%] -translate-x-1/2 -translate-y-1/2"
              style={{ background: BORDER_GRADIENT }}
              animate={reduce ? undefined : { rotate: 360 }}
              transition={{ duration: 12, repeat: Infinity, ease: 'linear' }}
              aria-hidden="true"
            />
            <div className="relative rounded-[1.7rem] bg-white p-8 sm:p-10">
              <p className="text-xs font-bold uppercase tracking-[0.3em] text-[#8b5cf6]">Bienvenido</p>
              <h2 className="mt-2 text-3xl font-black tracking-tight text-[var(--color-brand-700)]">Iniciar sesión</h2>
              <p className="mt-2 text-sm leading-6 text-[var(--unilabor-neutral)]">Entra con tu correo institucional para continuar.</p>

              <form
                onSubmit={handleSubmit}
                onInvalidCapture={validation.handleInvalid}
                onChangeCapture={validation.handleChange}
                className="mt-7 space-y-5"
              >
                <AnimatePresence initial={false}>
                  {infoMessage ? (
                    <motion.div
                      key="info"
                      initial={{ opacity: 0, height: 0 }}
                      animate={{ opacity: 1, height: 'auto' }}
                      exit={{ opacity: 0, height: 0 }}
                      className="rounded-2xl border border-[color-mix(in_srgb,var(--color-brand-300)_30%,transparent)] bg-[color-mix(in_srgb,var(--color-brand-200)_25%,transparent)] px-4 py-3 text-sm text-[var(--color-brand-700)]"
                    >
                      {infoMessage}
                    </motion.div>
                  ) : null}
                  {error ? (
                    <motion.div
                      key={`error-${error}`}
                      role="alert"
                      initial={{ opacity: 0, height: 0 }}
                      animate={reduce ? { opacity: 1, height: 'auto' } : { opacity: 1, height: 'auto', x: [0, -8, 8, -5, 5, 0] }}
                      exit={{ opacity: 0, height: 0 }}
                      transition={{ duration: 0.45 }}
                      className="rounded-2xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700"
                    >
                      {error}
                    </motion.div>
                  ) : null}
                </AnimatePresence>

                <div>
                  <label htmlFor="login-email" className="mb-2 block text-sm font-semibold text-[var(--color-brand-700)]">
                    Correo institucional <span className="text-rose-500">*</span>
                  </label>
                  <div className="relative">
                    <input
                      id="login-email"
                      type="email"
                      required
                      autoComplete="email"
                      value={email}
                      onChange={(event) => setEmail(event.target.value)}
                      placeholder="usuario@unilabor.mx"
                      data-value-missing="Ingresa tu correo."
                      data-type-mismatch="Ingresa un correo válido."
                      {...validation.getFieldProps('email')}
                      className={inputClass(Boolean(emailError), false)}
                    />
                    <Mail
                      className={`pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 transition-colors ${
                        emailError ? 'text-rose-500' : 'text-slate-400 peer-focus:text-[#8b5cf6]'
                      }`}
                      size={18}
                    />
                  </div>
                  <FormFieldError id="email-error" message={emailError} />
                </div>

                <div>
                  <div className="mb-2 flex items-center justify-between">
                    <label htmlFor="login-password" className="block text-sm font-semibold text-[var(--color-brand-700)]">
                      Contraseña <span className="text-rose-500">*</span>
                    </label>
                    <Link to="/forgot-password" className="text-sm font-medium text-[var(--color-brand-500)] transition hover:text-[#8b5cf6]">
                      Olvidé mi contraseña
                    </Link>
                  </div>
                  <div className="relative">
                    <input
                      id="login-password"
                      type={showPassword ? 'text' : 'password'}
                      required
                      autoComplete="current-password"
                      value={password}
                      onChange={(event) => setPassword(event.target.value)}
                      placeholder="••••••••••••"
                      data-value-missing="Ingresa tu contraseña."
                      {...validation.getFieldProps('password')}
                      className={inputClass(Boolean(passwordError), true)}
                    />
                    <Lock
                      className={`pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 transition-colors ${
                        passwordError ? 'text-rose-500' : 'text-slate-400 peer-focus:text-[#8b5cf6]'
                      }`}
                      size={18}
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword((visible) => !visible)}
                      className="absolute right-3 top-1/2 inline-flex -translate-y-1/2 items-center justify-center rounded-lg p-1 text-slate-400 transition hover:text-[var(--color-brand-700)]"
                      aria-label={showPassword ? 'Ocultar contraseña' : 'Mostrar contraseña'}
                      title={showPassword ? 'Ocultar contraseña' : 'Mostrar contraseña'}
                    >
                      {showPassword ? <EyeOff size={18} /> : <Eye size={18} />}
                    </button>
                  </div>
                  <FormFieldError id="password-error" message={passwordError} />
                </div>

                <motion.button
                  type="submit"
                  disabled={!canSubmit}
                  whileHover={canSubmit && !reduce ? { y: -2 } : undefined}
                  whileTap={canSubmit ? { scale: 0.98 } : undefined}
                  className="group relative flex w-full items-center justify-center gap-2 overflow-hidden rounded-2xl bg-[linear-gradient(120deg,#1e73b4_0%,#6d28d9_55%,#be185d_100%)] bg-[length:200%_100%] bg-left px-4 py-3.5 text-sm font-bold text-white shadow-[0_16px_36px_-14px_rgba(109,40,217,0.6)] transition-[background-position,box-shadow] duration-500 hover:bg-right disabled:cursor-not-allowed disabled:bg-none disabled:bg-slate-200 disabled:text-slate-400 disabled:shadow-none"
                >
                  {canSubmit && !reduce ? (
                    <span
                      className="pointer-events-none absolute inset-y-0 -left-1/2 w-1/3 -skew-x-12 bg-gradient-to-r from-transparent via-white/40 to-transparent transition-all duration-700 group-hover:left-[120%]"
                      aria-hidden="true"
                    />
                  ) : null}
                  {loading ? (
                    <>
                      <Loader2 size={18} className="animate-spin" /> Validando acceso…
                    </>
                  ) : (
                    <>
                      Entrar al sistema <ArrowRight size={17} className="transition-transform duration-300 group-hover:translate-x-1" />
                    </>
                  )}
                </motion.button>
              </form>
            </div>
          </div>

          <p className="mt-5 text-center text-xs leading-5 text-[var(--unilabor-neutral)]">
            © {new Date().getFullYear()} UNILABOR · Plataforma de gestión documental para entornos regulados y clínicos.
          </p>
        </motion.div>
      </section>
    </div>
  );
};
