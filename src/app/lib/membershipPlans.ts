// Mensalidades do clube: tipos, textos e regras usados pelo painel do gestor e
// pelo jogador. Sem imports, para o app também poder usar.
// O servidor repete as regras que importam (supabase/functions/_shared/membership.ts).

/** Preço por mês de um período. months 0 = recorrente, sem fidelidade. */
export interface PlanPrice { months: number; price: number }

/** O que o plano inclui. Cópia gravada na assinatura: editar o plano não muda quem já assinou. */
export interface PlanTerms {
  name: string;
  includes_classes: boolean;
  classes_per_day: number | null;
  classes_per_week: number | null;
  classes_per_month: number | null;
  /** null = todas as modalidades. */
  sports: string[] | null;
  includes_day_use: boolean;
  /** null (com includes_day_use) = ilimitado. */
  day_use_per_month: number | null;
}

export interface MembershipPlan extends PlanTerms {
  id: string;
  venue_id: string;
  description: string | null;
  prices: PlanPrice[];
  first_month_discount_percent: number | null;
  first_month_discount_until: string | null;
  first_month_discount_needs_term: boolean;
  is_active: boolean;
  sort_order: number;
}

export const PLAN_COLUMNS =
  'id, venue_id, name, description, prices, includes_classes, classes_per_day, classes_per_week, classes_per_month, sports, ' +
  'includes_day_use, day_use_per_month, first_month_discount_percent, first_month_discount_until, first_month_discount_needs_term, is_active, sort_order';

export type MembershipStatus = 'pending' | 'active' | 'past_due' | 'canceled';

export interface Membership {
  id: string;
  plan_id: string;
  venue_id: string;
  player_id: string;
  status: MembershipStatus;
  terms: PlanTerms | null;
  price_monthly: number;
  commitment_months: number;
  first_month_discount: number | null;
  current_period_start: string | null;
  current_period_end: string | null;
  commitment_ends_at: string | null;
  ends_at: string | null;
  canceled_at: string | null;
  canceled_by: 'member' | 'club' | null;
  past_due_since: string | null;
  created_at: string;
}

export const MEMBERSHIP_COLUMNS =
  'id, plan_id, venue_id, player_id, status, terms, price_monthly, commitment_months, first_month_discount, current_period_start, ' +
  'current_period_end, commitment_ends_at, ends_at, canceled_at, canceled_by, past_due_since, created_at';

/** Taxa JoggaHub sobre a mensalidade, descontada do clube (o aluno paga só o plano). */
export const MEMBERSHIP_FEE_PERCENT = 8;
/** Mensalidade recusada: dias com o plano ainda valendo até regularizar. */
export const MEMBERSHIP_GRACE_DAYS = 7;
export const MAX_TERM_MONTHS = 24;

export const periodLabel = (months: number) => (months === 0 ? 'Recorrente' : `${months} meses`);
export const periodHint = (months: number) => (months === 0 ? 'Sem fidelidade' : `Fidelidade de ${months} meses, pago mês a mês`);

export const sortPrices = (prices: PlanPrice[]) => [...prices].sort((a, b) => a.months - b.months);
export const lowestPrice = (prices: PlanPrice[]) => (prices.length ? Math.min(...prices.map(p => Number(p.price))) : null);

/** "1 por dia · 2 por semana · 9 por mês" */
export function classLimitsText(t: Pick<PlanTerms, 'classes_per_day' | 'classes_per_week' | 'classes_per_month'>) {
  return [
    t.classes_per_day ? `${t.classes_per_day} por dia` : '',
    t.classes_per_week ? `${t.classes_per_week} por semana` : '',
    t.classes_per_month ? `${t.classes_per_month} por mês` : '',
  ].filter(Boolean).join(' · ');
}

export function dayUseText(t: Pick<PlanTerms, 'includes_day_use' | 'day_use_per_month'>) {
  if (!t.includes_day_use) return 'não incluso';
  return t.day_use_per_month ? `${t.day_use_per_month} por mês` : 'ilimitado';
}

/** Linhas "o que está incluso". sportName converte o código da modalidade em nome. */
export function planIncludes(t: PlanTerms, sportName: (s: string) => string): string[] {
  const out: string[] = [];
  if (t.includes_classes) {
    out.push(`Aulas com professor: até ${classLimitsText(t)}`);
    if (t.sports?.length) out.push(`Modalidades: ${t.sports.map(sportName).join(', ')}`);
  }
  if (t.includes_day_use) out.push(`Day use: ${dayUseText(t)}`);
  return out;
}

