import type { ButtonHTMLAttributes, InputHTMLAttributes, ReactNode } from 'react';
import { Link, NavLink, useNavigate } from 'react-router';

export function Screen({
  title,
  back,
  action,
  children,
  nav = true,
}: {
  title: string;
  /** Path for a back button, or true for history back. */
  back?: string | true;
  action?: ReactNode;
  children: ReactNode;
  nav?: boolean;
}) {
  const navigate = useNavigate();
  return (
    <div className="min-h-dvh flex flex-col">
      <header className="sticky top-0 z-10 bg-ink-950/90 backdrop-blur border-b border-white/5 pt-[env(safe-area-inset-top)]">
        <div className="flex items-center gap-2 h-14 px-4 max-w-lg mx-auto">
          {back && (
            <button
              aria-label="Back"
              className="-ml-2 p-2 text-ink-300 active:text-white"
              onClick={() => (back === true ? navigate(-1) : navigate(back))}
            >
              <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round">
                <path d="M15 18l-6-6 6-6" />
              </svg>
            </button>
          )}
          <h1 className="flex-1 text-lg font-bold truncate">{title}</h1>
          {action}
        </div>
      </header>
      <main className={`flex-1 w-full max-w-lg mx-auto px-4 py-5 ${nav ? 'pb-28' : 'pb-[calc(env(safe-area-inset-bottom)+1.5rem)]'}`}>
        {children}
      </main>
      {nav && <BottomNav />}
    </div>
  );
}

function BottomNav() {
  const item = (to: string, label: string, icon: ReactNode) => (
    <NavLink
      to={to}
      end={to === '/'}
      className={({ isActive }) =>
        `flex-1 flex flex-col items-center gap-0.5 pt-2 text-[11px] font-semibold ${isActive ? 'text-lime-300' : 'text-ink-400'}`
      }
    >
      {icon}
      {label}
    </NavLink>
  );
  const svg = (d: string) => (
    <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <path d={d} />
    </svg>
  );
  return (
    <nav className="fixed bottom-0 inset-x-0 z-10 bg-ink-950/95 backdrop-blur border-t border-white/5 pb-[env(safe-area-inset-bottom)]">
      <div className="flex max-w-lg mx-auto h-14">
        {item('/', 'Leagues', svg('M8 21h8M12 17v4M7 4h10v5a5 5 0 01-10 0V4zM7 6H4v1a3 3 0 003 3M17 6h3v1a3 3 0 01-3 3'))}
        {item('/goals', 'Goals', svg('M12 22a10 10 0 100-20 10 10 0 000 20zM12 18a6 6 0 100-12 6 6 0 000 12zM12 14a2 2 0 100-4 2 2 0 000 4z'))}
        {item('/me', 'Me', svg('M20 21v-2a4 4 0 00-4-4H8a4 4 0 00-4 4v2M12 11a4 4 0 100-8 4 4 0 000 8z'))}
      </div>
    </nav>
  );
}

type Variant = 'primary' | 'secondary' | 'ghost' | 'danger';
const VARIANTS: Record<Variant, string> = {
  primary: 'bg-lime-300 text-ink-950 active:bg-lime-400',
  secondary: 'bg-white/10 text-white active:bg-white/15',
  ghost: 'text-ink-300 active:text-white',
  danger: 'bg-red-500/15 text-red-300 active:bg-red-500/25',
};

export function Button({
  variant = 'primary',
  loading,
  className = '',
  children,
  ...props
}: ButtonHTMLAttributes<HTMLButtonElement> & { variant?: Variant; loading?: boolean }) {
  return (
    <button
      {...props}
      disabled={props.disabled || loading}
      className={`h-12 px-5 rounded-xl font-bold text-[15px] transition disabled:opacity-50 ${VARIANTS[variant]} ${className}`}
    >
      {loading ? <Spinner small /> : children}
    </button>
  );
}

export function LinkButton({ to, variant = 'primary', className = '', children }: { to: string; variant?: Variant; className?: string; children: ReactNode }) {
  return (
    <Link to={to} className={`h-12 px-5 rounded-xl font-bold text-[15px] inline-flex items-center justify-center ${VARIANTS[variant]} ${className}`}>
      {children}
    </Link>
  );
}

export function Field({
  label,
  hint,
  className = '',
  ...props
}: InputHTMLAttributes<HTMLInputElement> & { label: string; hint?: ReactNode }) {
  return (
    <label className="block">
      <span className="block text-sm font-semibold text-ink-300 mb-1.5">{label}</span>
      <input
        {...props}
        className={`w-full h-12 px-4 rounded-xl bg-white/5 border border-white/10 text-white text-base placeholder:text-ink-500 focus:outline-none focus:border-lime-300/60 ${className}`}
      />
      {hint && <span className="block text-xs text-ink-400 mt-1.5">{hint}</span>}
    </label>
  );
}

export function Card({ children, className = '' }: { children: ReactNode; className?: string }) {
  return <div className={`rounded-2xl bg-white/[0.04] border border-white/[0.07] p-4 ${className}`}>{children}</div>;
}

export function Spinner({ small }: { small?: boolean }) {
  return (
    <span
      role="status"
      aria-label="Loading"
      className={`inline-block rounded-full border-2 border-current border-r-transparent animate-spin ${small ? 'w-5 h-5' : 'w-8 h-8 text-lime-300'}`}
    />
  );
}

export function FullPageSpinner() {
  return (
    <div className="min-h-dvh grid place-items-center">
      <Spinner />
    </div>
  );
}

export function ErrorText({ children }: { children: ReactNode }) {
  if (!children) return null;
  return <p className="text-sm text-red-300 bg-red-500/10 rounded-lg px-3 py-2">{children}</p>;
}

export function Avatar({ emoji, size = 'md' }: { emoji: string; size?: 'md' | 'lg' }) {
  return (
    <span className={`grid place-items-center rounded-full bg-white/10 shrink-0 ${size === 'lg' ? 'w-16 h-16 text-3xl' : 'w-10 h-10 text-xl'}`}>
      {emoji}
    </span>
  );
}

/** True when launched from the home screen. */
export function isStandalone(): boolean {
  return (
    window.matchMedia?.('(display-mode: standalone)').matches ||
    (navigator as Navigator & { standalone?: boolean }).standalone === true
  );
}

const isIOS = () => /iPhone|iPad|iPod/.test(navigator.userAgent);

export function InstallHint() {
  if (isStandalone()) return null;
  return (
    <Card className="border-lime-300/20 bg-lime-300/[0.06]">
      <p className="font-bold mb-1">📲 Add it to your home screen</p>
      {isIOS() ? (
        <p className="text-sm text-ink-300">
          In Safari, tap <b>Share</b> <span aria-hidden>⎋</span> then <b>Add to Home Screen</b>. Open it from there and sign in.
          The home-screen app keeps its own login, separate from Safari.
        </p>
      ) : (
        <p className="text-sm text-ink-300">
          In your browser menu, choose <b>Install app</b> or <b>Add to Home screen</b>.
        </p>
      )}
    </Card>
  );
}
