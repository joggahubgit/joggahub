// Port of src/app/components/Home.tsx (web).
import { useRef, useState } from 'react';
import {
  Animated,
  Platform,
  Pressable,
  RefreshControl,
  ScrollView,
  View,
  type NativeScrollEvent,
  type NativeSyntheticEvent,
  type ScrollViewInstance,
} from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { Image } from 'expo-image';
import { LinearGradient } from 'expo-linear-gradient';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useQuery } from '@tanstack/react-query';
import { Bell, Calendar, GraduationCap, LocateFixed, MapPin, Menu, Search, Trophy, Users, X, Zap } from 'lucide-react-native';
import { Text } from '@/components/ui/Text';
import { GameTypeTag } from '@/components/GameType';
import { DateTile, SportStrip } from '@/components/SportTag';
import { OpenGameCard } from '@/components/OpenGameCard';
import { useAuth } from '@/features/auth/AuthProvider';
import { fetchOpenGames, fetchUpcomingGames, type UpcomingGame } from '@/features/games/api';
import { fetchUnreadCount, fetchUpcomingBookings, fetchVenueCards, type UpcomingBooking } from '@/features/home/api';
import { usePlayerPlace } from '@/features/home/usePlayerPlace';
import { distanceLabel, formatBRL, sortForPlayer, wallTime } from '@/lib/shared';
import { useRealtimeRefetch } from '@/lib/useRealtimeRefetch';
import { PendingResultBanner } from '@/features/results/PendingResultBanner';
import { fetchUpcomingClasses } from '@/features/classes/api';
import { UpcomingClassCard } from '@/features/classes/components';
import { fetchOpenDayUses } from '@/features/dayuse/api';
import { DayUseListCard } from '@/features/dayuse/components';
import { fetchHomeMemberships } from '@/features/memberships/api';
import { HomeMembershipCard } from '@/features/memberships/HomeMembershipCard';
import { CLASSES_ENABLED } from '@/lib/features';
import palette from '../../../../tailwind.palette';


function BookingCard({ b }: { b: UpcomingBooking }) {
  const isPaid = b.paymentStatus === 'paid';
  return (
    <Pressable onPress={() => router.push('/my-bookings')} className="w-72 bg-white rounded-2xl border border-gray-200 overflow-hidden">
      <SportStrip sport={b.sport} right={
        <View className={`px-2 py-1 rounded-full ${isPaid ? 'bg-green-100' : 'bg-amber-100'}`}>
          <Text className={`text-[11px] font-bold ${isPaid ? 'text-green-700' : 'text-amber-700'}`}>{isPaid ? 'Pago' : 'Pendente'}</Text>
        </View>
      } />
      <View className="p-4 gap-3">
        <View className="flex-row gap-3">
          <DateTile iso={b.startTime} />
          <View className="flex-1">
            <Text className="font-bold text-gray-900 text-base" numberOfLines={1}>{b.venueName}</Text>
            <Text className="text-sm text-gray-500" numberOfLines={1}>{b.courtName}</Text>
            <Text className="mt-1 text-sm text-gray-600">
              {wallTime(b.startTime)}
              {b.endTime ? ` – ${wallTime(b.endTime)}` : ''}
            </Text>
          </View>
        </View>
        <View className="flex-row items-center justify-between pt-1 border-t border-gray-100">
          <View className="flex-row items-center gap-1.5">
            <Calendar size={16} color={palette.violet['500']} />
            <Text className="text-xs text-gray-500">Reserva de quadra</Text>
          </View>
          <Text className="text-sm font-bold text-violet-600">{formatBRL(b.totalPrice)}</Text>
        </View>
      </View>
    </Pressable>
  );
}

