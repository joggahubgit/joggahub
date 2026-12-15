// Denunciar e bloquear: motivos e textos, iguais no site e no app
// (mobile/src/lib/shared.ts reexporta este arquivo). Os ids batem com o
// check de content_reports.reason e com a função report-content.

export const REPORT_REASONS = [
  { id: 'ofensivo', label: 'Conteúdo ofensivo ou impróprio' },
  { id: 'assedio', label: 'Assédio ou ameaça' },
  { id: 'spam', label: 'Spam ou propaganda' },
  { id: 'golpe', label: 'Golpe ou fraude' },
  { id: 'outro', label: 'Outro motivo' },
] as const;

export type ReportReason = (typeof REPORT_REASONS)[number]['id'];

export const REPORT_SENT_MESSAGE = 'Denúncia enviada. A equipe do JoggaHub analisa em até 24 horas.';
export const BLOCK_EXPLANATION = 'Você não verá mais as mensagens dessa pessoa no chat das partidas. Ela não é avisada.';