/** O que sempre fica fora ou não foi incluído, para ninguém assinar enganado. */
export function planExcludesText(t: PlanTerms) {
  const out = ['Reservas de quadra', 'jogos abertos'];
  if (!t.includes_classes) out.push('aulas');
  if (!t.includes_day_use) out.push('day use');
  return `${out.slice(0, -1).join(', ')} e ${out[out.length - 1]} são pagos à parte, como qualquer jogador.`;
}

/** Desconto no 1º mês para este período, hoje (YYYY-MM-DD, Brasília). 0 = sem desconto. */
export function firstMonthDiscount(
  p: Pick<MembershipPlan, 'first_month_discount_percent' | 'first_month_discount_until' | 'first_month_discount_needs_term'>,
  months: number, today: string,
) {
  if (!p.first_month_discount_percent) return 0;
  if (p.first_month_discount_until && today > p.first_month_discount_until) return 0;
  if (p.first_month_discount_needs_term && months === 0) return 0;
  return p.first_month_discount_percent;
}

/** Em centavos inteiros, com o mesmo arredondamento do Stripe (o desconto é que é arredondado). */
export function discountedPrice(price: number, percent: number) {
  const cents = Math.round(price * 100);
  return (cents - Math.round((cents * percent) / 100)) / 100;
}

/** Quanto o clube recebe de uma mensalidade paga. */
export function clubNet(price: number, feePercent = MEMBERSHIP_FEE_PERCENT) {
  const fee = Math.round(price * feePercent) / 100;
  return Math.round((price - fee) * 100) / 100;
}

/** Data do clube (Brasília) em DD/MM/AAAA. */
export const membershipDate = (iso: string) =>
  new Date(iso).toLocaleDateString('pt-BR', { timeZone: 'America/Sao_Paulo' });

/** Hoje em Brasília, YYYY-MM-DD. */
export const brToday = (now = new Date()) => now.toLocaleDateString('sv-SE', { timeZone: 'America/Sao_Paulo' });

/** Mensalidade recusada: até quando o plano continua valendo. */
export function graceEndsAt(pastDueSince: string) {
  return new Date(Date.parse(pastDueSince) + MEMBERSHIP_GRACE_DAYS * 24 * 3600_000);
}

/** O plano dá direito aos benefícios agora? */
export function membershipIsUsable(m: Pick<Membership, 'status' | 'past_due_since'>, now = new Date()) {
  if (m.status === 'active') return true;
  return m.status === 'past_due' && !!m.past_due_since && now < graceEndsAt(m.past_due_since);
}

/** Ainda dentro da fidelidade: o aluno só pode marcar o término para o fim dela. */
export const inCommitment = (m: Pick<Membership, 'commitment_ends_at'>, now = new Date()) =>
  !!m.commitment_ends_at && new Date(m.commitment_ends_at) > now;

export type MembershipTone = 'ok' | 'warn' | 'bad' | 'off';
export function membershipStatusLabel(m: Pick<Membership, 'status' | 'ends_at' | 'past_due_since'>, now = new Date()): { label: string; tone: MembershipTone } {
  if (m.status === 'canceled') return { label: 'Encerrado', tone: 'off' };
  if (m.status === 'pending') return { label: 'Aguardando pagamento', tone: 'warn' };
  if (m.status === 'past_due') {
    return membershipIsUsable(m, now) ? { label: 'Pagamento recusado', tone: 'warn' } : { label: 'Plano suspenso', tone: 'bad' };
  }
  return m.ends_at ? { label: `Termina em ${membershipDate(m.ends_at)}`, tone: 'warn' } : { label: 'Ativo', tone: 'ok' };
}

// ── Editor do plano (gestor) ─────────────────────────────────────────────────

export interface PlanDraft {
  name: string;
  description: string;
  prices: { months: string; price: string }[];
  includes_classes: boolean;
  classes_per_day: string;
  classes_per_week: string;
  classes_per_month: string;
  sports: string[];
  day_use: 'none' | 'limited' | 'unlimited';
  day_use_per_month: string;
  discount: boolean;
  discount_percent: string;
  discount_until: string;
  discount_needs_term: boolean;
  is_active: boolean;
}

