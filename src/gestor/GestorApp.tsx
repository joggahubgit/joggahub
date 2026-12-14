import { useState, useEffect } from 'react';
import { Calendar, List, DollarSign, Settings, LogOut, Menu, X, GraduationCap, Crown } from 'lucide-react';
import { supabase } from '@/lib/supabase-gestor';
import { LoginPage } from './components/LoginPage';
import { SmartBookingCalendar } from './components/SmartBookingCalendar';
import { SimpleBookingsList } from './components/SimpleBookingsList';
import { SimpleRevenue } from './components/SimpleRevenue';
import { SimpleSettings } from './components/SimpleSettings';
import { VenueProfile } from './components/VenueProfile';
import { GestorNotifications } from './components/GestorNotifications';
import { ClassesPanel } from './components/ClassesPanel';
import { MembershipsPanel } from './components/MembershipsPanel';
import { CLASSES_ENABLED } from '@/app/lib/features';
import { geocodeAddress } from '@/app/lib/geocode';

type Tab = 'calendar' | 'bookings' | 'classes' | 'plans' | 'revenue' | 'settings';

export default function GestorApp() {
  const [user, setUser] = useState<any>(null);
  const [venue, setVenue] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [activeTab, setActiveTab] = useState<Tab>('calendar');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [openClassId, setOpenClassId] = useState<string | null>(null);
  const [agendaDate, setAgendaDate] = useState<string | null>(null);
  const [hasMembers, setHasMembers] = useState(false);

  useEffect(() => {
    supabase.auth.getSession().then(({ data: { session } }) => {
      setUser(session?.user ?? null);
      if (session?.user) loadVenue(session.user.id);
      else setLoading(false);
    });

    const { data: { subscription } } = supabase.auth.onAuthStateChange((_event, session) => {
      setUser(session?.user ?? null);
      if (session?.user) loadVenue(session.user.id);
      else { setVenue(null); setLoading(false); }
    });

    return () => subscription.unsubscribe();
  }, []);

  // Posição do clube no mapa, a partir do endereço: os jogadores veem primeiro os clubes
  // mais perto. Trocar o endereço limpa a posição (no banco), e ela é achada de novo aqui.
  useEffect(() => {
    if (!venue?.id || !venue.address || venue.lat != null) return;
    let cancelled = false;
    geocodeAddress(venue.address, venue.city ?? '').then(async c => {
      if (!c || cancelled) return;
      const { error } = await supabase.from('venues').update(c).eq('id', venue.id);
      if (!error && !cancelled) setVenue((v: any) => (v?.id === venue.id ? { ...v, ...c } : v));
    });
    return () => { cancelled = true; };
  }, [venue?.id, venue?.address, venue?.city, venue?.lat]);

  // Mensalidades: ligadas por arena no /admin. Desligada, a aba continua para quem já tem membros.
  useEffect(() => {
    if (!venue?.id) return;
    supabase.from('memberships').select('id', { count: 'exact', head: true }).eq('venue_id', venue.id).neq('status', 'pending')
      .then(({ count }) => setHasMembers((count ?? 0) > 0));
  }, [venue?.id]);
  const showPlans = !!venue?.memberships_enabled || hasMembers;

  async function loadVenue(userId: string) {
    const { data } = await supabase.from('venues').select('*').eq('admin_id', userId).single();
    setVenue(data ?? null);
    setLoading(false);
  }

  async function handleSignOut() {
    // 'local': sair aqui não derruba a mesma conta em outras telas ou aparelhos
    await supabase.auth.signOut({ scope: 'local' });
  }

  if (loading) {
    return (
      <div className="min-h-screen bg-gray-50 flex items-center justify-center">
        <div className="text-gray-500 text-lg">Carregando...</div>
      </div>
    );
  }

  if (!user) {
    return <LoginPage />;
  }

  if (!venue) {
    return (
      <div className="min-h-screen bg-gray-50 flex items-center justify-center p-4">
        <div className="bg-white rounded-2xl border-2 border-gray-100 shadow-sm p-8 max-w-md w-full text-center">
          <div className="w-16 h-16 bg-red-100 rounded-full flex items-center justify-center mx-auto mb-4">
            <LogOut className="w-8 h-8 text-red-500" />
          </div>
          <h2 className="text-xl font-bold text-gray-900 mb-2">Acesso restrito</h2>
          <p className="text-gray-500 text-sm mb-6">
            Esta área é exclusiva para gestores de quadras cadastrados na plataforma.
            Entre em contato com a JoggaHub para solicitar acesso.
          </p>
          <button
            onClick={handleSignOut}
            className="w-full py-2.5 rounded-xl bg-gray-100 text-gray-700 font-medium hover:bg-gray-200 transition-colors text-sm"
          >
            Sair
          </button>
        </div>
      </div>
    );
  }

  const menuItems = [
    { id: 'calendar' as Tab, label: 'Agenda', icon: Calendar },
    { id: 'bookings' as Tab, label: 'Reservas', icon: List },
    ...(CLASSES_ENABLED ? [{ id: 'classes' as Tab, label: 'Aulas', icon: GraduationCap }] : []),
    ...(showPlans ? [{ id: 'plans' as Tab, label: 'Planos', icon: Crown }] : []),
    { id: 'revenue' as Tab, label: 'Financeiro', icon: DollarSign },
    { id: 'settings' as Tab, label: 'Configurações', icon: Settings },
  ];

  const venueInitials = (venue?.name ?? 'JH').split(' ').map((w: string) => w[0]).join('').toUpperCase().slice(0, 2);

  const renderContent = () => {
    switch (activeTab) {
      case 'calendar':
        return (
          <SmartBookingCalendar
            venueId={venue?.id}
            onNavigate={(tab) => setActiveTab(tab as Tab)}
            onOpenClass={CLASSES_ENABLED ? (id) => { setOpenClassId(id); setActiveTab('classes'); } : undefined}
            initialDate={agendaDate}
            key={agendaDate ?? 'today'}
          />
        );
      case 'classes':
        return CLASSES_ENABLED
          ? <ClassesPanel venueId={venue?.id} openClassId={openClassId} onOpenedClass={() => setOpenClassId(null)} />
          : null;
      case 'plans':
        return showPlans ? <MembershipsPanel venueId={venue.id} enabled={!!venue.memberships_enabled} /> : null;
      case 'bookings':
        return <SimpleBookingsList venueId={venue?.id} />;
      case 'revenue':
        return <SimpleRevenue venueId={venue?.id} onOpenAgenda={(d) => { setAgendaDate(d); setActiveTab('calendar'); }} />;
      case 'settings':
        return venue
          ? <VenueProfile venue={venue} onVenueUpdated={(v) => setVenue(v)} />
          : <SimpleSettings venueId={null} userId={user?.id} onVenueCreated={(v) => { setVenue(v); setActiveTab('calendar'); }} />;
      default:
        return null;
    }
  };

  return (
    <div className="min-h-screen bg-gray-50">
      {/* Header */}
      <header className="bg-white border-b-2 border-gray-100 sticky top-0 z-40 shadow-sm">
        <div className="flex items-center justify-between px-4 md:px-6 py-3 md:py-4">
          <div className="flex items-center gap-2 md:gap-3">
            <button
              onClick={() => setMobileMenuOpen(!mobileMenuOpen)}
              className="lg:hidden p-2 hover:bg-gray-100 rounded-lg transition-colors"
            >
              {mobileMenuOpen ? <X className="w-6 h-6" /> : <Menu className="w-6 h-6" />}
            </button>
            <div className="flex items-center gap-2">
              <img src="/logo.png" alt="JoggaHub" className="w-8 h-8 md:w-10 md:h-10 rounded-xl object-contain" />
              <div>
                <h1 className="font-bold text-lg md:text-xl text-gray-900">JoggaHub</h1>
                <p className="text-xs text-gray-600 hidden md:block">Gestor de Quadras</p>
              </div>
            </div>
          </div>

          <div className="flex items-center gap-2 md:gap-4">
            <div className="hidden md:flex flex-col items-end">
              <span className="text-sm font-medium text-gray-900">{venue?.name ?? 'Minha Quadra'}</span>
              <span className="text-xs text-gray-600">Administrador</span>
            </div>
            {venue?.id && (
              <GestorNotifications
                venueId={venue.id}
                onOpenClass={CLASSES_ENABLED ? (id) => { setOpenClassId(id); setActiveTab('classes'); } : undefined}
                onOpenPlans={() => setActiveTab('plans')}
              />
            )}
            <div className="w-9 h-9 md:w-10 md:h-10 bg-gradient-to-br from-purple-600 to-purple-700 rounded-full flex items-center justify-center text-white font-semibold shadow-md text-sm md:text-base">
              {venueInitials}
            </div>
          </div>
        </div>
      </header>

      <div className="flex">
        {/* Sidebar */}
        <aside className={`
          fixed lg:sticky top-[57px] md:top-[73px] left-0 h-[calc(100vh-57px)] md:h-[calc(100vh-73px)] bg-white border-r-2 border-gray-100 z-30
          w-64 transition-transform duration-300 ease-in-out shadow-lg lg:shadow-none
          ${mobileMenuOpen ? 'translate-x-0' : '-translate-x-full lg:translate-x-0'}
        `}>
          <nav className="p-3 md:p-4 space-y-1 md:space-y-2">
            {menuItems.map((item) => {
              const Icon = item.icon;
              return (
                <button
                  key={item.id}
                  onClick={() => { setActiveTab(item.id); setMobileMenuOpen(false); if (item.id === 'calendar') setAgendaDate(null); }}
                  className={`w-full flex items-center gap-3 px-3 md:px-4 py-2.5 md:py-3 rounded-xl transition-all text-sm md:text-base ${
                    activeTab === item.id
                      ? 'bg-purple-600 text-white font-semibold shadow-md'
                      : 'text-gray-700 hover:bg-gray-100'
                  }`}
                >
                  <Icon className="w-5 h-5" />
                  <span>{item.label}</span>
                </button>
              );
            })}
          </nav>

          <div className="absolute bottom-0 left-0 right-0 p-3 md:p-4 border-t-2 border-gray-100">
            <button
              onClick={handleSignOut}
              className="w-full flex items-center gap-3 px-3 md:px-4 py-2.5 md:py-3 rounded-xl text-red-600 hover:bg-red-50 transition-colors text-sm md:text-base"
            >
              <LogOut className="w-5 h-5" />
              <span>Sair</span>
            </button>
          </div>
        </aside>

        {/* Main Content */}
        <main className="flex-1 p-4 md:p-6 lg:p-8 min-w-0">
          <div className="max-w-7xl mx-auto">
            {renderContent()}
          </div>
        </main>
      </div>

      {/* Mobile overlay */}
      {mobileMenuOpen && (
        <div className="fixed inset-0 bg-black bg-opacity-50 z-20 lg:hidden" onClick={() => setMobileMenuOpen(false)} />
      )}

    </div>
  );
}
