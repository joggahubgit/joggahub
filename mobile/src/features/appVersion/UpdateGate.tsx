// "Atualize o app": quando o número de build desta instalação é menor que o
// mínimo gravado em public.app_min_version (por plataforma), o app mostra esta
// tela em vez de abrir. Serve para quando uma versão antiga deixa de funcionar
// com o servidor. Sem internet ou com erro na leitura, o app abre normalmente.
import { useCallback, useEffect, useState, type ReactNode } from 'react';
import { AppState, Linking, Platform, Pressable, View } from 'react-native';
import * as Application from 'expo-application';
import { Download } from 'lucide-react-native';
import { Text } from '@/components/ui/Text';
import { supabase } from '@/lib/supabase';
import palette from '../../../tailwind.palette';

interface MinVersion { min_build: number; store_url: string | null; message: string | null }

/** Número de build nativo desta instalação; null no Expo Go, na web e em desenvolvimento. */
function installedBuild(): number | null {
  if (__DEV__ || Platform.OS === 'web') return null;
  const n = Number(Application.nativeBuildVersion);
  return Number.isFinite(n) && n > 0 ? n : null;
}

export function UpdateGate({ children }: { children: ReactNode }) {
  const [required, setRequired] = useState<MinVersion | null>(null);

  const check = useCallback(async () => {
    const build = installedBuild();
    if (build === null) return;
    const { data, error } = await supabase
      .from('app_min_version')
      .select('min_build, store_url, message')
      .eq('platform', Platform.OS)
      .maybeSingle();
    if (error || !data) return; // sem dado, não bloqueia
    setRequired(build < data.min_build ? data : null);
  }, []);

  useEffect(() => {
    check();
    const sub = AppState.addEventListener('change', s => { if (s === 'active') check(); });
    return () => sub.remove();
  }, [check]);

  if (!required) return <>{children}</>;

  return (
    <View className="flex-1 bg-gray-50 items-center justify-center px-8">
      <View className="w-16 h-16 rounded-2xl bg-violet-100 items-center justify-center mb-5">
        <Download size={30} color={palette.violet['600']} />
      </View>
      <Text className="text-xl font-bold text-gray-900 text-center mb-2">Atualize o JoggaHub</Text>
      <Text className="text-sm text-gray-600 text-center mb-6">
        {required.message || 'Esta versão do app não funciona mais. Baixe a versão nova na loja para continuar.'}
      </Text>
      {!!required.store_url && (
        <Pressable
          onPress={() => Linking.openURL(required.store_url!).catch(() => {})}
          accessibilityRole="button"
          className="w-full bg-violet-600 py-3 rounded-xl items-center active:bg-violet-700"
        >
          <Text className="text-white font-semibold text-base">Atualizar agora</Text>
        </Pressable>
      )}
    </View>
  );
}