/** "329,50" ou "1.329,50" → 329.5 / 1329.5; NaN quando não é número. */
export function parseMoney(v: string) {
  const s = v.trim().replace(/^R\$\s*/, '');
  if (!/^\d[\d.]*(,\d{1,2})?$/.test(s)) return NaN;
  if (s.includes(',')) return Number(s.replace(/\./g, '').replace(',', '.'));
  // Sem vírgula: "1.329" é milhar; "329.50" é decimal
  return /^\d{1,3}(\.\d{3})+$/.test(s) ? Number(s.replace(/\./g, '')) : Number(s);
}

const money = (n: number) => n.toFixed(2).replace('.', ',');
const str = (n: number | null | undefined) => (n == null ? '' : String(n));

export function draftFromPlan(p?: MembershipPlan | null): PlanDraft {
  return {
    name: p?.name ?? '',
    description: p?.description ?? '',
    prices: p?.prices.length
      ? sortPrices(p.prices).map(x => ({ months: String(x.months), price: money(Number(x.price)) }))
      : [{ months: '0', price: '' }],
    includes_classes: p?.includes_classes ?? false,
    classes_per_day: str(p?.classes_per_day),
    classes_per_week: str(p?.classes_per_week),
    classes_per_month: str(p?.classes_per_month),
    sports: p?.sports ?? [],
    day_use: !p?.includes_day_use ? 'none' : p.day_use_per_month ? 'limited' : 'unlimited',
    day_use_per_month: str(p?.day_use_per_month),
    discount: !!p?.first_month_discount_percent,
    discount_percent: str(p?.first_month_discount_percent),
    discount_until: p?.first_month_discount_until ?? '',
    discount_needs_term: p?.first_month_discount_needs_term ?? true,
    is_active: p?.is_active ?? true,
  };
}

const intOrNull = (v: string) => (v.trim() === '' ? null : Number(v));
const badInt = (n: number | null, max: number) => n != null && (!Number.isInteger(n) || n < 1 || n > max);

export function planErrors(d: PlanDraft): string[] {
  const out: string[] = [];
  if (d.name.trim().length < 2) out.push('Dê um nome ao plano.');

  if (!d.prices.length) out.push('Adicione pelo menos um período com preço.');
  const months = d.prices.map(p => (p.months.trim() === '' ? NaN : Number(p.months)));
  if (months.some(m => !Number.isInteger(m) || m < 0 || m === 1 || m > MAX_TERM_MONTHS)) {
    out.push(`Os períodos com fidelidade vão de 2 a ${MAX_TERM_MONTHS} meses.`);
  } else if (new Set(months).size !== months.length) {
    out.push('Há dois preços para o mesmo período.');
  }
  if (d.prices.some(p => { const v = parseMoney(p.price); return !(v >= 5 && v <= 20000); })) {
    out.push('Informe o preço por mês de cada período (mínimo R$ 5,00).');
  }

  if (d.includes_classes) {
    const [day, week, month] = [intOrNull(d.classes_per_day), intOrNull(d.classes_per_week), intOrNull(d.classes_per_month)];
    if (day == null && week == null && month == null) {
      out.push('Defina ao menos um limite de aulas: por dia, por semana ou por mês.');
    } else if (badInt(day, 10) || badInt(week, 50) || badInt(month, 200)) {
      out.push('Os limites de aulas precisam ser números inteiros a partir de 1.');
    } else if ((day && week && day > week) || (week && month && week > month) || (day && month && day > month)) {
      out.push('Confira os limites de aulas: o do dia não pode passar o da semana, nem o da semana passar o do mês.');
    }
  }
  if (d.day_use === 'limited' && (intOrNull(d.day_use_per_month) == null || badInt(intOrNull(d.day_use_per_month), 100))) {
    out.push('Informe quantos day uses por mês o plano inclui.');
  }
  if (!d.includes_classes && d.day_use === 'none') out.push('O plano precisa incluir aulas ou day use.');
  if (d.discount) {
    const pct = intOrNull(d.discount_percent);
    if (pct == null || badInt(pct, 90)) out.push('O desconto do primeiro mês vai de 1% a 90%.');
    if (d.discount_needs_term && months.length > 0 && months.every(m => m === 0)) {
      out.push('O desconto está só para períodos com fidelidade, mas o plano não tem nenhum.');
    }
  }
  return out;
}

