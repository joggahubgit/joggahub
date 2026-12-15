// Texto da Política de Privacidade — o mesmo no site (PrivacyPage) e no app
// (mobile/src/app/privacy.tsx). Mudou o que coletamos ou com quem compartilhamos?
// Atualize aqui e a data abaixo.
// Pendente: nome da empresa e CNPJ do controlador quando existirem.

export const PRIVACY_UPDATED_AT = '15 de dezembro de 2026';

export const PRIVACY_INTRO =
  'Esta política explica quais dados pessoais o JoggaHub coleta, para quê, com quem compartilha e como você exerce seus direitos, conforme a Lei Geral de Proteção de Dados (LGPD - Lei 13.709/2018).';

export type PrivacyIcon = 'lock' | 'database' | 'card' | 'eye' | 'shield' | 'share' | 'globe' | 'cookie';

export const PRIVACY_DATA_COLLECTED: { icon: PrivacyIcon; title: string; items: string[] }[] = [
  {
    icon: 'lock',
    title: 'Conta e perfil',
    items: [
      'Nome e e-mail, informados no cadastro',
      'Foto, cidade, posição, pé dominante, disponibilidade e bio, só se você preencher',
      'Se você entrar com Google ou Apple: nome, e-mail e foto informados por eles',
    ],
  },
  {
    icon: 'database',
    title: 'Uso do JoggaHub',
    items: [
      'Reservas, partidas, aulas, day use e planos de clube',
      'Resultados, avaliações e nível de jogo',
      'Mensagens no chat das partidas',
      'Denúncias e bloqueios que você fizer. A denúncia guarda uma cópia da mensagem denunciada para a análise da equipe.',
      'Localização, só se você permitir: usada no seu aparelho para ordenar jogos e clubes por distância e preencher sua cidade. Não guardamos sua posição.',
    ],
  },
  {
    icon: 'card',
    title: 'Pagamentos',
    items: [
      'Os dados do cartão são digitados e guardados pelo Stripe, nosso processador de pagamentos. O JoggaHub não vê nem guarda o número do cartão.',
      'Guardamos o histórico: valores, datas, situação do pagamento e reembolsos',
    ],
  },
];

export const PRIVACY_USAGE: { icon: PrivacyIcon; title: string; description: string }[] = [
  {
    icon: 'eye',
    title: 'Para que usamos',
    description:
      'Para criar sua conta, fazer reservas, partidas, aulas e planos, cobrar e reembolsar, mostrar resultados e rankings, enviar e-mails sobre o que você reservou e manter a plataforma segura. Bases legais: execução do contrato com você, cumprimento de obrigações legais (como as fiscais) e legítimo interesse em segurança e prevenção de fraudes. Não vendemos seus dados e não enviamos publicidade.',
  },
  {
    icon: 'share',
    title: 'Quem vê seus dados',
    description:
      'Outros jogadores veem seu nome, foto, cidade, perfil esportivo e resultados. O clube onde você reserva, joga ou assina um plano vê seu nome e os dados dessa reserva ou plano (e seu telefone, se você o informar). Seu e-mail e seu telefone não aparecem para outros jogadores.',
  },
  {
    icon: 'globe',
    title: 'Serviços que tratam dados para nós',
    description:
      'Stripe (pagamentos), Supabase (banco de dados e login), Vercel (site), Resend (envio de e-mails) e Google ou Apple, só se você entrar com eles. Alguns desses serviços guardam dados fora do Brasil, como nos Estados Unidos, com as garantias previstas nos artigos 33 a 36 da LGPD.',
  },
  {
    icon: 'shield',
    title: 'Segurança',
    description:
      'Todas as conexões são criptografadas (HTTPS/TLS). Regras no banco de dados limitam o que cada pessoa pode ver. Sua senha nunca é guardada em texto, e no app o login fica no armazenamento seguro do celular.',
  },
  {
    icon: 'cookie',
    title: 'Cookies',
    description:
      'Usamos só o armazenamento do navegador necessário para manter você conectado. Não usamos cookies de análise nem de publicidade.',
  },
];

export const PRIVACY_RIGHTS = [
  'Confirmar que tratamos seus dados e acessá-los',
  'Corrigir dados incompletos ou errados (direto em Editar perfil)',
  'Receber uma cópia dos seus dados (peça pelo e-mail abaixo)',
  'Excluir sua conta a qualquer momento, em Configurações',
  'Saber com quem compartilhamos seus dados',
  'Retirar consentimentos, como o de localização, nas configurações do aparelho',
  'Reclamar à Autoridade Nacional de Proteção de Dados (ANPD)',
];

export const PRIVACY_RETENTION = [
  'Conta e perfil: enquanto sua conta estiver ativa',
  'Ao excluir a conta, apagamos seus dados pessoais. Partidas antigas continuam no histórico dos outros jogadores como "Usuário removido".',
  'Pagamentos: 5 anos, por obrigação fiscal e contábil',
];

export const PRIVACY_CONTACT = { email: 'info@joggahub.com', phone: '+353 83 085 9505' };
