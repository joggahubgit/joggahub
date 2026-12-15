// Chaves liga/desliga do app.

// Aulas (cursos do clube). Ligado só onde EXPO_PUBLIC_CLASSES_ENABLED=true
// (mobile/.env → staging). Em produção fica desligado até as aulas serem
// publicadas lá. Lido com acesso estático (EXPO_PUBLIC_* é embutido no build).
export const CLASSES_ENABLED = process.env.EXPO_PUBLIC_CLASSES_ENABLED === 'true';

// Login com Google (e Apple, no iPhone). Ligar só depois de liberar
// joggahub://auth/callback e cadastrar a Apple no Supabase do ambiente.
export const SOCIAL_LOGIN_ENABLED = process.env.EXPO_PUBLIC_SOCIAL_LOGIN === 'true';
