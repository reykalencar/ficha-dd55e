import { handleSchedule } from '@vercel/schedules';

/**
 * Executa a cada 3 dias (definido em vercel.json) para impedir
 * que o projeto gratuito do Supabase entre em pausa por inatividade (7 dias).
 */
export const POST = handleSchedule(async (metadata) => {
  const supabaseUrl = process.env.SUPABASE_URL;
  const supabaseKey = process.env.SUPABASE_PUBLISHABLE_KEY || process.env.SUPABASE_ANON_KEY;

  if (!supabaseUrl || !supabaseKey) {
    throw new Error('Variáveis SUPABASE_URL e SUPABASE_PUBLISHABLE_KEY não configuradas na Vercel.');
  }

  const endpoint = `${supabaseUrl.replace(/\/$/, '')}/rest/v1/shared_sheets?select=code&limit=1`;

  const response = await fetch(endpoint, {
    method: 'GET',
    headers: {
      apikey: supabaseKey,
      Authorization: `Bearer ${supabaseKey}`,
      Accept: 'application/json',
    },
  });

  if (!response.ok) {
    const body = await response.text();
    throw new Error(`Falha no keep-alive do Supabase (${response.status}): ${body}`);
  }

  console.log(
    `[supabase-keepalive] OK (${metadata.executionId}) em ${metadata.scheduledAt.toISOString()}`
  );
});
