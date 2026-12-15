import { useNavigate } from 'react-router-dom';
import { ArrowLeft, Shield, Lock, Eye, Database, Share2, Trash2, CreditCard, Globe, Cookie } from 'lucide-react';
import {
  PRIVACY_CONTACT, PRIVACY_DATA_COLLECTED, PRIVACY_INTRO, PRIVACY_RETENTION, PRIVACY_RIGHTS, PRIVACY_UPDATED_AT, PRIVACY_USAGE,
  type PrivacyIcon,
} from '@/app/lib/privacyContent';

const ICONS: Record<PrivacyIcon, typeof Lock> = {
  lock: Lock, database: Database, card: CreditCard, eye: Eye, shield: Shield, share: Share2, globe: Globe, cookie: Cookie,
};

export default function PrivacyPage() {
  const navigate = useNavigate();

  return (
    <div className="min-h-screen bg-gray-50 pb-6">
      <div className="bg-white border-b border-gray-200 sticky top-0 z-10">
        <div className="px-6 py-4">
          <div className="flex items-center gap-4">
            <button onClick={() => navigate(-1)} className="text-gray-600 hover:text-gray-900"><ArrowLeft className="w-6 h-6" /></button>
            <h1 className="text-xl font-bold text-gray-900">Política de Privacidade</h1>
          </div>
        </div>
      </div>

      <div className="px-6 py-6 space-y-6">
        <div className="bg-gradient-to-br from-purple-600 to-purple-700 rounded-2xl p-6 text-white">
          <div className="flex items-start gap-4 mb-4">
            <div className="w-12 h-12 bg-white/20 rounded-xl flex items-center justify-center backdrop-blur-sm flex-shrink-0"><Shield className="w-6 h-6" /></div>
            <div><h2 className="text-xl font-bold mb-2">Sua privacidade é nossa prioridade</h2><p className="text-sm text-purple-100">Última atualização: {PRIVACY_UPDATED_AT}</p></div>
          </div>
          <p className="text-sm text-purple-50">{PRIVACY_INTRO}</p>
        </div>

        <div>
          <h2 className="font-semibold text-gray-900 mb-3 px-2">Dados que Coletamos</h2>
          <div className="space-y-3">
            {PRIVACY_DATA_COLLECTED.map(category => {
              const Icon = ICONS[category.icon];
              return (
                <div key={category.title} className="bg-white rounded-xl p-4 shadow-sm border border-gray-200">
                  <div className="flex items-center gap-3 mb-3"><div className="w-10 h-10 bg-purple-100 text-purple-600 rounded-lg flex items-center justify-center"><Icon className="w-5 h-5" /></div><h3 className="font-semibold text-gray-900">{category.title}</h3></div>
                  <ul className="space-y-1">{category.items.map(item => <li key={item} className="text-sm text-gray-600 flex items-start gap-2"><span className="text-purple-600 mt-1">•</span><span>{item}</span></li>)}</ul>
                </div>
              );
            })}
          </div>
        </div>

        <div>
          <h2 className="font-semibold text-gray-900 mb-3 px-2">Como Usamos e Protegemos</h2>
          <div className="space-y-3">
            {PRIVACY_USAGE.map(item => {
              const Icon = ICONS[item.icon];
              return (
                <div key={item.title} className="bg-white rounded-xl p-4 shadow-sm border border-gray-200">
                  <div className="flex items-start gap-3">
                    <div className="w-10 h-10 bg-violet-100 text-violet-600 rounded-lg flex items-center justify-center flex-shrink-0"><Icon className="w-5 h-5" /></div>
                    <div><h3 className="font-semibold text-gray-900 mb-1">{item.title}</h3><p className="text-sm text-gray-600 leading-relaxed">{item.description}</p></div>
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        <div className="bg-white rounded-xl p-5 shadow-sm border border-gray-200">
          <h3 className="font-semibold text-gray-900 mb-3">Seus Direitos (LGPD)</h3>
          <ul className="space-y-2">
            {PRIVACY_RIGHTS.map(right => (
              <li key={right} className="text-sm text-gray-600 flex items-start gap-2"><Shield className="w-4 h-4 text-green-600 flex-shrink-0 mt-0.5" /><span>{right}</span></li>
            ))}
          </ul>
        </div>

        <div className="bg-white rounded-xl p-5 shadow-sm border border-gray-200">
          <div className="flex items-start gap-3 mb-3">
            <div className="w-10 h-10 bg-orange-100 text-orange-600 rounded-lg flex items-center justify-center flex-shrink-0"><Trash2 className="w-5 h-5" /></div>
            <div>
              <h3 className="font-semibold text-gray-900 mb-1">Por quanto tempo guardamos</h3>
              <ul className="space-y-1 text-sm text-gray-600">
                {PRIVACY_RETENTION.map(r => <li key={r}>• {r}</li>)}
              </ul>
            </div>
          </div>
        </div>

        <div className="bg-purple-50 border border-purple-200 rounded-xl p-4">
          <h3 className="font-semibold text-purple-900 mb-2">Encarregado de Dados (DPO)</h3>
          <div className="space-y-1 text-sm text-purple-800"><p><strong>E-mail:</strong> {PRIVACY_CONTACT.email}</p><p><strong>Telefone:</strong> {PRIVACY_CONTACT.phone}</p></div>
        </div>

        <div className="space-y-3">
          <button onClick={() => navigate('/settings')} className="w-full bg-violet-600 text-white py-3 rounded-xl font-semibold hover:bg-violet-700 transition-colors">Gerenciar Preferências de Privacidade</button>
          <button onClick={() => navigate('/help')} className="w-full bg-white text-gray-700 py-3 rounded-xl font-semibold border-2 border-gray-200 hover:bg-gray-50 transition-colors">Falar com o DPO</button>
        </div>
      </div>
    </div>
  );
}
