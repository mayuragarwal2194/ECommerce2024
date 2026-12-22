import { useState } from 'react';
import { Navigate, useLocation, useNavigate } from 'react-router-dom';
import { useAdminAuth } from '../../Context/AdminAuthContext';
import { useTheme } from '../../Context/ThemeContext';
import marwarShopLogo from '../../assets/branding/marwar-shop-logo.svg';
import StitchIcon from '../../assets/icons/StitchIcon';
import { Button, Card, CardContent, ErrorAlert, Input, LoadingSpinner } from '../UI';

const getRedirectTarget = (location) => {
  const from = location.state?.from;
  if (!from || !from.pathname || from.pathname === '/login') {
    return '/';
  }
  return `${from.pathname}${from.search || ''}${from.hash || ''}`;
};

const SECURITY_HIGHLIGHTS = [
  {
    icon: 'admin-panel-settings',
    title: 'Role-Based Access Control',
    description: 'Granular permissions across catalog, categories, and staff access.',
  },
  {
    icon: 'settings',
    title: 'Session Security & Revocation',
    description: 'Protected admin sessions with instant sign-out and token invalidation.',
  },
];

const AdminLogin = () => {
  const { isAuthenticated, authLoading, login } = useAdminAuth();
  const { theme, resolvedTheme, setTheme } = useTheme();
  const location = useLocation();
  const navigate = useNavigate();

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState('');

  if (authLoading) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-canvas px-4">
        <LoadingSpinner size="lg" label="Checking admin session..." />
      </div>
    );
  }

  if (isAuthenticated) {
    return <Navigate to={getRedirectTarget(location)} replace />;
  }

  const nextMobileTheme = resolvedTheme === 'dark' ? 'light' : 'dark';

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (submitting) return;

    const trimmedEmail = email.trim();
    if (!trimmedEmail) {
      setErrorMessage('Please enter your work email address.');
      return;
    }
    if (!password || password.trim().length === 0) {
      setErrorMessage('Please enter your password.');
      return;
    }

    setErrorMessage('');
    setSubmitting(true);

    try {
      await login({ email: trimmedEmail, password });
      navigate(getRedirectTarget(location), { replace: true });
    } catch (err) {
      setErrorMessage(err.message || 'Unable to sign in. Please check your credentials.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="flex min-h-screen flex-col lg:flex-row bg-canvas text-text-primary font-sans">
      {/* Desktop Left Dark Navy Brand Panel */}
      <aside className="hidden lg:flex lg:w-[440px] xl:w-[480px] shrink-0 flex-col justify-between bg-sidebar p-10 text-sidebar-text border-r border-sidebar-border">
        <div className="flex items-center gap-3">
          <img
            src={marwarShopLogo}
            alt="Marwar Shop"
            className="h-10 w-10 rounded-lg border border-sidebar-border"
          />
          <div className="leading-tight">
            <span className="block type-title-sm text-sidebar-text">Marwar Shop</span>
            <span className="block type-body-sm text-sidebar-text-muted">
              Commerce Administration
            </span>
          </div>
        </div>

        <div className="space-y-6">
          <span className="inline-flex items-center rounded-full bg-sidebar-active px-3 py-1 type-label-sm text-sidebar-accent">
            Protected Workspace
          </span>

          <div className="space-y-3">
            <h1 className="font-display text-[32px] font-semibold leading-[40px] tracking-[-0.5px] text-sidebar-text">
              Store operations, secured by role.
            </h1>
            <p className="type-body-md text-sidebar-text-secondary leading-relaxed">
              Manage products, three-level categories, and staff permissions from one unified
              console.
            </p>
          </div>

          <div className="border-t border-sidebar-border pt-6 space-y-5">
            {SECURITY_HIGHLIGHTS.map((item) => (
              <div key={item.title} className="flex items-start gap-3.5">
                <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-sidebar-active text-sidebar-accent">
                  <StitchIcon name={item.icon} className="h-[18px] w-[18px]" />
                </span>
                <div className="space-y-0.5">
                  <p className="type-label-lg text-sidebar-text">{item.title}</p>
                  <p className="type-body-sm text-sidebar-text-secondary">{item.description}</p>
                </div>
              </div>
            ))}
          </div>
        </div>

        <div className="flex items-center justify-between type-body-sm text-sidebar-text-muted">
          <span>Marwar Shop Admin</span>
          <span>Role-Protected Access</span>
        </div>
      </aside>

      {/* Mobile Top Dark Navy Brand Header */}
      <header className="lg:hidden bg-sidebar px-5 pt-6 pb-8 text-sidebar-text">
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <img
              src={marwarShopLogo}
              alt="Marwar Shop"
              className="h-9 w-9 rounded-lg border border-sidebar-border"
            />
            <div className="leading-tight">
              <span className="block type-title-sm text-sidebar-text">Marwar Shop</span>
              <span className="block type-label-sm text-sidebar-text-muted">Admin Console</span>
            </div>
          </div>

          <button
            type="button"
            onClick={() => setTheme(nextMobileTheme)}
            aria-label={`Switch to ${nextMobileTheme} theme`}
            className="inline-flex h-9 w-9 items-center justify-center rounded-md border border-sidebar-border bg-sidebar-hover text-sidebar-text cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sidebar-accent"
          >
            <StitchIcon
              name={resolvedTheme === 'dark' ? 'light-mode' : 'dark-mode'}
              className="h-[18px] w-[18px]"
            />
          </button>
        </div>

        <div className="mt-6 space-y-2.5">
          <span className="inline-flex items-center rounded-full bg-sidebar-active px-2.5 py-0.5 type-label-sm text-sidebar-accent">
            Protected Workspace
          </span>
          <h1 className="type-headline-lg text-sidebar-text">Sign in to your store console</h1>
        </div>
      </header>

      {/* Right / Main Form Panel */}
      <main className="flex flex-1 flex-col justify-between px-4 py-6 sm:px-8 lg:px-12">
        {/* Desktop Theme Switcher */}
        <div className="hidden lg:flex justify-end">
          <div
            role="group"
            aria-label="Theme preference"
            className="inline-flex items-center rounded-md border border-border bg-surface-muted p-0.5"
          >
            {[
              { value: 'light', label: 'Light', icon: 'light-mode' },
              { value: 'dark', label: 'Dark', icon: 'dark-mode' },
            ].map((option) => {
              const isSelected = resolvedTheme === option.value || theme === option.value;
              return (
                <button
                  key={option.value}
                  type="button"
                  aria-label={`Switch to ${option.label} theme`}
                  aria-pressed={isSelected}
                  onClick={() => setTheme(option.value)}
                  className={`inline-flex items-center gap-1.5 rounded px-3 py-1.5 type-label-sm transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring ${
                    isSelected
                      ? 'bg-surface text-text-primary shadow-xs'
                      : 'text-text-secondary hover:text-text-primary'
                  }`}
                >
                  <StitchIcon name={option.icon} className="h-[15px] w-[15px]" />
                  <span>{option.label}</span>
                </button>
              );
            })}
          </div>
        </div>

        {/* Centered Sign-in Card */}
        <div className="mx-auto w-full max-w-[420px] py-4 lg:py-8 space-y-5">
          <Card>
            <CardContent className="p-6 sm:p-8 space-y-5">
              <div className="hidden lg:block space-y-1">
                <h2 className="type-headline-lg text-text-primary">Sign in to Admin</h2>
                <p className="type-body-sm text-text-secondary">
                  Enter your staff credentials to access Marwar Shop.
                </p>
              </div>

              <form onSubmit={handleSubmit} className="space-y-4" noValidate>
                {errorMessage && (
                  <ErrorAlert
                    title="Sign in failed"
                    message={errorMessage}
                    onDismiss={() => setErrorMessage('')}
                  />
                )}

                <Input
                  label="Work Email"
                  type="email"
                  name="email"
                  autoComplete="email"
                  placeholder="admin@marwarshop.com"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  disabled={submitting}
                  required
                />

                <div className="relative">
                  <Input
                    label="Password"
                    type={showPassword ? 'text' : 'password'}
                    name="password"
                    autoComplete="current-password"
                    placeholder="Enter your password"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    disabled={submitting}
                    className="pr-11"
                    required
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((prev) => !prev)}
                    disabled={submitting}
                    aria-label={showPassword ? 'Hide password' : 'Show password'}
                    aria-pressed={showPassword}
                    className="absolute right-2 bottom-0 inline-flex h-10 w-8 items-center justify-center rounded text-text-muted hover:text-text-primary transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring cursor-pointer disabled:cursor-not-allowed"
                  >
                    {showPassword ? (
                      <svg
                        viewBox="0 0 24 24"
                        className="h-[18px] w-[18px]"
                        fill="none"
                        stroke="currentColor"
                        strokeWidth="1.6"
                        strokeLinecap="round"
                        strokeLinejoin="round"
                        aria-hidden="true"
                      >
                        <path d="M17.94 17.94A10.94 10.94 0 0 1 12 20c-7 0-11-8-11-8a21.77 21.77 0 0 1 5.06-5.94" />
                        <path d="M9.9 4.24A10.94 10.94 0 0 1 12 4c7 0 11 8 11 8a21.8 21.8 0 0 1-2.16 3.19" />
                        <path d="M14.12 14.12a3 3 0 1 1-4.24-4.24" />
                        <path d="M1 1l22 22" />
                      </svg>
                    ) : (
                      <svg
                        viewBox="0 0 24 24"
                        className="h-[18px] w-[18px]"
                        fill="none"
                        stroke="currentColor"
                        strokeWidth="1.6"
                        strokeLinecap="round"
                        strokeLinejoin="round"
                        aria-hidden="true"
                      >
                        <path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7-10-7-10-7Z" />
                        <circle cx="12" cy="12" r="3" />
                      </svg>
                    )}
                  </button>
                </div>

                <Button
                  type="submit"
                  loading={submitting}
                  disabled={submitting}
                  className="w-full mt-2"
                  size="lg"
                >
                  {submitting ? 'Signing in...' : 'Sign In to Console'}
                </Button>
              </form>
            </CardContent>
          </Card>

          <p className="text-center type-body-sm text-text-secondary">
            Need an account? Contact your Superadmin for access.
          </p>
        </div>

        {/* Footer */}
        <footer className="text-center type-body-sm text-text-muted pt-4">
          © 2026 Marwar Shop. Authorized personnel only.
        </footer>
      </main>
    </div>
  );
};

export default AdminLogin;
