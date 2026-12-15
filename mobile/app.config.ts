import type { ExpoConfig } from 'expo/config';
import { withEntitlementsPlist, type ConfigPlugin } from 'expo/config-plugins';

const appEnv = process.env.EXPO_PUBLIC_APP_ENV ?? 'development';
const isProd = appEnv === 'production';
const socialLogin = process.env.EXPO_PUBLIC_SOCIAL_LOGIN === 'true';

// expo-apple-authentication adds the "Sign in with Apple" entitlement just by
// being installed, and a build fails if its provisioning profile lacks that
// capability. While social login is off, remove it again.
const withoutAppleSignIn: ConfigPlugin = cfg => withEntitlementsPlist(cfg, c => {
  delete c.modResults['com.apple.developer.applesignin'];
  return c;
});

// Permanent store identifier (cannot change after the first publish).
const BUNDLE_ID = 'br.com.joggahub.app';

const config: ExpoConfig = {
  name: isProd ? 'JoggaHub' : `JoggaHub (${appEnv})`,
  slug: 'joggahub',
  scheme: 'joggahub',
  version: '1.0.0',
  orientation: 'portrait',
  icon: './assets/icon.png',
  userInterfaceStyle: 'light',
  // Atualização pelo ar (EAS Update): mudanças só de JS/telas chegam sem passar
  // pela loja. "fingerprint" garante que uma atualização só vai para instalações
  // com o mesmo código nativo; mudou algo nativo, precisa de versão nova na loja.
  runtimeVersion: { policy: 'fingerprint' },
  updates: { url: 'https://u.expo.dev/5db4ca1a-c43c-4036-aeef-7b384ce42550' },
  ios: {
    // Separate IDs let dev and prod builds live side by side on one device.
    bundleIdentifier: isProd ? BUNDLE_ID : `${BUNDLE_ID}.${appEnv}`,
    supportsTablet: false,
    // Só pede a permissão "Entrar com a Apple" nos builds com o login social ligado.
    usesAppleSignIn: socialLogin,
    infoPlist: {
      // Only standard HTTPS/TLS: skips the export-compliance question on every upload.
      ITSAppUsesNonExemptEncryption: false,
    },
  },
  android: {
    package: isProd ? BUNDLE_ID : `${BUNDLE_ID}.${appEnv}`,
    adaptiveIcon: {
      backgroundColor: '#7C3AED',
      foregroundImage: './assets/android-icon-foreground.png',
      backgroundImage: './assets/android-icon-background.png',
      monochromeImage: './assets/android-icon-monochrome.png',
    },
    predictiveBackGestureEnabled: false,
    // The image picker would otherwise add microphone/camera permissions we never use.
    blockedPermissions: ['android.permission.RECORD_AUDIO', 'android.permission.CAMERA'],
  },
  plugins: [
    'expo-router',
    'expo-secure-store',
    'expo-web-browser',
    'expo-font',
    // Permission prompts (pt-BR). Only asked when the user taps the related button.
    ['expo-image-picker', { photosPermission: 'O JoggaHub usa suas fotos para você escolher a foto do seu perfil.', cameraPermission: false, microphonePermission: false }],
    ['expo-location', { locationWhenInUsePermission: 'O JoggaHub usa sua localização para mostrar primeiro os jogos e clubes mais perto de você e para preencher sua cidade no perfil.' }],
    ['expo-splash-screen', { image: './assets/splash-icon.png', backgroundColor: '#7C3AED', imageWidth: 160 }],
  ],
  experiments: { typedRoutes: true },
  owner: 'aronsouto',
  // EAS (Expo build service) project — not a secret.
  extra: { eas: { projectId: '5db4ca1a-c43c-4036-aeef-7b384ce42550' } },
};

export default socialLogin ? config : withoutAppleSignIn(config);