/** Linha para gravar em membership_plans. Só chame sem erros. */
export function planRow(d: PlanDraft) {
  const classes = d.includes_classes;
  return {
    name: d.name.trim(),
    description: d.description.trim() || null,
    prices: sortPrices(d.prices.map(p => ({ months: Number(p.months), price: parseMoney(p.price) }))),
    includes_classes: classes,
    classes_per_day: classes ? intOrNull(d.classes_per_day) : null,
    classes_per_week: classes ? intOrNull(d.classes_per_week) : null,
    classes_per_month: classes ? intOrNull(d.classes_per_month) : null,
    sports: classes && d.sports.length ? d.sports : null,
    includes_day_use: d.day_use !== 'none',
    day_use_per_month: d.day_use === 'limited' ? intOrNull(d.day_use_per_month) : null,
    first_month_discount_percent: d.discount ? intOrNull(d.discount_percent) : null,
    first_month_discount_until: d.discount && d.discount_until ? d.discount_until : null,
    first_month_discount_needs_term: d.discount_needs_term,
    is_active: d.is_active,
  };
}

// ── Saldo do plano (etapa 2) ─────────────────────────────────────────────────

export type QuoteReason = 'not_accepted' | 'not_included' | 'sport' | 'after_end' | 'day' | 'week' | 'month';
/** Resposta de my_class_quote: o que o plano cobre deste curso / day use. */
export interface ClassQuote {
  membership_id: string;
  plan: string;
  kind: 'class' | 'day_use';
  total: number;
  covered: number;
  /** Valor das aulas sem saldo, sem a taxa. */
  due: number;
  sessions: { id: string; starts_at: string; covered: boolean; reason: QuoteReason | null }[];
}
export interface PlanUsage { session_id: string; lapsed_at: string | null; reverted_at: string | null }

/** Por que o plano não cobre (o primeiro motivo encontrado). */
export function quoteMissText(q: ClassQuote): string {
  const reason = q.sessions.find(s => !s.covered)?.reason;
  const day = q.kind === 'day_use';
  switch (reason) {
    case 'not_accepted': return `o clube não aceita planos neste ${day ? 'day use' : 'curso'}.`;
    case 'not_included': return `ele não inclui ${day ? 'day use' : 'aulas com professor'}.`;
    case 'sport': return 'ele não inclui esta modalidade.';
    case 'after_end': return 'a data é depois do fim do plano.';
    case 'day': return 'passa do limite de aulas por dia.';
    case 'week': return 'passa do limite de aulas por semana.';
    case 'month': return day ? 'seu saldo de day use do mês acabou.' : 'seu saldo de aulas do mês acabou.';
    default: return '';
  }
}

/** Resposta de membership_balance: quanto já foi usado. month_end é o dia em que o saldo recomeça. */
export interface PlanBalance { month_start: string; month_end: string; day: number; week: number; month: number; day_use: number }
export interface BalanceLine { label: string; left: number; limit: number }

export function balanceLines(t: PlanTerms, b: PlanBalance): BalanceLine[] {
  const out: BalanceLine[] = [];
  const add = (label: string, limit: number | null, used: number) => {
    if (limit) out.push({ label, limit, left: Math.max(limit - used, 0) });
  };
  if (t.includes_classes) {
    add('Aulas no mês', t.classes_per_month, b.month);
    add('Aulas nesta semana', t.classes_per_week, b.week);
    add('Aulas hoje', t.classes_per_day, b.day);
  }
  if (t.includes_day_use) add('Day use no mês', t.day_use_per_month, b.day_use);
  return out;
}

/** Uma linha para a Home: "3 de 9 aulas restantes no mês · day use ilimitado". */
export function balanceSummary(t: PlanTerms, b: PlanBalance): string {
  const parts: string[] = [];
  if (t.includes_classes) {
    const [limit, used, when] = t.classes_per_month ? [t.classes_per_month, b.month, 'no mês']
      : t.classes_per_week ? [t.classes_per_week, b.week, 'na semana'] : [t.classes_per_day ?? 0, b.day, 'hoje'];
    parts.push(`${Math.max(limit - used, 0)} de ${limit} ${limit === 1 ? 'aula restante' : 'aulas restantes'} ${when}`);
  }
  if (t.includes_day_use) {
    parts.push(t.day_use_per_month ? `${Math.max(t.day_use_per_month - b.day_use, 0)} de ${t.day_use_per_month} day use` : 'day use ilimitado');
  }
  return parts.join(' · ');
}

/** "19/12 às 14:00" (Brasília), de uma hora real. */
export const dueDeadlineLabel = (iso: string) =>
  new Date(iso).toLocaleString('pt-BR', { timeZone: 'America/Sao_Paulo', day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' }).replace(',', ' às');

/** "2027-01-14" → "14/01" */
export const shortDay = (d: string) => `${d.substring(8, 10)}/${d.substring(5, 7)}`;
