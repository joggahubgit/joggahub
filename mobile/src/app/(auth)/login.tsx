// Port of src/app/components/Auth.tsx (web), email form stage.
// With SOCIAL_LOGIN_ENABLED it starts on the web's first stage (Google / email),
// plus Apple on iPhone (App Store 4.8); without it, straight on the email form.
import { useRef, useState } from 'react';
import { ActivityIndicator, KeyboardAvoidingView, Platform, Pressable, ScrollView, TextInput, View, type TextInputInstance } from 'react-native';
import { router } from 'expo-router';
import { Image } from 'expo-image';
import * as AppleAuthentication from 'expo-apple-authentication';
import Svg, { Path } from 'react-native-svg';
import { SafeAreaView } from 'react-native-safe-area-context';
import { ArrowLeft, CheckCircle, Eye, EyeOff, Mail } from 'lucide-react-native';
import { Text } from '@/components/ui/Text';
import { useAuth } from '@/features/auth/AuthProvider';
import { signInWithApple, signInWithGoogle } from '@/features/auth/social';
import { SOCIAL_LOGIN_ENABLED } from '@/lib/features';
import { authErrorMessage } from '@/lib/shared';
import { supabase } from '@/lib/supabase';
import { getEnv } from '@/lib/env';
import palette from '../../../tailwind.palette';

function Field(props: React.ComponentProps<typeof TextInput> & { label: string; inputRef?: React.Ref<TextInputInstance> }) {
  const { label, inputRef, secureTextEntry, ...rest } = props;
  const [focused, setFocused] = useState(false);
  const [visible, setVisible] = useState(false);
  return (
    <View>
      <Text className="text-sm font-medium text-gray-700 mb-2">{label}</Text>
      <View>
        <TextInput
          ref={inputRef}
          accessibilityLabel={label}
          placeholderTextColor={palette.gray['400']}
          onFocus={() => setFocused(true)}
          onBlur={() => setFocused(false)}
          className={`w-full ${secureTextEntry ? 'pl-4 pr-12' : 'px-4'} py-3 border-2 rounded-xl text-base text-gray-900 ${focused ? 'border-violet-600' : 'border-gray-200'}`}
          style={{ fontFamily: 'Inter_400Regular' }}
          {...rest}
          secureTextEntry={secureTextEntry && !visible}
        />
        {secureTextEntry && (
          <Pressable
            onPress={() => setVisible(v => !v)}
            accessibilityRole="button"
            accessibilityLabel={visible ? 'Esconder senha' : 'Mostrar senha'}
            className="absolute right-0 top-0 bottom-0 px-4 justify-center"
          >
            {visible ? <EyeOff size={20} color={palette.gray['400']} /> : <Eye size={20} color={palette.gray['400']} />}
          </Pressable>
        )}
      </View>
    </View>
  );
}

function LegalLine({ signUp }: { signUp: boolean }) {
  return (
    <View className="items-center mt-6">
      <Text className="text-center text-sm text-gray-500">{signUp ? 'Ao criar a conta, você concorda com nossos' : 'Ao continuar, você concorda com nossos'}</Text>
      <Text className="text-center text-sm text-gray-500">
        <Text className="text-sm text-violet-600 underline" onPress={() => router.push('/terms')}>
          Termos de Uso
        </Text>{' '}
        e{' '}
        <Text className="text-sm text-violet-600 underline" onPress={() => router.push('/privacy')}>
          Política de Privacidade
        </Text>
      </Text>
    </View>
  );
}