function UpcomingGameCard({ g }: { g: UpcomingGame }) {
  const isFull = g.currentPlayers >= g.maxPlayers;
  const isPendingPayment = g.statusKind === 'pending_payment';
  const isConfirmed = (isFull || g.statusKind === 'confirmed') && !isPendingPayment;
  const spotsLeft = g.maxPlayers - g.currentPlayers;
  const badge = isPendingPayment
    ? { label: 'Pagamento pendente', bg: 'bg-amber-100', fg: 'text-amber-700' }
    : isConfirmed
      ? { label: 'Confirmada', bg: 'bg-green-100', fg: 'text-green-700' }
      : { label: 'Aguardando', bg: 'bg-amber-100', fg: 'text-amber-700' };

  return (
    <Pressable
      onPress={() => router.push({ pathname: '/game/[id]', params: { id: g.id } })}
      className="w-72 bg-white rounded-2xl border border-gray-200 overflow-hidden"
    >
      <SportStrip sport={g.sport} right={
        <View className={`px-2 py-1 rounded-full ${badge.bg}`}>
          <Text className={`text-[11px] font-bold ${badge.fg}`}>{badge.label}</Text>
        </View>
      } />
      <View className="p-4">
      <View className="flex-row gap-3 mb-3">
        <DateTile iso={g.scheduledAt} />
        <View className="flex-1">
          <Text className="font-bold text-gray-900 text-base" numberOfLines={1}>{g.venueName}</Text>
          <Text className="text-sm text-gray-500" numberOfLines={1}>{g.courtName}</Text>
          <View className="mt-1 flex-row flex-wrap items-center gap-x-2 gap-y-1">
            <Text className="text-sm text-gray-600">
              {wallTime(g.scheduledAt)}
              {g.endAt ? ` – ${wallTime(g.endAt)}` : ''}
            </Text>
            <GameTypeTag gameType={g.gameType} />
          </View>
        </View>
      </View>

      <View className="flex-row items-center justify-between mb-2">
        <View className="flex-row items-center gap-2">
          <Users size={16} color={palette.gray['400']} />
          <Text className="text-sm font-semibold text-gray-900">
            {g.currentPlayers}/{g.maxPlayers}
          </Text>
          <Text className="text-sm text-gray-500">jogadores</Text>
        </View>
        {spotsLeft > 0 ? (
          <View className="px-2.5 py-1 bg-green-100 rounded-full">
            <Text className="text-green-700 text-xs font-bold">
              {spotsLeft} {spotsLeft === 1 ? 'vaga' : 'vagas'}
            </Text>
          </View>
        ) : (
          <View className="px-2.5 py-1 bg-red-100 rounded-full">
            <Text className="text-red-600 text-xs font-bold">Completo</Text>
          </View>
        )}
      </View>

      <View className="flex-row gap-1">
        {Array.from({ length: g.maxPlayers }).map((_, i) => (
          <View
            key={i}
            className={`flex-1 h-1.5 rounded-full ${i < g.currentPlayers ? (isFull ? 'bg-green-500' : 'bg-violet-600') : 'bg-gray-200'}`}
          />
        ))}
      </View>
      </View>
    </Pressable>
  );
}

function ExploreCard({
  title,
  subtitle,
  iconBg,
  icon,
  soon,
  onPress,
}: {
  title: string;
  subtitle: string;
  iconBg: string;
  icon: React.ReactNode;
  soon?: boolean;
  onPress: () => void;
}) {
  return (
    <Pressable onPress={onPress} className="bg-white rounded-xl p-4 border-2 border-gray-200 min-w-[160px] active:border-violet-600">
      {soon && (
        <View className="absolute top-2 right-2 bg-amber-100 px-2 py-0.5 rounded-full">
          <Text className="text-amber-700 text-[11px] font-semibold">Em breve</Text>
        </View>
      )}
      <View className={`${iconBg} rounded-full p-3 self-start mb-3`}>{icon}</View>
      <Text className="font-semibold text-gray-900 text-base">{title}</Text>
      <Text className="text-sm text-gray-600">{subtitle}</Text>
    </Pressable>
  );
}

const IS_IOS = Platform.OS === 'ios';

// Rounded bottom + soft violet shadow of the purple header (web: rounded-b-3xl shadow-lg)
const headerBottom = {
  borderBottomLeftRadius: 24,
  borderBottomRightRadius: 24,
  shadowColor: palette.violet['900'],
  shadowOpacity: 0.2,
  shadowRadius: 10,
  shadowOffset: { width: 0, height: 4 },
  elevation: 6,
};

