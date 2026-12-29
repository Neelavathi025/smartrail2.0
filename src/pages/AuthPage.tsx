import { FormEvent, useState } from 'react';
import { ArrowLeft, Eye, EyeOff } from 'lucide-react';
import { authService } from '../services/authService';
import { SMARTRAIL_IMAGES } from '../services/config';
import { PageRoute, UserProfile } from '../types/railway';
import { BrandMark } from '../components/ui/BrandMark';
import { SmartImage } from '../components/ui/SmartImage';

interface AuthPageProps {
  onAuthenticated: (user: UserProfile) => void;
  onNavigate: (route: PageRoute) => void;
}

type AuthTab = 'login' | 'register';

export function AuthPage({ onAuthenticated, onNavigate }: AuthPageProps) {
  const [tab, setTab] = useState<AuthTab>('login');
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [formNotice, setFormNotice] = useState('');

  const switchTab = (next: AuthTab) => {
    setTab(next);
    setErrors({});
    setFormNotice('');
  };

  const validate = (): boolean => {
    const nextErrors: Record<string, string> = {};
    const emailPattern = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

    if (tab === 'register' && fullName.trim().length < 2) {
      nextErrors.fullName = 'Please enter your full name.';
    }
    if (!emailPattern.test(email.trim())) {
      nextErrors.email = 'Enter a valid email address.';
    }
    if (password.length < 6) {
      nextErrors.password = 'Password must be at least 6 characters.';
    }
    if (tab === 'register' && confirmPassword !== password) {
      nextErrors.confirmPassword = 'Passwords do not match.';
    }

    setErrors(nextErrors);
    return Object.keys(nextErrors).length === 0;
  };

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    setFormNotice('');
    if (!validate()) return;

    if (tab === 'login') {
      const user = authService.signIn(email, password);
      onAuthenticated(user);
      return;
    }

    const result = authService.register({ fullName, email, password });
    if (result.error) {
      setFormNotice(result.error);
      return;
    }
    if (result.user) {
      onAuthenticated(result.user);
    }
  };

  const handleDemoPassenger = () => {
    const demo = authService.getDemoPassenger();
    const user = authService.signIn(demo.email, 'demo1234', 'passenger');
    onAuthenticated(user);
  };

  const handleDemoAdmin = () => {
    const demo = authService.getDemoAdmin();
    const user = authService.signIn(demo.email, 'admin1234', 'admin');
    onAuthenticated(user);
  };

  return (
    <div className="min-h-screen grid grid-cols-1 lg:grid-cols-12 bg-[#F4F0E6]">
      {/* Visual Side Panel */}
      <div className="hidden lg:flex lg:col-span-5 relative bg-[#102642] text-white flex-col justify-between p-10 overflow-hidden border-r-4 border-[#E5B52B]">
        <div className="absolute inset-0">
          <SmartImage
            src={SMARTRAIL_IMAGES.premiumCabin}
            alt="Indian railway express coach interior"
            className="w-full h-full object-cover opacity-50"
            fallbackTitle="SmartRail 2.0"
          />
          <div className="absolute inset-0 bg-[#102642]/72" />
        </div>

        <div className="relative z-10">
          <button
            type="button"
            onClick={() => onNavigate('home')}
            className="cursor-pointer"
          >
            <BrandMark variant="light" />
          </button>
        </div>

        <div className="relative z-10 space-y-4 max-w-md">
          <span className="inline-block station-sign px-2.5 py-1 text-[11px]">
            Reservation &amp; Operations Desk
          </span>
          <h1 className="font-board text-4xl font-bold uppercase leading-[1.05] text-white tracking-[0.02em]">
            Manage Indian rail bookings, 10-digit PNRs, and live journey alerts.
          </h1>
          <p className="text-sm text-[#EAE4D6] leading-relaxed">
            Authentication operates in local demonstration mode for SmartRail 2.0 and is prepared to connect directly to Firebase Authentication.
          </p>
        </div>

        <div className="relative z-10 pt-4 border-t border-white/20 text-xs text-[#CFC6B4] font-mono">
          SmartRail 2.0 · Academic Demonstration Portal
        </div>
      </div>

      {/* Form Side Panel */}
      <div className="lg:col-span-7 flex flex-col justify-center px-5 sm:px-10 py-10">
        <div className="w-full max-w-md mx-auto">
          <div className="flex items-center justify-between mb-6">
            <button
              type="button"
              onClick={() => onNavigate('home')}
              className="inline-flex items-center gap-1.5 text-sm font-semibold text-[#17365D] hover:text-[#204A7F] transition-colors cursor-pointer"
            >
              <ArrowLeft className="h-4 w-4" />
              <span>Back to Station Home</span>
            </button>
            <div className="lg:hidden">
              <BrandMark variant="dark" />
            </div>
          </div>

          <div className="bg-white rounded-[2px] border-2 border-[#17365D] overflow-hidden">
            {/* Blue Reservation Header Stripe */}
            <div className="bg-[#17365D] border-b-[3px] border-[#E5B52B] px-6 py-4 text-white">
              <p className="font-mono text-[11px] text-[#E5B52B] uppercase tracking-wider">
                Passenger Account Portal
              </p>
              <h2 className="font-board text-2xl font-bold uppercase tracking-[0.03em] mt-0.5">
                {tab === 'login' ? 'Sign In to SmartRail' : 'Create Passenger Profile'}
              </h2>
            </div>

            <div className="p-6 sm:p-7">
              {/* Segmented Tab Switcher */}
              <div
                className="grid grid-cols-2 border border-[#BFB59E] bg-[#EAE4D6] p-1 rounded-[2px] mb-6"
                role="tablist"
                aria-label="Authentication mode"
              >
                <button
                  type="button"
                  role="tab"
                  aria-selected={tab === 'login'}
                  onClick={() => switchTab('login')}
                  className={`py-2 font-board text-sm font-bold uppercase tracking-[0.05em] rounded-[2px] transition-colors cursor-pointer ${
                    tab === 'login'
                      ? 'bg-[#17365D] text-white'
                      : 'text-[#252A30] hover:text-[#17365D]'
                  }`}
                >
                  Sign In
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={tab === 'register'}
                  onClick={() => switchTab('register')}
                  className={`py-2 font-board text-sm font-bold uppercase tracking-[0.05em] rounded-[2px] transition-colors cursor-pointer ${
                    tab === 'register'
                      ? 'bg-[#17365D] text-white'
                      : 'text-[#252A30] hover:text-[#17365D]'
                  }`}
                >
                  Create Account
                </button>
              </div>

              <p className="text-sm text-[#4F5863] mb-5">
                {tab === 'login'
                  ? 'Access your upcoming journeys, PNR enquiry slips, and stop alerts.'
                  : 'Register to reserve seats and save your Indian rail booking history.'}
              </p>

              <form onSubmit={handleSubmit} noValidate className="space-y-4">
                {tab === 'register' && (
                  <div>
                    <label
                      htmlFor="auth-fullname"
                      className="block font-board text-xs font-bold uppercase tracking-[0.06em] text-[#17365D] mb-1"
                    >
                      Full Name
                    </label>
                    <input
                      id="auth-fullname"
                      type="text"
                      value={fullName}
                      onChange={(e) => setFullName(e.target.value)}
                      placeholder="Ananya Nair"
                      className="w-full h-11 px-3.5 rounded-[2px] border border-[#BFB59E] bg-[#F9F7F2] text-sm text-[#252A30] focus:bg-white focus:border-[#17365D]"
                    />
                    {errors.fullName && (
                      <p className="mt-1 text-xs font-medium text-[#9B2C2C]">{errors.fullName}</p>
                    )}
                  </div>
                )}

                <div>
                  <label
                    htmlFor="auth-email"
                    className="block font-board text-xs font-bold uppercase tracking-[0.06em] text-[#17365D] mb-1"
                  >
                    Email Address
                  </label>
                  <input
                    id="auth-email"
                    type="email"
                    autoComplete="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="name@example.com"
                    className="w-full h-11 px-3.5 rounded-[2px] border border-[#BFB59E] bg-[#F9F7F2] text-sm text-[#252A30] focus:bg-white focus:border-[#17365D]"
                  />
                  {errors.email && (
                    <p className="mt-1 text-xs font-medium text-[#9B2C2C]">{errors.email}</p>
                  )}
                </div>

                <div>
                  <label
                    htmlFor="auth-password"
                    className="block font-board text-xs font-bold uppercase tracking-[0.06em] text-[#17365D] mb-1"
                  >
                    Password
                  </label>
                  <div className="relative">
                    <input
                      id="auth-password"
                      type={showPassword ? 'text' : 'password'}
                      autoComplete={tab === 'login' ? 'current-password' : 'new-password'}
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder="At least 6 characters"
                      className="w-full h-11 pl-3.5 pr-10 rounded-[2px] border border-[#BFB59E] bg-[#F9F7F2] text-sm text-[#252A30] focus:bg-white focus:border-[#17365D]"
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword((prev) => !prev)}
                      aria-label={showPassword ? 'Hide password' : 'Show password'}
                      className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-[#4F5863] hover:text-[#17365D] cursor-pointer"
                    >
                      {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                    </button>
                  </div>
                  {errors.password && (
                    <p className="mt-1 text-xs font-medium text-[#9B2C2C]">{errors.password}</p>
                  )}
                </div>

                {tab === 'register' && (
                  <div>
                    <label
                      htmlFor="auth-confirm-password"
                      className="block font-board text-xs font-bold uppercase tracking-[0.06em] text-[#17365D] mb-1"
                    >
                      Confirm Password
                    </label>
                    <input
                      id="auth-confirm-password"
                      type={showPassword ? 'text' : 'password'}
                      autoComplete="new-password"
                      value={confirmPassword}
                      onChange={(e) => setConfirmPassword(e.target.value)}
                      placeholder="Re-enter password"
                      className="w-full h-11 px-3.5 rounded-[2px] border border-[#BFB59E] bg-[#F9F7F2] text-sm text-[#252A30] focus:bg-white focus:border-[#17365D]"
                    />
                    {errors.confirmPassword && (
                      <p className="mt-1 text-xs font-medium text-[#9B2C2C]">
                        {errors.confirmPassword}
                      </p>
                    )}
                  </div>
                )}

                {formNotice && (
                  <p
                    className="text-xs font-medium text-[#9B2C2C] bg-[#FBEAEA] border border-[#9B2C2C] rounded-[2px] px-3 py-2"
                    role="alert"
                  >
                    {formNotice}
                  </p>
                )}

                <button
                  type="submit"
                  className="w-full h-11 rounded-[2px] bg-[#26734D] hover:bg-[#1C573A] text-white font-board text-sm font-bold uppercase tracking-[0.06em] transition-colors cursor-pointer"
                >
                  {tab === 'login' ? 'Sign In to SmartRail' : 'Create Account'}
                </button>
              </form>

              {/* Quick Preview Access */}
              <div className="mt-6 pt-5 border-t border-dashed border-[#BFB59E]">
                <p className="font-mono text-[11px] uppercase tracking-wider text-[#4F5863] mb-3">
                  Quick Preview Access
                </p>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  <button
                    type="button"
                    onClick={handleDemoPassenger}
                    className="py-2.5 px-3 rounded-[2px] border border-[#17365D] bg-[#F9F7F2] hover:bg-[#FCF4D9] font-board text-xs font-bold uppercase tracking-[0.05em] text-[#17365D] transition-colors cursor-pointer"
                  >
                    Passenger Demo
                  </button>
                  <button
                    type="button"
                    onClick={handleDemoAdmin}
                    className="py-2.5 px-3 rounded-[2px] border border-[#17365D] bg-[#F9F7F2] hover:bg-[#FCF4D9] font-board text-xs font-bold uppercase tracking-[0.05em] text-[#17365D] transition-colors cursor-pointer"
                  >
                    Admin Console Demo
                  </button>
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