export default function Login() {
  const { signIn, signUp } = useAuth();
  const [showEmailForm, setShowEmailForm] = useState(!SOCIAL_LOGIN_ENABLED);
  const [isSignUp, setIsSignUp] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [form, setForm] = useState({ name: '', email: '', password: '' });
  const [pendingConfirmation, setPendingConfirmation] = useState(false);
  const [resent, setResent] = useState(false);
  // Password recovery (same as the web): the email link opens the site's
  // /reset-password page, then the user signs in here with the new password.
  const [forgot, setForgot] = useState(false);
  const [resetSent, setResetSent] = useState(false);
  const emailRef = useRef<TextInputInstance>(null);
  const passwordRef = useRef<TextInputInstance>(null);

  async function submit() {
    if (loading) return;
    // Same constraints as the web form: 8+ characters for new accounts; login
    // still accepts the old 6-character minimum (existing passwords).
    const minLen = isSignUp ? 8 : 6;
    if ((isSignUp && !form.name.trim()) || !form.email.trim() || form.password.length < minLen) {
      setError(form.password && form.password.length < minLen ? `A senha precisa ter pelo menos ${minLen} caracteres.` : 'Preencha todos os campos.');
      return;
    }
    setError('');
    setLoading(true);
    try {
      if (isSignUp) {
        const { needsConfirmation } = await signUp(form.email, form.password, form.name);
        if (needsConfirmation) setPendingConfirmation(true);
      } else {
        await signIn(form.email, form.password);
      }
      // On success the root guard switches to the signed-in app.
    } catch (e) {
      setError(authErrorMessage(e));
    } finally {
      setLoading(false);
    }
  }

  async function social(signInWith: () => Promise<boolean>) {
    if (loading) return;
    setError('');
    setLoading(true);
    try {
      await signInWith();
    } catch (e) {
      setError(authErrorMessage(e));
    } finally {
      setLoading(false);
    }
  }

  const goBack = () => {
    if (forgot) return leaveForgot();
    if (isSignUp) return leaveSignUp();
    if (SOCIAL_LOGIN_ENABLED && showEmailForm) { setShowEmailForm(false); setError(''); return; }
    if (router.canGoBack()) router.back();
    else router.replace('/welcome');
  };

  async function resend() {
    setResent(false);
    await supabase.auth.resend({
      type: 'signup',
      email: form.email.trim(),
      options: { emailRedirectTo: `${getEnv().webUrl}/auth/callback` },
    });
    setResent(true);
  }

  async function sendReset() {
    if (loading) return;
    if (!form.email.trim()) return setError('Digite seu email.');
    setError('');
    setLoading(true);
    const { error: resetErr } = await supabase.auth.resetPasswordForEmail(form.email.trim(), {
      redirectTo: `${getEnv().webUrl}/reset-password`,
    });
    setLoading(false);
    // Same message whether or not the email has an account.
    if (resetErr && resetErr.status === 429) return setError('Muitas tentativas. Aguarde alguns minutos e tente de novo.');
    setResetSent(true);
  }

  const leaveForgot = () => {
    setForgot(false);
    setResetSent(false);
    setError('');
  };

  const leaveSignUp = () => {
    setIsSignUp(false);
    setError('');
  };

  if (pendingConfirmation) {
    return (
      <SafeAreaView className="flex-1 bg-white">
        <View className="flex-1 bg-white items-center justify-center px-6 py-12">
          <View className="w-20 h-20 bg-violet-100 rounded-full items-center justify-center mb-6">
            <Mail size={40} color={palette.violet['600']} />
          </View>
          <Text className="text-2xl font-bold text-gray-900 text-center mb-2">Verifique seu email</Text>
          <Text className="text-base text-gray-500 text-center mb-1">Enviamos um link de confirmação para</Text>
          <Text className="text-base font-semibold text-gray-900 text-center mb-6">{form.email}</Text>
          <Text className="text-gray-500 text-sm text-center mb-8">
            Clique no link do email para ativar sua conta e começar a jogar. Se não encontrar, verifique a pasta de spam.
          </Text>
          {resent ? (
            <View className="flex-row items-center gap-2 mb-6">
              <CheckCircle size={16} color={palette.green['600']} />
              <Text className="text-green-600 text-sm">Email reenviado!</Text>
            </View>
          ) : (
            <Pressable onPress={resend} hitSlop={10} className="mb-6">
              <Text className="text-violet-600 font-semibold text-sm">Reenviar email</Text>
            </Pressable>
          )}
          <Pressable
            hitSlop={10}
            onPress={() => {
              setPendingConfirmation(false);
              setIsSignUp(false);
              setResent(false);
            }}
          >
            <Text className="text-gray-500 text-sm">Voltar para o login</Text>
          </Pressable>
        </View>
      </SafeAreaView>
    );
  }

  return (
    <View className="flex-1 bg-white">
      <SafeAreaView edges={['top']} className="bg-violet-600">
        <View className="bg-violet-600 px-6 py-4">
          <Pressable
            onPress={goBack}
            className="flex-row items-center gap-2 self-start"
            accessibilityRole="button"
            hitSlop={10}
          >
            <ArrowLeft size={20} color="#ffffff" />
            <Text className="text-white text-base font-medium">Voltar</Text>
          </Pressable>
        </View>
      </SafeAreaView>

      <KeyboardAvoidingView className="flex-1" behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <ScrollView keyboardShouldPersistTaps="handled" contentContainerClassName="px-6 py-8">
          {forgot ? (
            resetSent ? (
              <View className="items-center">
                <View className="w-20 h-20 bg-violet-100 rounded-full items-center justify-center mb-6">
                  <Mail size={40} color={palette.violet['600']} />
                </View>
                <Text className="text-2xl font-bold text-gray-900 text-center mb-2">Verifique seu email</Text>
                <Text className="text-base text-gray-500 text-center mb-1">Se existir uma conta com</Text>
                <Text className="text-base font-semibold text-gray-900 text-center mb-4">{form.email}</Text>
                <Text className="text-gray-500 text-sm text-center mb-8">
                  você vai receber um link para criar uma nova senha. Depois volte aqui e entre com a nova senha. Se não encontrar,
                  verifique a pasta de spam.
                </Text>
                <Pressable onPress={leaveForgot} hitSlop={10}>
                  <Text className="text-violet-600 font-semibold text-sm">Voltar para o login</Text>
                </Pressable>
              </View>
            ) : (
              <View className="gap-4">
                <View className="mb-4">
                  <Text className="text-2xl font-bold text-gray-900">Esqueceu a senha?</Text>
                  <Text className="text-base text-gray-600 mt-2">Digite seu email e enviaremos um link para criar uma nova senha.</Text>
                </View>
                <Field
                  label="Email"
                  value={form.email}
                  onChangeText={email => setForm(f => ({ ...f, email }))}
                  placeholder="seu@email.com"
                  autoCapitalize="none"
                  autoComplete="email"
                  keyboardType="email-address"
                  textContentType="emailAddress"
                  returnKeyType="send"
                  onSubmitEditing={sendReset}
                />
                {!!error && (
                  <View className="bg-red-50 border border-red-200 rounded-xl px-4 py-3" accessibilityLiveRegion="assertive">
                    <Text className="text-sm text-red-700">{error}</Text>
                  </View>
                )}
                <Pressable
                  onPress={sendReset}
                  disabled={loading}
                  accessibilityRole="button"
                  className={`w-full bg-violet-600 py-4 rounded-xl flex-row items-center justify-center gap-2 active:bg-violet-700 ${loading ? 'opacity-60' : ''}`}
                >
                  {loading && <ActivityIndicator color="#ffffff" />}
                  <Text className="text-white font-semibold text-base">Enviar link</Text>
                </Pressable>
              </View>
            )
          ) : (
            <>
          <View className="items-center mb-8">
            <View className="bg-violet-100 rounded-full p-4 mb-4">
              <Image source={require('../../../assets/logo.png')} style={{ width: 40, height: 40 }} contentFit="contain" />
            </View>
            <Text className="text-2xl font-bold text-gray-900">{showEmailForm && isSignUp ? 'Crie sua conta' : 'Bem-vindo ao JoggaHub'}</Text>
            <Text className="text-base text-gray-600 mt-2">{!showEmailForm ? 'Entre ou crie sua conta' : isSignUp ? 'Preencha seus dados para começar' : 'Entre na sua conta'}</Text>
          </View>

          {!showEmailForm ? (
            <View className="gap-4">
              <Pressable onPress={() => social(signInWithGoogle)} disabled={loading} accessibilityRole="button"
                className={`w-full bg-white border-2 border-gray-200 py-4 rounded-xl flex-row items-center justify-center gap-3 active:bg-gray-50 ${loading ? 'opacity-60' : ''}`}>
                <Svg width={20} height={20} viewBox="0 0 20 20">
                  <Path fill="#4285F4" d="M19.6 10.2c0-.7-.1-1.4-.2-2H10v3.8h5.4c-.2 1.2-1 2.2-2 2.9v2.5h3.2c1.9-1.7 3-4.3 3-7.2z" />
                  <Path fill="#34A853" d="M10 20c2.7 0 4.9-.9 6.6-2.4l-3.2-2.5c-.9.6-2 .9-3.4.9-2.6 0-4.8-1.8-5.6-4.1H1.1v2.6C2.8 17.8 6.1 20 10 20z" />
                  <Path fill="#FBBC04" d="M4.4 12c-.2-.6-.3-1.3-.3-2s.1-1.4.3-2V5.4H1.1C.4 6.8 0 8.4 0 10s.4 3.2 1.1 4.6l3.3-2.6z" />
                  <Path fill="#EA4335" d="M10 4c1.4 0 2.7.5 3.7 1.5l2.8-2.8C14.9 1.1 12.7 0 10 0 6.1 0 2.8 2.2 1.1 5.4l3.3 2.6C5.2 5.8 7.4 4 10 4z" />
                </Svg>
                <Text className="text-gray-700 font-semibold text-base">Continuar com Google</Text>
              </Pressable>
              {Platform.OS === 'ios' && (
                <AppleAuthentication.AppleAuthenticationButton
                  buttonType={AppleAuthentication.AppleAuthenticationButtonType.CONTINUE}
                  buttonStyle={AppleAuthentication.AppleAuthenticationButtonStyle.BLACK}
                  cornerRadius={12}
                  style={{ width: '100%', height: 56 }}
                  onPress={() => { social(signInWithApple); }}
                />
              )}
              <Pressable onPress={() => { setShowEmailForm(true); setError(''); }} accessibilityRole="button"
                className="w-full bg-violet-600 py-4 rounded-xl flex-row items-center justify-center gap-3 active:bg-violet-700">
                <Mail size={20} color="#ffffff" />
                <Text className="text-white font-semibold text-base">Continuar com Email</Text>
              </Pressable>
              {!!error && (
                <View className="bg-red-50 border border-red-200 rounded-xl px-4 py-3" accessibilityLiveRegion="assertive">
                  <Text className="text-sm text-red-700">{error}</Text>
                </View>
              )}
              <LegalLine signUp={false} />
            </View>
          ) : (
          <View className="gap-4">
            {isSignUp && (
              <Field
                label="Nome completo"
                value={form.name}
                onChangeText={name => setForm(f => ({ ...f, name }))}
                placeholder="João Silva"
                autoComplete="name"
                textContentType="name"
                returnKeyType="next"
                onSubmitEditing={() => emailRef.current?.focus()}
              />
            )}
            <Field
              label="Email"
              inputRef={emailRef}
              value={form.email}
              onChangeText={email => setForm(f => ({ ...f, email }))}
              placeholder="seu@email.com"
              autoCapitalize="none"
              autoComplete="email"
              keyboardType="email-address"
              textContentType="emailAddress"
              returnKeyType="next"
              onSubmitEditing={() => passwordRef.current?.focus()}
            />
            <Field
              label="Senha"
              inputRef={passwordRef}
              value={form.password}
              onChangeText={password => setForm(f => ({ ...f, password }))}
              placeholder="••••••••"
              secureTextEntry
              autoComplete={isSignUp ? 'new-password' : 'current-password'}
              textContentType={isSignUp ? 'newPassword' : 'password'}
              returnKeyType="go"
              onSubmitEditing={submit}
            />
            {isSignUp && <Text className="text-xs text-gray-500 -mt-2">Use pelo menos 8 caracteres</Text>}
            {!isSignUp && (
              <Pressable
                onPress={() => {
                  setForgot(true);
                  setError('');
                }}
                accessibilityRole="button"
                hitSlop={8}
                className="self-start -mt-2"
              >
                <Text className="text-sm text-violet-600 font-semibold">Esqueci minha senha</Text>
              </Pressable>
            )}

            {!!error && (
              <View className="bg-red-50 border border-red-200 rounded-xl px-4 py-3" accessibilityLiveRegion="assertive">
                <Text className="text-sm text-red-700">{error}</Text>
              </View>
            )}

            <Pressable
              onPress={submit}
              disabled={loading}
              accessibilityRole="button"
              accessibilityState={{ disabled: loading, busy: loading }}
              className={`w-full bg-violet-600 py-4 rounded-xl flex-row items-center justify-center gap-2 active:bg-violet-700 ${loading ? 'opacity-60' : ''}`}
            >
              {loading && <ActivityIndicator color="#ffffff" />}
              <Text className="text-white font-semibold text-base">{isSignUp ? 'Criar conta' : 'Entrar'}</Text>
            </Pressable>

            <View className="flex-row items-center justify-center gap-1">
              <Text className="text-sm text-gray-600">{isSignUp ? 'Já tem uma conta?' : 'Ainda não tem conta?'}</Text>
              <Pressable
                onPress={() => {
                  setIsSignUp(v => !v);
                  setError('');
                }}
                accessibilityRole="button"
                hitSlop={12}
              >
                <Text className="text-sm text-violet-600 font-semibold">{isSignUp ? 'Entrar' : 'Cadastre-se'}</Text>
              </Pressable>
            </View>

            <LegalLine signUp={isSignUp} />
          </View>
          )}
            </>
          )}
        </ScrollView>
      </KeyboardAvoidingView>
    </View>
  );
}
