import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { ArrowLeft, Mail, Loader2, CheckCircle, Eye, EyeOff } from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { supabase } from '@/lib/supabase';
import { authErrorMessage } from '@/app/lib/authErrors';
import { clearLoginExpired, loginExpired } from '@/lib/sessionGuard';

export default function Auth() {
  const navigate = useNavigate();
  const { signIn, signUp, signInWithGoogle } = useAuth();
  const [showEmailForm, setShowEmailForm] = useState(false);
  const [isSignUp, setIsSignUp] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [expired] = useState(loginExpired);
  useEffect(clearLoginExpired, []);
  const [formData, setFormData] = useState({ name: '', email: '', password: '' });
  const [pendingConfirmation, setPendingConfirmation] = useState(false);
  const [resent, setResent] = useState(false);
  // Password recovery: email with a link to /reset-password.
  const [forgot, setForgot] = useState(false);
  const [resetSent, setResetSent] = useState(false);

  async function handleForgotSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError('');
    setLoading(true);
    const { error: resetErr } = await supabase.auth.resetPasswordForEmail(formData.email.trim(), {
      redirectTo: `${window.location.origin}/reset-password`,
    });
    setLoading(false);
    // Always show the same message, so the form does not reveal which emails have accounts.
    if (resetErr && resetErr.status === 429) {
      setError('Muitas tentativas. Aguarde alguns minutos e tente de novo.');
      return;
    }
    setResetSent(true);
  }

  const handleEmailSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setLoading(true);
    try {
      if (isSignUp) {
        const { needsConfirmation } = await signUp(formData.email, formData.password, formData.name);
        if (needsConfirmation) {
          setPendingConfirmation(true);
        } else {
          navigate('/onboarding');
        }
      } else {
        await signIn(formData.email, formData.password);
        navigate('/home');
      }
    } catch (err: any) {
      setError(authErrorMessage(err));
    } finally {
      setLoading(false);
    }
  };

  async function handleResend() {
    setResent(false);
    await supabase.auth.resend({
      type: 'signup',
      email: formData.email,
      options: { emailRedirectTo: `${window.location.origin}/auth/callback` },
    });
    setResent(true);
  }

  // One step at a time: sign up → log in → options → landing page
  function goBack() {
    setError('');
    if (isSignUp) setIsSignUp(false);
    else if (showEmailForm) setShowEmailForm(false);
    else navigate('/');
  }

  // ── Email confirmation pending ───────────────────────────────────────────
  if (pendingConfirmation) {
    return (
      <div className="min-h-screen bg-white flex flex-col items-center justify-center px-6 py-12">
        <div className="w-20 h-20 bg-violet-100 rounded-full flex items-center justify-center mb-6">
          <Mail className="w-10 h-10 text-violet-600" />
        </div>
        <h1 className="text-2xl font-bold text-gray-900 text-center mb-2">Verifique seu email</h1>
        <p className="text-gray-500 text-center mb-1">
          Enviamos um link de confirmação para
        </p>
        <p className="font-semibold text-gray-900 text-center mb-6">{formData.email}</p>
        <p className="text-gray-500 text-sm text-center mb-8">
          Clique no link do email para ativar sua conta e começar a jogar.
          Se não encontrar, verifique a pasta de spam.
        </p>

        {resent ? (
          <div className="flex items-center gap-2 text-green-600 text-sm mb-6">
            <CheckCircle className="w-4 h-4" />
            Email reenviado!
          </div>
        ) : (
          <button
            onClick={handleResend}
            className="text-violet-600 font-semibold text-sm mb-6 hover:underline"
          >
            Reenviar email
          </button>
        )}

        <button
          onClick={() => { setPendingConfirmation(false); setIsSignUp(false); setResent(false); }}
          className="text-gray-500 text-sm hover:underline"
        >
          Voltar para o login
        </button>
      </div>
    );
  }

  // ── Forgot password ──────────────────────────────────────────────────────
  if (forgot) {
    return (
      <div className="min-h-screen bg-white">
        <div className="bg-violet-600 text-white px-6 py-4">
          <button onClick={() => { setForgot(false); setResetSent(false); setError(''); }} className="flex items-center gap-2">
            <ArrowLeft className="w-5 h-5" />
            <span>Voltar</span>
          </button>
        </div>
        <div className="px-6 py-8">
          {resetSent ? (
            <div className="flex flex-col items-center text-center">
              <div className="w-20 h-20 bg-violet-100 rounded-full flex items-center justify-center mb-6">
                <Mail className="w-10 h-10 text-violet-600" />
              </div>
              <h1 className="text-2xl font-bold text-gray-900 mb-2">Verifique seu email</h1>
              <p className="text-gray-500 mb-1">Se existir uma conta com</p>
              <p className="font-semibold text-gray-900 mb-4">{formData.email}</p>
              <p className="text-gray-500 text-sm mb-8">
                você vai receber um link para criar uma nova senha. Se não encontrar, verifique a pasta de spam.
              </p>
              <button
                onClick={() => { setForgot(false); setResetSent(false); }}
                className="text-violet-600 font-semibold text-sm hover:underline"
              >
                Voltar para o login
              </button>
            </div>
          ) : (
            <form onSubmit={handleForgotSubmit} className="space-y-4">
              <div className="mb-4">
                <h1 className="text-2xl font-bold text-gray-900">Esqueceu a senha?</h1>
                <p className="text-gray-600 mt-2">Digite seu email e enviaremos um link para criar uma nova senha.</p>
              </div>
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-2">Email</label>
                <input
                  type="email"
                  required
                  value={formData.email}
                  onChange={(e) => setFormData({ ...formData, email: e.target.value })}
                  className="w-full px-4 py-3 border-2 border-gray-200 rounded-xl focus:border-violet-600 focus:outline-none"
                  placeholder="seu@email.com"
                />
              </div>
              {error && (
                <div className="bg-red-50 border border-red-200 rounded-xl px-4 py-3 text-sm text-red-700">{error}</div>
              )}
              <button
                type="submit"
                disabled={loading}
                className="w-full bg-violet-600 text-white py-4 rounded-xl font-semibold hover:bg-violet-700 transition-colors disabled:opacity-60 flex items-center justify-center gap-2"
              >
                {loading && <Loader2 className="w-5 h-5 animate-spin" />}
                Enviar link
              </button>
            </form>
          )}
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-white">
      {/* Header */}
      <div className="bg-violet-600 text-white px-6 py-4">
        <button onClick={goBack} className="flex items-center gap-2">
          <ArrowLeft className="w-5 h-5" />
          <span>Voltar</span>
        </button>
      </div>

      <div className="px-6 py-8">
        {/* Logo */}
        <div className="text-center mb-8">
          <div className="inline-block bg-violet-100 rounded-full p-4 mb-4">
            <img src="/logo.png" alt="JoggaHub" className="w-10 h-10 object-contain" />
          </div>
          <h1 className="text-2xl font-bold text-gray-900">
            {showEmailForm && isSignUp ? 'Crie sua conta' : 'Bem-vindo ao JoggaHub'}
          </h1>
          <p className="text-gray-600 mt-2">
            {!showEmailForm ? 'Entre ou crie sua conta' : isSignUp ? 'Preencha seus dados para começar' : 'Entre na sua conta'}
          </p>
        </div>

        {expired && (
          <p role="alert" className="mb-4 bg-amber-50 border border-amber-200 text-amber-800 rounded-xl px-4 py-3 text-sm">
            Seu login expirou. Entre de novo para continuar.
          </p>
        )}

        {!showEmailForm ? (
          <div className="space-y-4">
            {/* Google Login */}
            <button
              onClick={async () => { try { await signInWithGoogle(); } catch (e: any) { setError(authErrorMessage(e)); } }}
              className="w-full bg-white border-2 border-gray-200 py-4 rounded-xl font-semibold text-gray-700 flex items-center justify-center gap-3 hover:bg-gray-50 transition-colors"
            >
              <svg width="20" height="20" viewBox="0 0 20 20">
                <path fill="#4285F4" d="M19.6 10.2c0-.7-.1-1.4-.2-2H10v3.8h5.4c-.2 1.2-1 2.2-2 2.9v2.5h3.2c1.9-1.7 3-4.3 3-7.2z"/>
                <path fill="#34A853" d="M10 20c2.7 0 4.9-.9 6.6-2.4l-3.2-2.5c-.9.6-2 .9-3.4.9-2.6 0-4.8-1.8-5.6-4.1H1.1v2.6C2.8 17.8 6.1 20 10 20z"/>
                <path fill="#FBBC04" d="M4.4 12c-.2-.6-.3-1.3-.3-2s.1-1.4.3-2V5.4H1.1C.4 6.8 0 8.4 0 10s.4 3.2 1.1 4.6l3.3-2.6z"/>
                <path fill="#EA4335" d="M10 4c1.4 0 2.7.5 3.7 1.5l2.8-2.8C14.9 1.1 12.7 0 10 0 6.1 0 2.8 2.2 1.1 5.4l3.3 2.6C5.2 5.8 7.4 4 10 4z"/>
              </svg>
              Continuar com Google
            </button>

            {/* Email Login */}
            <button
              onClick={() => setShowEmailForm(true)}
              className="w-full bg-violet-600 text-white py-4 rounded-xl font-semibold flex items-center justify-center gap-3 hover:bg-violet-700 transition-colors"
            >
              <Mail className="w-5 h-5" />
              Continuar com Email
            </button>

            <div className="text-center text-sm text-gray-500 mt-6">
              Ao continuar, você concorda com nossos <br />
              <a href="/terms" className="text-violet-600 underline">Termos de Uso</a> e{' '}
              <a href="/privacy" className="text-violet-600 underline">Política de Privacidade</a>
            </div>
          </div>
        ) : (
          <form onSubmit={handleEmailSubmit} className="space-y-4">
            {isSignUp && (
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-2">Nome completo</label>
                <input
                  type="text"
                  autoComplete="name"
                  required
                  value={formData.name}
                  onChange={(e) => setFormData({ ...formData, name: e.target.value })}
                  className="w-full px-4 py-3 border-2 border-gray-200 rounded-xl focus:border-violet-600 focus:outline-none"
                  placeholder="João Silva"
                />
              </div>
            )}

            <div>
              <label className="block text-sm font-medium text-gray-700 mb-2">Email</label>
              <input
                type="email"
                autoComplete="email"
                required
                value={formData.email}
                onChange={(e) => setFormData({ ...formData, email: e.target.value })}
                className="w-full px-4 py-3 border-2 border-gray-200 rounded-xl focus:border-violet-600 focus:outline-none"
                placeholder="seu@email.com"
              />
            </div>

            <div>
              <label className="block text-sm font-medium text-gray-700 mb-2">Senha</label>
              <div className="relative">
                <input
                  type={showPassword ? 'text' : 'password'}
                  autoComplete={isSignUp ? 'new-password' : 'current-password'}
                  required
                  minLength={isSignUp ? 8 : 6}
                  value={formData.password}
                  onChange={(e) => setFormData({ ...formData, password: e.target.value })}
                  className="w-full pl-4 pr-12 py-3 border-2 border-gray-200 rounded-xl focus:border-violet-600 focus:outline-none"
                  placeholder="••••••••"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword(v => !v)}
                  aria-label={showPassword ? 'Esconder senha' : 'Mostrar senha'}
                  className="absolute inset-y-0 right-0 px-4 text-gray-400 hover:text-gray-600"
                >
                  {showPassword ? <EyeOff className="w-5 h-5" /> : <Eye className="w-5 h-5" />}
                </button>
              </div>
              {isSignUp && <p className="mt-2 text-xs text-gray-500">Use pelo menos 8 caracteres</p>}
              {!isSignUp && (
                <button
                  type="button"
                  onClick={() => { setForgot(true); setError(''); }}
                  className="mt-2 text-sm text-violet-600 font-semibold hover:underline"
                >
                  Esqueci minha senha
                </button>
              )}
            </div>

            {error && (
              <div className="bg-red-50 border border-red-200 rounded-xl px-4 py-3 text-sm text-red-700">
                {error}
              </div>
            )}

            <button
              type="submit"
              disabled={loading}
              className="w-full bg-violet-600 text-white py-4 rounded-xl font-semibold hover:bg-violet-700 transition-colors disabled:opacity-60 flex items-center justify-center gap-2"
            >
              {loading && <Loader2 className="w-5 h-5 animate-spin" />}
              {isSignUp ? 'Criar conta' : 'Entrar'}
            </button>

            {isSignUp && (
              <p className="text-center text-xs text-gray-500">
                Ao criar a conta, você concorda com nossos{' '}
                <a href="/terms" className="text-violet-600 underline">Termos de Uso</a> e{' '}
                <a href="/privacy" className="text-violet-600 underline">Política de Privacidade</a>
              </p>
            )}

            <p className="text-center text-sm text-gray-600">
              {isSignUp ? 'Já tem uma conta?' : 'Ainda não tem conta?'}{' '}
              <button
                type="button"
                onClick={() => { setIsSignUp(v => !v); setError(''); }}
                className="text-sm text-violet-600 font-semibold hover:underline py-2"
              >
                {isSignUp ? 'Entrar' : 'Cadastre-se'}
              </button>
            </p>
          </form>
        )}
      </div>
    </div>
  );
}
