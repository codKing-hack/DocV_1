// Authentication page component with OTP support
import React, { useState, useEffect } from 'react';
import { useAppContext } from '../../context/AppContext';
import { authService } from '../../services/api';
import { User } from '../../types';

interface OTPServiceStatus {
  otpServiceReady: boolean;
  needsSetup: boolean;
  needsGmailAuth?: boolean;
}

const AuthenticationPage: React.FC = () => {
  const { dispatch } = useAppContext();
  const [activeTab, setActiveTab] = useState<'signin' | 'signup'>('signin');
  const [currentStep, setCurrentStep] = useState<'credentials' | 'otp'>('credentials');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [otpEmail, setOtpEmail] = useState<string>('');
  const [otpServiceStatus, setOtpServiceStatus] = useState<OTPServiceStatus | null>(null);

  // Check OTP service status on component mount
  useEffect(() => {
    checkOTPServiceStatus();
  }, []);

  const checkOTPServiceStatus = async () => {
    try {
      const status = await authService.getOTPStatus();
      setOtpServiceStatus(status);
    } catch (error) {
      console.error('Failed to check OTP service status:', error);
    }
  };

  const handleSignupRequest = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setLoading(true);
    setError(null);

    const formData = new FormData(e.currentTarget);
    const userData = {
      fullName: formData.get('fullName') as string,
      email: formData.get('email') as string,
      phone: formData.get('phone') as string,
      password: formData.get('password') as string,
    };

    try {
      // Try OTP-based signup first
      if (otpServiceStatus?.otpServiceReady) {
        const response = await authService.requestSignupOTP(userData);
        setOtpEmail(userData.email);
        setCurrentStep('otp');
        setError(null);
      } else {
        // Fallback to legacy signup
        const response = await authService.signup(userData);
        if (response.user) {
          dispatch({ type: 'SET_USER', payload: response.user });
          dispatch({ type: 'SET_CURRENT_VIEW', payload: 'home' });
        } else {
          // Auto-switch to signin after successful signup
          setActiveTab('signin');
          setError(null);
        }
      }
    } catch (error: any) {
      if (error.message && error.message.includes('OTP service not available')) {
        setError('Email verification service is not ready. Please contact administrator.');
      } else {
        setError(error.message || 'Failed to create account');
      }
    } finally {
      setLoading(false);
    }
  };

  const handleSigninRequest = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setLoading(true);
    setError(null);

    const formData = new FormData(e.currentTarget);
    const credentials = {
      email: formData.get('email') as string,
      password: formData.get('password') as string,
    };

    try {
      // Try OTP-based signin first
      if (otpServiceStatus?.otpServiceReady) {
        const response = await authService.requestSigninOTP(credentials);
        setOtpEmail(credentials.email);
        setCurrentStep('otp');
        setError(null);
      } else {
        // Fallback to legacy signin
        const response = await authService.signin(credentials) as { user?: User };
        if (response.user) {
          dispatch({ type: 'SET_USER', payload: response.user });
          dispatch({ type: 'SET_CURRENT_VIEW', payload: 'home' });
        }
      }
    } catch (error: any) {
      if (error.message && error.message.includes('OTP service not available')) {
        setError('Email verification service is not ready. Please contact administrator.');
      } else {
        setError(error.message || 'Failed to sign in');
      }
    } finally {
      setLoading(false);
    }
  };

  const handleOTPVerification = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setLoading(true);
    setError(null);

    const formData = new FormData(e.currentTarget);
    const otp = formData.get('otp') as string;

    try {
      let response;
      if (activeTab === 'signup') {
        response = await authService.verifySignupOTP({ email: otpEmail, otp });
      } else {
        response = await authService.verifySigninOTP({ email: otpEmail, otp });
      }

      if (response.user) {
        dispatch({ type: 'SET_USER', payload: response.user });
        dispatch({ type: 'SET_CURRENT_VIEW', payload: 'home' });
      }
    } catch (error: any) {
      setError(error.message || 'OTP verification failed');
    } finally {
      setLoading(false);
    }
  };

  const goBack = () => {
    if (currentStep === 'otp') {
      setCurrentStep('credentials');
      setOtpEmail('');
      setError(null);
    } else {
      dispatch({ type: 'SET_CURRENT_VIEW', payload: 'guest' });
    }
  };

  const resendOTP = async () => {
    setLoading(true);
    setError(null);

    try {
      // For resend, we need to go back to credentials step
      setCurrentStep('credentials');
      setError('Please submit the form again to resend the verification code.');
    } catch (error: any) {
      setError(error.message || 'Failed to resend OTP');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen flex items-center justify-center p-4 bg-brand-50 relative overflow-hidden">
      <div className="absolute inset-0 bg-grid-slate-200/50 [mask-image:linear-gradient(0deg,white,rgba(255,255,255,0.6))]"></div>

      <div className="bg-white w-full max-w-md rounded-2xl shadow-xl overflow-hidden relative z-10 animate-fade-in border border-slate-100">
        {/* Header */}
        <div className="bg-brand-900 p-8 text-center relative overflow-hidden">
          <div className="relative z-10">
            <h2 className="text-3xl font-display font-bold text-white mb-2">
              {currentStep === 'otp' ? '🔐 Verify Email' : 'Welcome Back'}
            </h2>
            <p className="text-brand-200 text-sm">
              {currentStep === 'otp' 
                ? 'Enter the verification code sent to your email'
                : 'Access your personal document portal'
              }
            </p>
          </div>
          <div className="absolute top-0 left-0 w-full h-full bg-brand-800 opacity-50 bg-[radial-gradient(ellipse_at_top,_var(--tw-gradient-stops))] from-brand-700 via-brand-900 to-transparent"></div>
        </div>

        <div className="p-8">
          {/* OTP Service Status Warning */}
          {otpServiceStatus && !otpServiceStatus.otpServiceReady && (
            <div className="mb-6 p-3 bg-yellow-50 border border-yellow-200 rounded-lg text-yellow-800 text-sm">
              <div className="flex items-center gap-2">
                <svg className="w-4 h-4" fill="currentColor" viewBox="0 0 20 20">
                  <path fillRule="evenodd" d="M8.257 3.099c.765-1.36 2.722-1.36 3.486 0l5.58 9.92c.75 1.334-.213 2.98-1.742 2.98H4.42c-1.53 0-2.493-1.646-1.743-2.98l5.58-9.92zM11 13a1 1 0 11-2 0 1 1 0 012 0zm-1-8a1 1 0 00-1 1v3a1 1 0 002 0V6a1 1 0 00-1-1z" clipRule="evenodd" />
                </svg>
                <span className="font-medium">Email verification service is being set up</span>
              </div>
            </div>
          )}

          {/* Tabs - Only show if on credentials step */}
          {currentStep === 'credentials' && (
            <div className="flex bg-slate-100 p-1 rounded-xl mb-8">
              <button
                onClick={() => setActiveTab('signin')}
                className={`flex-1 py-2.5 text-sm font-semibold rounded-lg transition-all ${
                  activeTab === 'signin'
                    ? 'bg-white text-brand-900 shadow-sm'
                    : 'text-slate-500 hover:text-brand-700'
                }`}
              >
                Sign In
              </button>
              <button
                onClick={() => setActiveTab('signup')}
                className={`flex-1 py-2.5 text-sm font-semibold rounded-lg transition-all ${
                  activeTab === 'signup'
                    ? 'bg-white text-brand-900 shadow-sm'
                    : 'text-slate-500 hover:text-brand-700'
                }`}
              >
                Sign Up
              </button>
            </div>
          )}

          {/* Error Message */}
          {error && (
            <div className="mb-6 p-3 bg-red-50 border border-red-200 rounded-lg text-red-700 text-sm">
              {error}
            </div>
          )}

          {/* OTP Verification Step */}
          {currentStep === 'otp' && (
            <div className="space-y-6">
              <div className="text-center">
                <div className="w-16 h-16 bg-brand-100 rounded-full flex items-center justify-center mx-auto mb-4">
                  <svg className="w-8 h-8 text-brand-600" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M3 8l7.89 4.26a2 2 0 002.22 0L21 8M5 19h14a2 2 0 002-2V7a2 2 0 00-2-2H5a2 2 0 00-2 2v10a2 2 0 002 2z"></path>
                  </svg>
                </div>
                <p className="text-sm text-slate-600 mb-2">
                  We sent a 6-digit verification code to:
                </p>
                <p className="font-semibold text-brand-900">{otpEmail}</p>
              </div>

              <form onSubmit={handleOTPVerification} className="space-y-5">
                <div>
                  <label className="block text-xs font-semibold text-slate-500 uppercase tracking-wider mb-2">
                    Verification Code
                  </label>
                  <input
                    type="text"
                    name="otp"
                    maxLength={6}
                    className="w-full px-4 py-3 bg-slate-50 border border-slate-200 rounded-xl focus:ring-2 focus:ring-brand-500 focus:border-transparent outline-none transition-all text-center text-2xl font-mono tracking-widest"
                    placeholder="000000"
                    required
                  />
                  <p className="text-xs text-slate-500 mt-2">
                    Code expires in 5 minutes
                  </p>
                </div>
                <button
                  type="submit"
                  disabled={loading}
                  className="w-full bg-brand-600 hover:bg-brand-700 text-white font-bold py-3.5 rounded-xl shadow-lg shadow-brand-500/30 transition-all transform active:scale-95 disabled:opacity-50"
                >
                  {loading ? 'Verifying...' : 'Verify Code'}
                </button>
              </form>

              <div className="text-center">
                <button
                  onClick={resendOTP}
                  disabled={loading}
                  className="text-sm text-brand-600 hover:text-brand-700 font-medium disabled:opacity-50"
                >
                  Didn't receive the code? Go back to resend
                </button>
              </div>
            </div>
          )}

          {/* Credentials Step */}
          {currentStep === 'credentials' && (
            <>
              {/* Sign In Form */}
              {activeTab === 'signin' && (
                <form onSubmit={handleSigninRequest} className="space-y-5">
                  <div>
                    <label className="block text-xs font-semibold text-slate-500 uppercase tracking-wider mb-2">
                      Email Address
                    </label>
                    <input
                      type="email"
                      name="email"
                      className="w-full px-4 py-3 bg-slate-50 border border-slate-200 rounded-xl focus:ring-2 focus:ring-brand-500 focus:border-transparent outline-none transition-all"
                      placeholder="name@example.com"
                      required
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-500 uppercase tracking-wider mb-2">
                      Password
                    </label>
                    <input
                      type="password"
                      name="password"
                      className="w-full px-4 py-3 bg-slate-50 border border-slate-200 rounded-xl focus:ring-2 focus:ring-brand-500 focus:border-transparent outline-none transition-all"
                      placeholder="••••••••"
                      required
                    />
                  </div>
                  <button
                    type="submit"
                    disabled={loading}
                    className="w-full bg-brand-600 hover:bg-brand-700 text-white font-bold py-3.5 rounded-xl shadow-lg shadow-brand-500/30 transition-all transform active:scale-95 disabled:opacity-50"
                  >
                    {loading ? 'Processing...' : (otpServiceStatus?.otpServiceReady ? 'Send Verification Code' : 'Sign In')}
                  </button>
                </form>
              )}

              {/* Sign Up Form */}
              {activeTab === 'signup' && (
                <form onSubmit={handleSignupRequest} className="space-y-5">
                  <div>
                    <label className="block text-xs font-semibold text-slate-500 uppercase tracking-wider mb-2">
                      Full Name
                    </label>
                    <input
                      type="text"
                      name="fullName"
                      className="w-full px-4 py-3 bg-slate-50 border border-slate-200 rounded-xl focus:ring-2 focus:ring-brand-500 focus:border-transparent outline-none transition-all"
                      placeholder="John Doe"
                      required
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-500 uppercase tracking-wider mb-2">
                      Email Address
                    </label>
                    <input
                      type="email"
                      name="email"
                      className="w-full px-4 py-3 bg-slate-50 border border-slate-200 rounded-xl focus:ring-2 focus:ring-brand-500 focus:border-transparent outline-none transition-all"
                      placeholder="name@example.com"
                      required
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-500 uppercase tracking-wider mb-2">
                      Phone
                    </label>
                    <input
                      type="tel"
                      name="phone"
                      className="w-full px-4 py-3 bg-slate-50 border border-slate-200 rounded-xl focus:ring-2 focus:ring-brand-500 focus:border-transparent outline-none transition-all"
                      placeholder="+1 234..."
                      required
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-500 uppercase tracking-wider mb-2">
                      Password
                    </label>
                    <input
                      type="password"
                      name="password"
                      className="w-full px-4 py-3 bg-slate-50 border border-slate-200 rounded-xl focus:ring-2 focus:ring-brand-500 focus:border-transparent outline-none transition-all"
                      placeholder="Create a strong password"
                      required
                    />
                  </div>
                  <button
                    type="submit"
                    disabled={loading}
                    className="w-full bg-brand-600 hover:bg-brand-700 text-white font-bold py-3.5 rounded-xl shadow-lg shadow-brand-500/30 transition-all transform active:scale-95 disabled:opacity-50"
                  >
                    {loading ? 'Processing...' : (otpServiceStatus?.otpServiceReady ? 'Send Verification Code' : 'Create Account')}
                  </button>
                </form>
              )}
            </>
          )}
        </div>

        <div className="bg-slate-50 p-4 text-center border-t border-slate-100">
          <button
            onClick={goBack}
            className="text-sm text-slate-500 hover:text-brand-600 font-medium flex items-center justify-center gap-1 transition-colors"
          >
            <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M10 19l-7-7m0 0l7-7m-7 7h18"></path>
            </svg>
            {currentStep === 'otp' ? 'Back to Login' : 'Back to Home'}
          </button>
        </div>
      </div>
    </div>
  );
};

export default AuthenticationPage;