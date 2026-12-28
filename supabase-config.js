// Configuração pública do Supabase (publishable key é segura para o navegador quando protegida por RLS)
export const SUPABASE_URL = 'https://jhdftnocwoyrjdeaovbn.supabase.co';
export const SUPABASE_PUBLISHABLE_KEY = 'sb_publishable_gDDz56olYjW8PCN6BHDkWA_AefvEDWG';

const CONSONANTS = 'bdfgjkmnprstvz';
const VOWELS = 'aeiou';
const DIGITS = '23456789';

function randomChar(alphabet) {
  const arr = new Uint32Array(1);
  crypto.getRandomValues(arr);
  return alphabet[arr[0] % alphabet.length];
}

/**
 * Gera um código curto pronunciável e fácil de digitar/decorar (6 caracteres).
 * Padrão: CVCV + dígito(2-9) + consoante (ex.: "baku7m", "velu4p", "toro8n").
 * Combinações possíveis: 14 * 5 * 14 * 5 * 8 * 14 = 548.800 códigos únicos.
 */
export function generateShortCode() {
  return (
    randomChar(CONSONANTS) +
    randomChar(VOWELS) +
    randomChar(CONSONANTS) +
    randomChar(VOWELS) +
    randomChar(DIGITS) +
    randomChar(CONSONANTS)
  );
}

/**
 * Constrói a URL curta compartilhável para um código.
 * Em produção (http/https), usa /s/codigo; em arquivo local (file://), usa ficha.html?s=codigo.
 */
export function buildShareUrl(code) {
  if (window.location.protocol === 'file:') {
    const base = window.location.href.split('?')[0].split('#')[0];
    return `${base}?s=${code}`;
  }
  return `${window.location.origin}/s/${code}`;
}

function getHeaders(extra = {}) {
  return {
    apikey: SUPABASE_PUBLISHABLE_KEY,
    Authorization: `Bearer ${SUPABASE_PUBLISHABLE_KEY}`,
    'Content-Type': 'application/json',
    ...extra,
  };
}

/**
 * Salva uma cópia da ficha no Supabase com um código curto pronunciável.
 * Em caso de colisão (HTTP 409), tenta novamente até 5 vezes.
 */
export async function shareSheetToCloud(character) {
  const cleanPayload = JSON.parse(JSON.stringify(character));
  const charName = (cleanPayload.name || 'Sem Nome').slice(0, 120);

  for (let attempt = 0; attempt < 5; attempt++) {
    const code = generateShortCode();
    const res = await fetch(`${SUPABASE_URL}/rest/v1/shared_sheets`, {
      method: 'POST',
      headers: getHeaders({ Prefer: 'return=minimal' }),
      body: JSON.stringify({
        code,
        character_name: charName,
        payload: cleanPayload,
      }),
    });

    if (res.ok) {
      return {
        code,
        url: buildShareUrl(code),
      };
    }

    // 409 Conflict = código já existe; tentar outro
    if (res.status !== 409) {
      const errText = await res.text();
      throw new Error(`Erro ao salvar ficha na nuvem (${res.status}): ${errText}`);
    }
  }

  throw new Error('Não foi possível gerar um código único. Tente novamente.');
}

/**
 * Busca uma ficha compartilhada no Supabase pelo código curto.
 */
export async function fetchSharedSheet(rawCode) {
  const code = String(rawCode || '').trim().toLowerCase();
  if (!/^[a-z0-9]{4,12}$/.test(code)) {
    throw new Error('Código inválido. Use apenas letras e números (ex.: baku7m).');
  }

  const res = await fetch(
    `${SUPABASE_URL}/rest/v1/shared_sheets?code=eq.${encodeURIComponent(code)}&select=code,character_name,payload,created_at,updated_at`,
    {
      method: 'GET',
      headers: getHeaders({ Accept: 'application/json' }),
    }
  );

  if (!res.ok) {
    const errText = await res.text();
    throw new Error(`Erro ao buscar ficha (${res.status}): ${errText}`);
  }

  const rows = await res.json();
  if (!rows || rows.length === 0) {
    throw new Error(`Nenhuma ficha encontrada com o código "${code}".`);
  }

  return rows[0];
}

/**
 * Atualiza uma ficha já existente no Supabase pelo código curto (sincronização entre dispositivos).
 */
export async function updateSharedSheet(rawCode, character) {
  const code = String(rawCode || '').trim().toLowerCase();
  if (!/^[a-z0-9]{4,12}$/.test(code)) {
    throw new Error('Código inválido para atualização.');
  }

  const cleanPayload = JSON.parse(JSON.stringify(character));
  const charName = (cleanPayload.name || 'Sem Nome').slice(0, 120);
  const nowIso = new Date().toISOString();

  const res = await fetch(
    `${SUPABASE_URL}/rest/v1/shared_sheets?code=eq.${encodeURIComponent(code)}&select=code,updated_at`,
    {
      method: 'PATCH',
      headers: getHeaders({ Prefer: 'return=representation' }),
      body: JSON.stringify({
        character_name: charName,
        payload: cleanPayload,
        updated_at: nowIso,
      }),
    }
  );

  if (!res.ok) {
    const errText = await res.text();
    throw new Error(`Erro ao sincronizar ficha (${res.status}): ${errText}`);
  }

  const rows = await res.json();
  if (!rows || rows.length === 0) {
    throw new Error(`Código "${code}" não encontrado na nuvem.`);
  }

  return rows[0];
}
