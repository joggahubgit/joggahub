import { useState, useEffect } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import {
  ArrowLeft, MapPin, Target,
  Clock, Calendar, Loader2, UserPlus, UserCheck, BadgeCheck, Flag, Ban,
} from 'lucide-react';
import { useAuth } from '@/app/contexts/AuthContext';
import { supabase } from '@/lib/supabase';
import PlayerStatsSection from './PlayerStatsSection';
import { SportTabs } from './SportTabs';
import { mainTeamSport } from '@/app/lib/gameConfig';
import BottomNav from './BottomNav';
import ReportDialog from './moderation/ReportDialog';
import { fetchBlockedIds, setBlocked } from '@/lib/moderation';
import { BLOCK_EXPLANATION } from '@/app/lib/moderation';
import { POSITION_LABELS, FOOT_LABELS, DAY_LABELS, PERIOD_LABELS, profileCompleteness } from '@/app/lib/profileFields';

interface PublicProfileData {
  name: string;
  avatar_url: string | null;
  location: string | null;
  preferred_position: string | null;
  dominant_foot: string | null;
  availability: { days: string[]; periods: string[] } | null;
  bio: string | null;
}

/** Read-only view of another player's profile — reached by tapping their name/avatar in the ranking. */
export default function PublicProfile() {
  const navigate = useNavigate();
  const { id } = useParams<{ id: string }>();
  const { user: viewer } = useAuth();

  const [profile, setProfile] = useState<PublicProfileData | null | undefined>(undefined);
  const [gamesAsOrganizer, setGamesAsOrganizer] = useState(0);
  const [gamesAsPlayer, setGamesAsPlayer] = useState(0);
  const [isFollowing, setIsFollowing] = useState(false);
  const [followLoading, setFollowLoading] = useState(false);
  const [followerCount, setFollowerCount] = useState(0);
  const [followingCount, setFollowingCount] = useState(0);
  const [ratingSport, setRatingSport] = useState('futevolei');
  const [isBlocked, setIsBlocked] = useState(false);
  const [blockBusy, setBlockBusy] = useState(false);
  const [reportOpen, setReportOpen] = useState(false);

  useEffect(() => {
    if (id && viewer) fetchBlockedIds(supabase).then(ids => setIsBlocked(ids.has(id)));
  }, [id, viewer?.id]);

  async function toggleBlock() {
    if (!id || !viewer || blockBusy) return;
    const next = !isBlocked;
    if (next && !window.confirm(`Bloquear ${profile?.name ?? 'este jogador'}? ${BLOCK_EXPLANATION}`)) return;
    setBlockBusy(true);
    try {
      await setBlocked(supabase, viewer.id, id, next);
      setIsBlocked(next);
    } catch (e) {
      window.alert((e as Error).message);
    } finally {
      setBlockBusy(false);
    }
  }

  useEffect(() => {
    // Viewing your own row in the ranking should land on the real (editable) profile.
    if (id && viewer?.id === id) {
      navigate('/profile', { replace: true });
    }
  }, [id, viewer?.id]);

  useEffect(() => {
    if (!id) return;
    supabase
      .from('profiles')
      .select('name, avatar_url, location, preferred_position, dominant_foot, availability, bio')
      .eq('id', id)
      .maybeSingle()
      .then(({ data }) => setProfile(data as PublicProfileData | null));

    supabase.from('player_ratings').select('sport_type, matches_played').eq('player_id', id)
      .then(({ data }) => setRatingSport(mainTeamSport(data ?? [])));

    Promise.all([
      supabase.from('games').select('id', { count: 'exact', head: true }).eq('organizer_id', id),
      supabase.from('game_players').select('id', { count: 'exact', head: true }).eq('player_id', id),
    ]).then(([org, player]) => {
      setGamesAsOrganizer(org.count ?? 0);
      setGamesAsPlayer(player.count ?? 0);
    });

    supabase.from('follows').select('follower_id', { count: 'exact', head: true }).eq('following_id', id)
      .then(({ count }) => setFollowerCount(count ?? 0));
    supabase.from('follows').select('following_id', { count: 'exact', head: true }).eq('follower_id', id)
      .then(({ count }) => setFollowingCount(count ?? 0));
    if (viewer) {
      supabase.from('follows').select('follower_id').eq('follower_id', viewer.id).eq('following_id', id).maybeSingle()
        .then(({ data }) => setIsFollowing(!!data));
    }
  }, [id, viewer?.id]);

  async function toggleFollow() {
    if (!viewer || !id || followLoading) return;
    setFollowLoading(true);
    if (isFollowing) {
      const { error } = await supabase.from('follows').delete().eq('follower_id', viewer.id).eq('following_id', id);
      if (!error) { setIsFollowing(false); setFollowerCount(c => Math.max(0, c - 1)); }
    } else {
      const { error } = await supabase.from('follows').insert({ follower_id: viewer.id, following_id: id });
      if (!error) { setIsFollowing(true); setFollowerCount(c => c + 1); }
    }
    setFollowLoading(false);
  }

  if (profile === undefined) {
    return (
      <div className="min-h-screen bg-gray-50 flex items-center justify-center">
        <Loader2 className="w-6 h-6 text-violet-400 animate-spin" />
      </div>
    );
  }

  if (profile === null) {
    return (
      <div className="min-h-screen bg-gray-50 flex flex-col items-center justify-center gap-3 px-6 text-center">
        <p className="text-sm text-gray-500">Jogador não encontrado.</p>
        <button onClick={() => navigate('/community')} className="text-sm font-semibold text-violet-600">Voltar</button>
      </div>
    );
  }

  const name     = profile.name ?? 'Jogador';
  const city     = profile.location ?? '';
  const position = profile.preferred_position ? POSITION_LABELS[profile.preferred_position] ?? profile.preferred_position : null;
  const foot     = profile.dominant_foot ? FOOT_LABELS[profile.dominant_foot] : null;
  const avail    = profile.availability;
  const totalGames = gamesAsOrganizer + gamesAsPlayer;
  const isComplete = profileCompleteness(profile).complete;

  return (
    <div className="min-h-screen bg-gray-50 pb-24">
      {/* Header */}
      <div className="bg-violet-600 text-white px-6 py-4 flex items-center gap-3">
        <button onClick={() => navigate(-1)}><ArrowLeft className="w-6 h-6" /></button>
        <h1 className="text-lg font-bold truncate">{name}</h1>
      </div>

      {/* Identity card */}
      <div className="bg-white px-6 py-6 mb-3">
        <div className="flex items-center gap-4 mb-5">
          <div className="w-20 h-20 rounded-full bg-violet-100 overflow-hidden flex items-center justify-center flex-shrink-0 border-2 border-violet-200">
            {profile.avatar_url ? (
              <img src={profile.avatar_url} alt={name} className="w-full h-full object-cover" />
            ) : (
              <span className="text-3xl font-bold text-violet-500">{name.charAt(0).toUpperCase()}</span>
            )}
          </div>
          <div className="flex-1 min-w-0">
            <div className="flex items-center gap-1.5 min-w-0">
              <h2 className="text-xl font-bold text-gray-900 truncate">{name}</h2>
              {isComplete && <BadgeCheck className="w-5 h-5 text-green-600 flex-shrink-0" aria-label="Perfil completo" />}
            </div>
            {city && (
              <div className="flex items-center gap-1 text-gray-500 mt-0.5">
                <MapPin className="w-3.5 h-3.5 flex-shrink-0" />
                <span className="text-sm truncate">{city}</span>
              </div>
            )}
            <div className="flex items-center gap-3 mt-1 text-xs text-gray-500">
              <span><strong className="text-gray-900">{followerCount}</strong> seguidores</span>
              <span><strong className="text-gray-900">{followingCount}</strong> seguindo</span>
            </div>
          </div>
          <button
            onClick={toggleFollow}
            disabled={followLoading}
            className={`flex-shrink-0 flex items-center gap-1.5 px-4 py-2 rounded-full text-sm font-semibold transition-colors disabled:opacity-60 ${
              isFollowing ? 'bg-gray-100 text-gray-700 border border-gray-200' : 'bg-violet-600 text-white'
            }`}
          >
            {followLoading ? (
              <Loader2 className="w-4 h-4 animate-spin" />
            ) : isFollowing ? (
              <><UserCheck className="w-4 h-4" /> Seguindo</>
            ) : (
              <><UserPlus className="w-4 h-4" /> Seguir</>
            )}
          </button>
        </div>

        {profile.bio && <p className="text-sm text-gray-600 mb-4 whitespace-pre-line">{profile.bio}</p>}

        <div className="flex flex-wrap gap-2">
          {position && (
            <span className="flex items-center gap-1 px-3 py-1 bg-violet-50 text-violet-700 rounded-full text-xs font-semibold border border-violet-200">
              <Target className="w-3 h-3" /> {position}
            </span>
          )}
          {foot && (
            <span className="flex items-center gap-1 px-3 py-1 bg-gray-100 text-gray-700 rounded-full text-xs font-semibold">
              🦶 {foot}
            </span>
          )}
        </div>
      </div>

      {/* Pontuação + jogos + estatísticas, por esporte */}
      {id && (
        <>
          <div className="mx-5 mb-3"><SportTabs value={ratingSport} onChange={setRatingSport} /></div>
          <PlayerStatsSection key={ratingSport} userId={id} sport={ratingSport} name={profile.name ?? 'Jogador'} avatarUrl={profile.avatar_url ?? null} />
        </>
      )}

      {/* Stats gerais (todos os esportes) */}
      <div className="mx-5 mb-3">
        <p className="text-sm font-bold text-gray-500 uppercase tracking-wide mb-2">Estatísticas</p>
        <div className="grid grid-cols-3 gap-2">
          <div className="bg-white rounded-xl p-4 border border-gray-200 text-center">
            <div className="text-2xl font-bold text-violet-600 mb-0.5">{totalGames}</div>
            <div className="text-xs text-gray-500">Partidas</div>
          </div>
          <div className="bg-white rounded-xl p-4 border border-gray-200 text-center">
            <div className="text-2xl font-bold text-orange-500 mb-0.5">{gamesAsOrganizer}</div>
            <div className="text-xs text-gray-500">Organizadas</div>
          </div>
          <div className="bg-white rounded-xl p-4 border border-gray-200 text-center">
            <div className="text-2xl font-bold text-blue-500 mb-0.5">{gamesAsPlayer}</div>
            <div className="text-xs text-gray-500">Como jogador</div>
          </div>
        </div>
      </div>

      {/* Meu Jogo (read-only) */}
      {(position || foot || (avail?.days?.length ?? 0) > 0 || (avail?.periods?.length ?? 0) > 0) && (
        <div className="mx-5 mb-3 bg-white rounded-2xl border border-gray-200 p-5">
          <p className="text-sm font-bold text-gray-500 uppercase tracking-wide mb-4">Jogo</p>
          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2 text-sm text-gray-500">
                <Target className="w-4 h-4 flex-shrink-0" />
                <span>Posição preferida</span>
              </div>
              {position
                ? <span className="text-sm font-semibold text-gray-900">{position}</span>
                : <span className="text-sm text-gray-300">—</span>}
            </div>

            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2 text-sm text-gray-500">
                <span className="text-base leading-none">🦶</span>
                <span>Pé dominante</span>
              </div>
              {foot
                ? <span className="text-sm font-semibold text-gray-900">{foot}</span>
                : <span className="text-sm text-gray-300">—</span>}
            </div>

            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-2 text-sm text-gray-500 flex-shrink-0 pt-0.5">
                <Calendar className="w-4 h-4" />
                <span>Dias</span>
              </div>
              {(avail?.days?.length ?? 0) > 0
                ? <div className="flex flex-wrap gap-1.5 justify-end">
                    {avail!.days!.map(d => (
                      <span key={d} className="px-2.5 py-1 bg-violet-50 text-violet-700 text-xs font-semibold rounded-full border border-violet-100">
                        {DAY_LABELS[d] ?? d}
                      </span>
                    ))}
                  </div>
                : <span className="text-sm text-gray-300">—</span>}
            </div>

            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2 text-sm text-gray-500">
                <Clock className="w-4 h-4" />
                <span>Horário</span>
              </div>
              {(avail?.periods?.length ?? 0) > 0
                ? <div className="flex gap-2">
                    {avail!.periods!.map(p => (
                      <span key={p} className="text-xs font-semibold text-gray-700 bg-gray-100 px-2.5 py-1 rounded-full">
                        {PERIOD_LABELS[p] ?? p}
                      </span>
                    ))}
                  </div>
                : <span className="text-sm text-gray-300">—</span>}
            </div>
          </div>
        </div>
      )}

      {viewer && id && profile && (
        <div className="mx-5 mt-2 mb-24 flex gap-3">
          <button onClick={() => setReportOpen(true)} className="flex-1 flex items-center justify-center gap-2 py-2.5 rounded-xl border border-gray-200 bg-white text-sm font-semibold text-red-600 hover:bg-red-50">
            <Flag className="w-4 h-4" /> Denunciar
          </button>
          <button onClick={toggleBlock} disabled={blockBusy} className="flex-1 flex items-center justify-center gap-2 py-2.5 rounded-xl border border-gray-200 bg-white text-sm font-semibold text-gray-700 hover:bg-gray-50 disabled:opacity-60">
            <Ban className="w-4 h-4" /> {isBlocked ? 'Desbloquear' : 'Bloquear'}
          </button>
        </div>
      )}
      {reportOpen && id && <ReportDialog target={{ reportedUserId: id, name: profile?.name ?? 'Jogador' }} onClose={() => setReportOpen(false)} />}

      <BottomNav />
    </div>
  );
}