export default function Home() {
  const { profile, session } = useAuth();
  const userId = session!.user.id; // guaranteed by the (app) guard
  const firstName = profile?.name?.split(' ')[0] ?? 'Jogador';
  // Shown once right after the first onboarding, like the web's location.state.firstLogin.
  const { firstLogin } = useLocalSearchParams<{ firstLogin?: string }>();
  const [showWelcome, setShowWelcome] = useState(firstLogin === '1');

  const upcoming = useQuery({ queryKey: ['upcomingGames', userId], queryFn: () => fetchUpcomingGames(userId) });
  const bookings = useQuery({ queryKey: ['upcomingBookings', userId], queryFn: () => fetchUpcomingBookings(userId) });
  const classes = useQuery({ queryKey: ['upcomingClasses', userId], queryFn: () => fetchUpcomingClasses(userId), enabled: CLASSES_ENABLED });
  const open = useQuery({ queryKey: ['openGames', 'home'], queryFn: () => fetchOpenGames(30) });
  const dayUses = useQuery({ queryKey: ['dayUses'], queryFn: () => fetchOpenDayUses(), enabled: CLASSES_ENABLED });
  const memberships = useQuery({ queryKey: ['homeMemberships', userId], queryFn: () => fetchHomeMemberships(userId) });
  const venues = useQuery({ queryKey: ['venueCards'], queryFn: fetchVenueCards });
  const unread = useQuery({ queryKey: ['unread', userId], queryFn: () => fetchUnreadCount(userId) });

  const { place, ready: placeReady, canAsk, askLocation } = usePlayerPlace(userId, profile?.location ?? '');

  // Same realtime subscriptions as the web Home.
  useRealtimeRefetch(`home-${userId}`, ['games', 'bookings', 'notifications'], () => {
    upcoming.refetch();
    bookings.refetch();
    unread.refetch();
  });

  const refreshing = upcoming.isRefetching || bookings.isRefetching || open.isRefetching || venues.isRefetching;
  const refresh = () => {
    upcoming.refetch();
    bookings.refetch();
    if (CLASSES_ENABLED) { classes.refetch(); dayUses.refetch(); }
    memberships.refetch();
    open.refetch();
    venues.refetch();
    unread.refetch();
  };

  // Sugestões: primeiro os clubes onde já jogou, depois os mais perto; em empate, a data
  const suggestedGames = sortForPlayer([
    ...(dayUses.data ?? []).map(d => ({ ...d, at: d.startsAt, key: `du_${d.id}`, node: (km: string) => <DayUseListCard d={d} compact distance={km} /> })),
    ...(open.data ?? []).map(g => ({ ...g, at: g.scheduledAt, key: `g_${g.id}`, node: (km: string) => <OpenGameCard game={g} distance={km} /> })),
  ].sort((a, b) => a.at.substring(0, 19).localeCompare(b.at.substring(0, 19))), place).slice(0, 10);
  const suggestedVenues = sortForPlayer(venues.data ?? [], place);

  const upcomingGames = upcoming.data ?? [];
  const upcomingBookings = bookings.data ?? [];
  const upcomingClasses = classes.data ?? [];

  // Reservas, partidas e aulas juntas: o evento mais próximo primeiro (igual ao site)
  const upcomingCards = [
    ...upcomingClasses.map(c => ({ at: c.startsAt, node: <UpcomingClassCard key={`c_${c.classId}`} item={c} /> })),
    ...upcomingBookings.map(b => ({ at: b.startTime, node: <BookingCard key={`b_${b.id}`} b={b} /> })),
    ...upcomingGames.map(g => ({ at: g.scheduledAt, node: <UpcomingGameCard key={`g_${g.id}`} g={g} /> })),
  ].sort((a, b) => a.at.substring(0, 19).localeCompare(b.at.substring(0, 19)));

  // Once the search bar has scrolled under the fixed row, the row gets the
  // rounded bottom and shadow that the search block has at the top
  const [headerCollapsed, setHeaderCollapsed] = useState(false);

  // Search bar height (measured; 72 = pb-6 + p-3 + one text line) and how far it
  // has slid up. iOS scroll offsets start at -searchH because of the content inset.
  const [searchH, setSearchH] = useState(72);
  const scrollRef = useRef<ScrollViewInstance>(null);
  const scrollY = useRef(new Animated.Value(IS_IOS ? -72 : 0)).current;
  const searchShift = scrollY.interpolate({
    inputRange: IS_IOS ? [-searchH, 0] : [0, searchH],
    outputRange: [0, -searchH],
    extrapolate: 'clamp',
  });

  return (
    <View className="flex-1 bg-gray-50">
      {/* Header — the top row stays fixed (outside the ScrollView); the search bar scrolls away */}
      <SafeAreaView edges={['top']} className="bg-violet-600" style={[{ zIndex: 10 }, headerCollapsed && headerBottom]}>
        <View className="bg-violet-600 px-6 pt-6 pb-4">
          <View className="flex-row items-center justify-between">
            <View className="flex-row items-center gap-3">
              <Image source={require('../../../../assets/logo.png')} style={{ width: 32, height: 32 }} contentFit="contain" tintColor="#ffffff" />
              <View>
                <Text className="text-sm text-violet-100">Olá,</Text>
                <Text className="text-xl font-bold text-white">{firstName}</Text>
              </View>
            </View>
            <View className="flex-row items-center gap-2">
              <Pressable
                onPress={() => router.push('/notifications')}
                accessibilityRole="button"
                accessibilityLabel={unread.data ? `Notificações, ${unread.data} não lidas` : 'Notificações'}
                className="bg-white/20 rounded-full p-2"
              >
                <Bell size={24} color="#ffffff" />
                {!!unread.data && <View className="absolute top-1 right-1 w-2 h-2 bg-red-500 rounded-full" />}
              </Pressable>
              <Pressable onPress={() => router.push('/menu')} accessibilityRole="button" accessibilityLabel="Menu" className="bg-white/20 rounded-full p-2">
                <Menu size={24} color="#ffffff" />
              </Pressable>
            </View>
          </View>
        </View>
      </SafeAreaView>

      <View className="flex-1">
      {/* The list starts below the search bar (iOS: content inset; Android: padding), so
          pulling down to refresh moves only the list — the spinner shows between the
          search bar and the content, and the search bar never stretches down. */}
      <Animated.ScrollView
        ref={scrollRef}
        className="flex-1"
        contentInset={IS_IOS ? { top: searchH } : undefined}
        contentOffset={IS_IOS ? { x: 0, y: -searchH } : undefined}
        scrollIndicatorInsets={{ top: searchH }}
        contentContainerStyle={{ paddingBottom: 24, paddingTop: IS_IOS ? 0 : searchH }}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={refresh} tintColor={palette.violet['600']} progressViewOffset={searchH} />}
        scrollEventThrottle={16}
        onScroll={Animated.event([{ nativeEvent: { contentOffset: { y: scrollY } } }], {
          useNativeDriver: true,
          listener: (e: NativeSyntheticEvent<NativeScrollEvent>) => {
            const collapsed = e.nativeEvent.contentOffset.y + (IS_IOS ? searchH : 0) > 64;
            if (collapsed !== headerCollapsed) setHeaderCollapsed(collapsed);
          },
        })}
      >

        {/* Result waiting for this player's confirmation */}
        <PendingResultBanner userId={userId} />

        {/* Welcome banner — only after the first onboarding */}
        {showWelcome && (
          <LinearGradient
            colors={[palette.amber['400'], palette.orange['400']]}
            start={{ x: 0, y: 0 }}
            end={{ x: 1, y: 0 }}
            style={{ marginHorizontal: 24, marginTop: 20, borderRadius: 16, padding: 16, flexDirection: 'row', alignItems: 'center', gap: 12 }}
          >
            <View className="bg-white/20 rounded-full p-2">
              <Zap size={20} color="#ffffff" />
            </View>
            <View className="flex-1">
              <Text className="font-bold text-white text-sm">Bem-vindo, {firstName}!</Text>
              <Text className="text-xs text-white/80">Perfil criado com sucesso. Bora jogar!</Text>
            </View>
            <Pressable onPress={() => setShowWelcome(false)} accessibilityLabel="Fechar" hitSlop={10}>
              <X size={16} color="rgba(255,255,255,0.7)" />
            </Pressable>
          </LinearGradient>
        )}

        <HomeMembershipCard data={memberships.data} />

        {/* Próximas partidas + reservas */}
        {upcomingCards.length > 0 && (
          <View className="pt-6">
            <Text className="text-lg font-semibold text-gray-900 mb-3 px-6">Próximas partidas</Text>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerClassName="gap-3 px-6 pb-2">
              {upcomingCards.map(c => c.node)}
            </ScrollView>
          </View>
        )}

        {/* Explorar */}
        <View className="py-6">
          <Text className="text-lg font-semibold text-gray-900 mb-4 px-6">Explorar</Text>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerClassName="gap-3 px-6 pb-2">
            <ExploreCard
              title="Encontrar"
              subtitle="Quadras"
              iconBg="bg-violet-100"
              icon={<MapPin size={24} color={palette.violet['600']} />}
              onPress={() => router.push('/courts')}
            />
            <ExploreCard
              title="Aulas"
              subtitle="Aprenda"
              iconBg="bg-purple-100"
              icon={<GraduationCap size={24} color={palette.purple['600']} />}
              soon={!CLASSES_ENABLED}
              onPress={() => (CLASSES_ENABLED ? router.push('/aulas') : router.push({ pathname: '/coming-soon', params: { title: 'Aulas' } }))}
            />
            <ExploreCard
              title="Competições"
              subtitle="Participe"
              iconBg="bg-yellow-100"
              icon={<Trophy size={24} color={palette.yellow['600']} />}
              soon
              onPress={() => router.push({ pathname: '/coming-soon', params: { title: 'Competições' } })}
            />
            <ExploreCard
              title="Encontre"
              subtitle="uma partida"
              iconBg="bg-green-100"
              icon={<Users size={24} color={palette.green['600']} />}
              onPress={() => router.push('/games')}
            />
          </ScrollView>
        </View>

        {/* Jogos abertos */}
        <View className="py-4">
          <View className="flex-row items-center justify-between mb-4 px-6">
            <Text className="text-lg font-semibold text-gray-900">Jogos abertos</Text>
            <Pressable onPress={() => router.push('/games')} hitSlop={10}>
              <Text className="text-violet-600 text-sm font-semibold">Ver todos</Text>
            </Pressable>
          </View>
          {canAsk && (
            <Pressable onPress={askLocation} hitSlop={8} className="-mt-2 mb-3 px-6 flex-row items-center gap-1.5">
              <LocateFixed size={16} color={palette.violet['600']} />
              <Text className="text-sm font-medium text-violet-600">Mostrar os mais perto de mim</Text>
            </Pressable>
          )}
          {open.isPending || (CLASSES_ENABLED && dayUses.isPending) || !placeReady ? (
            <View className="mx-6 h-48 w-72 rounded-xl bg-gray-100" />
          ) : !suggestedGames.length ? (
            <View className="mx-6 bg-white rounded-xl p-6 border border-gray-200 items-center">
              <Text className="text-gray-500 text-sm text-center">Nenhum jogo aberto disponível no momento.</Text>
            </View>
          ) : (
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerClassName="gap-3 px-6 pb-2">
              {suggestedGames.map(game => (
                <View key={game.key} className="w-72">
                  {game.node(distanceLabel(place.coords, game.venueCoords))}
                </View>
              ))}
            </ScrollView>
          )}
        </View>

        {/* Clubes disponíveis */}
        <View className="py-4 mb-6">
          <View className="flex-row items-center justify-between mb-4 px-6">
            <Text className="text-lg font-semibold text-gray-900">Clubes disponíveis</Text>
            <Pressable onPress={() => router.push('/courts')} hitSlop={10}>
              <Text className="text-violet-600 text-sm font-semibold">Ver todos</Text>
            </Pressable>
          </View>
          {!venues.data?.length ? (
            <View className="mx-6 bg-white rounded-xl p-6 border border-gray-200 items-center">
              <Text className="text-gray-500 text-sm text-center">{venues.isPending ? 'Carregando…' : 'Nenhum clube cadastrado ainda.'}</Text>
            </View>
          ) : (
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerClassName="gap-3 px-6 pb-2">
              {suggestedVenues.map(v => (
                <Pressable
                  key={v.id}
                  onPress={() => v.firstCourtId && router.push({ pathname: '/court/[id]', params: { id: v.firstCourtId } })}
                  className="bg-white rounded-xl overflow-hidden border border-gray-200 w-44"
                >
                  <Image source={{ uri: v.image }} style={{ width: '100%', height: 112 }} contentFit="cover" cachePolicy="memory-disk" accessibilityLabel={v.name} />
                  <View className="p-3">
                    <Text className="font-semibold text-gray-900 text-sm" numberOfLines={1}>
                      {v.name}
                    </Text>
                    {!!(v.city || v.address) && (
                      <View className="flex-row items-center gap-1 mt-1">
                        <MapPin size={12} color={palette.gray['500']} />
                        <Text className="text-xs text-gray-500 flex-1" numberOfLines={1}>
                          {[v.city || v.address, distanceLabel(place.coords, v.venueCoords)].filter(Boolean).join(' · ')}
                        </Text>
                      </View>
                    )}
                    <Text className="text-xs text-violet-600 font-medium mt-1">{v.courtCount === 1 ? '1 quadra' : `${v.courtCount} quadras`}</Text>
                  </View>
                </Pressable>
              ))}
            </ScrollView>
          )}
        </View>
      </Animated.ScrollView>

      {/* Search bar — sits over the top of the list and slides up under the fixed row
          as the list scrolls; clamped, so pulling down to refresh leaves it in place */}
      <Animated.View
        onLayout={e => {
          const h = Math.round(e.nativeEvent.layout.height);
          if (h && h !== searchH) {
            setSearchH(h);
            if (IS_IOS) scrollRef.current?.scrollTo({ y: -h, animated: false });
          }
        }}
        className="absolute top-0 left-0 right-0 bg-violet-600 px-6 pb-6"
        style={[{ zIndex: 5, transform: [{ translateY: searchShift }] }, headerBottom]}
      >
        <Pressable onPress={() => router.push('/courts')} accessibilityRole="search" className="bg-white rounded-xl p-3 flex-row items-center gap-3">
          <Search size={20} color={palette.gray['400']} />
          <Text className="flex-1 text-gray-400 text-base">Buscar quadras, jogos...</Text>
        </Pressable>
      </Animated.View>
      </View>
    </View>
  );
}
