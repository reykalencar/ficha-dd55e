import { SKILLS_CONFIG, WEAPON_MASTERIES, SPELL_LEVELS, createNewCharacter } from './data-defaults.js';
import { shareSheetToCloud, fetchSharedSheet, updateSharedSheet, buildShareUrl } from './supabase-config.js';

const STORAGE_KEY = 'dd5e_characters_v2024';
const ACTIVE_CHAR_KEY = 'dd5e_active_id';
const THEME_KEY = 'dd5e_theme_preference';

// Estado global da aplicação
let characters = [];
let currentChar = null;
const openDrawers = new Set(['str', 'dex', 'int', 'wis', 'cha']); // Por padrão abertos para visualização rápida

const ATTR_NAMES = {
  str: { short: 'FOR', full: 'Força' },
  dex: { short: 'DES', full: 'Destreza' },
  con: { short: 'CON', full: 'Constituição' },
  int: { short: 'INT', full: 'Inteligência' },
  wis: { short: 'SAB', full: 'Sabedoria' },
  cha: { short: 'CAR', full: 'Carisma' },
};

// ==========================================
// INICIALIZAÇÃO & PERSISTÊNCIA LOCALSTORAGE
// ==========================================

function initApp() {
  initTheme();
  loadFromStorage();
  setupEventListeners();
  renderAll();
  checkSharedCodeInUrl();
}

function initTheme() {
  const savedTheme = localStorage.getItem(THEME_KEY) || 'modern';
  applyTheme(savedTheme, false);
  const selector = document.getElementById('theme-selector');
  if (selector) {
    selector.value = savedTheme;
    selector.addEventListener('change', (e) => {
      applyTheme(e.target.value, true);
    });
  }
}

function applyTheme(theme, notify = true) {
  if (theme === 'bg3') {
    document.body.classList.add('theme-bg3');
  } else {
    document.body.classList.remove('theme-bg3');
  }
  localStorage.setItem(THEME_KEY, theme);
  if (notify) {
    showToast(theme === 'bg3' ? '👑 Tema Baldur\'s Gate 3 ativado!' : '⚔️ Tema Moderno (Grimório) ativado!', 'info');
  }
}

function loadFromStorage() {
  try {
    const data = localStorage.getItem(STORAGE_KEY);
    if (data) {
      characters = JSON.parse(data);
    }
  } catch (err) {
    console.error('Erro ao ler localStorage:', err);
    characters = [];
  }

  if (!characters || characters.length === 0) {
    const defaultChar = createNewCharacter();
    characters = [defaultChar];
    saveToStorage();
  }

  const activeId = localStorage.getItem(ACTIVE_CHAR_KEY);
  currentChar = characters.find(c => c.id === activeId) || characters[0];
}

function saveToStorage({ syncCloud = true } = {}) {
  try {
    if (currentChar) {
      currentChar.updatedAt = new Date().toISOString();
      const idx = characters.findIndex(c => c.id === currentChar.id);
      if (idx !== -1) {
        characters[idx] = currentChar;
      } else {
        characters.push(currentChar);
      }
    }
    localStorage.setItem(STORAGE_KEY, JSON.stringify(characters));
    if (currentChar) {
      localStorage.setItem(ACTIVE_CHAR_KEY, currentChar.id);
    }
    if (syncCloud && currentChar?.shareCode) {
      scheduleCloudSync(currentChar);
    } else {
      flashSaveStatus(currentChar?.shareCode ? 'synced' : 'local');
    }
  } catch (err) {
    console.error('Erro ao salvar no localStorage:', err);
    showToast('Erro ao salvar no navegador', 'error');
  }
}

function flashSaveStatus(mode = 'local') {
  const statusEl = document.getElementById('save-status');
  if (!statusEl) return;
  const textEl = statusEl.querySelector('.save-text');

  statusEl.classList.remove('is-syncing', 'is-error');
  if (mode === 'syncing') {
    statusEl.classList.add('is-syncing');
    if (textEl) textEl.textContent = 'Sincronizando…';
    statusEl.title = 'Salvando alterações na nuvem...';
    statusEl.style.opacity = '1';
    return;
  }
  if (mode === 'error') {
    statusEl.classList.add('is-error');
    if (textEl) textEl.textContent = 'Só local';
    statusEl.title = 'Salvo localmente (não foi possível sincronizar agora)';
    statusEl.style.opacity = '1';
    return;
  }
  if (mode === 'synced') {
    if (textEl) textEl.textContent = 'Sincronizado';
    statusEl.title = 'Salvo localmente e na nuvem';
  } else {
    if (textEl) textEl.textContent = 'Salvo';
    statusEl.title = 'Salvo automaticamente no navegador';
  }
  statusEl.style.opacity = '1';
  clearTimeout(window._saveTimer);
  window._saveTimer = setTimeout(() => {
    statusEl.style.opacity = '0.7';
  }, 1800);
}

let _cloudSyncTimer = null;
let _pendingSyncChar = null;
let _isPullingFromCloud = false;

function scheduleCloudSync(targetChar) {
  if (!targetChar || !targetChar.shareCode) return;
  _pendingSyncChar = targetChar;
  flashSaveStatus('syncing');
  clearTimeout(_cloudSyncTimer);
  _cloudSyncTimer = setTimeout(() => {
    flushCloudSync();
  }, 1000);
}

async function flushCloudSync() {
  const charToSync = _pendingSyncChar;
  if (!charToSync || !charToSync.shareCode) return;
  _pendingSyncChar = null;

  try {
    const updated = await updateSharedSheet(charToSync.shareCode, charToSync);
    charToSync.shareUpdatedAt = updated.updated_at || new Date().toISOString();
    saveToStorage({ syncCloud: false });
    if (currentChar && currentChar.id === charToSync.id) {
      flashSaveStatus('synced');
    }
  } catch (err) {
    console.error('Erro ao sincronizar com Supabase:', err);
    if (currentChar && currentChar.id === charToSync.id) {
      flashSaveStatus('error');
    }
  }
}

async function pullLatestFromCloudIfNewer(targetChar, { notify = false } = {}) {
  if (!targetChar || !targetChar.shareCode || _pendingSyncChar || _isPullingFromCloud) return;
  _isPullingFromCloud = true;
  try {
    const remote = await fetchSharedSheet(targetChar.shareCode);
    const remoteTime = new Date(remote.updated_at || remote.created_at || 0).getTime();
    const localTime = new Date(targetChar.shareUpdatedAt || targetChar.updatedAt || 0).getTime();
    if (remote.payload && remoteTime > localTime + 500) {
      const merged = JSON.parse(JSON.stringify(remote.payload));
      merged.id = targetChar.id;
      merged.shareCode = remote.code;
      merged.shareUpdatedAt = remote.updated_at || remote.created_at;
      const idx = characters.findIndex(c => c.id === targetChar.id);
      if (idx !== -1) characters[idx] = merged;
      if (currentChar && currentChar.id === targetChar.id) {
        currentChar = merged;
        saveToStorage({ syncCloud: false });
        renderAll();
        if (notify) {
          showToast(`Ficha "${merged.name || remote.code}" atualizada da nuvem!`, 'info');
        }
      }
    }
  } catch (err) {
    console.warn('Não foi possível verificar atualização na nuvem:', err?.message || err);
  } finally {
    _isPullingFromCloud = false;
  }
}

// ==========================================
// CÁLCULOS D&D 5.5e (2024)
// ==========================================

function calcMod(score) {
  return Math.floor(((score || 10) - 10) / 2);
}

function formatMod(mod) {
  return mod >= 0 ? `+${mod}` : `${mod}`;
}

function getProfBonus(level) {
  const lvl = parseInt(level, 10) || 1;
  return Math.floor((lvl - 1) / 4) + 2;
}

// ==========================================
// RENDERIZAÇÃO COMPLETA DA INTERFACE
// ==========================================

function renderAll() {
  if (!currentChar) return;
  renderCharSelector();
  renderShortLinkUI();
  renderHeroStats();
  renderAttributesAndSaves();
  renderSkills();
  renderCombatCard();
  renderAttacks();
  renderSpellcasting();
  renderFeatures();
  renderInventory();
  renderNotes();
}

function renderCharSelector() {
  const selector = document.getElementById('char-selector');
  selector.innerHTML = '';
  characters.forEach(c => {
    const opt = document.createElement('option');
    opt.value = c.id;
    opt.textContent = `${c.name || 'Sem nome'} (Nv ${c.level || 1} ${c.characterClass || ''})`;
    if (c.id === currentChar.id) opt.selected = true;
    selector.appendChild(opt);
  });
}

function renderHeroStats() {
  // Inputs do Cabeçalho
  document.getElementById('char-name').value = currentChar.name || '';
  document.getElementById('char-species').value = currentChar.species || '';
  document.getElementById('char-class').value = currentChar.characterClass || '';
  document.getElementById('char-level').value = currentChar.level || 1;
  document.getElementById('char-subclass').value = currentChar.subclass || '';
  document.getElementById('char-background').value = currentChar.background || '';
  document.getElementById('char-origin-feat').value = currentChar.originFeat || '';
  document.getElementById('char-alignment').value = currentChar.alignment || '';
  document.getElementById('char-exp').value = currentChar.experience || 0;

  // Badges
  const prof = getProfBonus(currentChar.level);
  document.getElementById('badge-proficiency').textContent = `+${prof}`;

  document.getElementById('char-ac').value = currentChar.armorClass ?? 15;
  document.getElementById('char-speed').value = currentChar.speed || '9m (30ft)';

  const dexMod = calcMod(currentChar.attributes.dex);
  const initBonus = currentChar.initiativeBonusOverride !== null ? currentChar.initiativeBonusOverride : dexMod;
  document.getElementById('btn-roll-initiative').textContent = formatMod(initBonus);

  // Percepção Passiva
  const wisMod = calcMod(currentChar.attributes.wis);
  const percProf = currentChar.skills.perception || 0;
  const passivePerc = 10 + wisMod + (percProf * prof);
  document.getElementById('badge-passive-perception').textContent = passivePerc;

  // Inspiração Heroica (2024)
  const inspirationCard = document.getElementById('heroic-inspiration-card');
  if (currentChar.heroicInspiration) {
    inspirationCard.classList.add('active');
  } else {
    inspirationCard.classList.remove('active');
  }

  // Exaustão
  document.getElementById('char-exhaustion').value = currentChar.exhaustionLevel || 0;
  updateExhaustionBadge();
}

function updateExhaustionBadge() {
  const el = document.getElementById('exhaustion-penalty-text');
  const level = currentChar.exhaustionLevel || 0;
  if (level === 0) {
    el.textContent = 'Nível 0 (Normal)';
    el.style.color = 'var(--text-muted)';
  } else if (level === 6) {
    el.textContent = 'Nível 6: Morte!';
    el.style.color = 'var(--crimson-primary)';
  } else {
    el.textContent = `Nível ${level} (-${level * 2} em d20, -${level * 1.5}m vel)`;
    el.style.color = 'var(--gold-primary)';
  }
}

// ------------------------------------------
// Atributos & Perícias Integradas em Drawer
// ------------------------------------------
function renderAttributesAndSaves() {
  const container = document.getElementById('attributes-container');
  if (!container) return;
  container.innerHTML = '';
  const profBonus = getProfBonus(currentChar.level);

  Object.entries(ATTR_NAMES).forEach(([key, label]) => {
    const score = currentChar.attributes[key] ?? 10;
    const mod = calcMod(score);
    const hasSaveProf = !!currentChar.savingThrows[key];
    const saveBonus = mod + (hasSaveProf ? profBonus : 0);

    // Perícias associadas a este atributo
    const attrSkills = SKILLS_CONFIG.filter(s => s.attr === key);
    let profCount = 0;
    attrSkills.forEach(s => {
      if ((currentChar.skills[s.id] || 0) > 0) profCount++;
    });

    const isOpen = openDrawers.has(key);

    const wrapper = document.createElement('div');
    wrapper.className = `attr-card-wrapper ${isOpen ? 'open' : ''}`;
    wrapper.setAttribute('data-attr-key', key);

    let drawerContentHtml = '';
    if (attrSkills.length > 0) {
      drawerContentHtml = `
        <div class="drawer-skills-list">
          ${attrSkills.map(sk => {
            const profLevel = currentChar.skills[sk.id] || 0;
            const totalBonus = mod + (profLevel * profBonus);
            let profClass = '';
            if (profLevel === 1) profClass = 'prof';
            if (profLevel === 2) profClass = 'expert';

            return `
              <div class="skill-row" style="padding: 4px 6px;">
                <div class="skill-left">
                  <span class="skill-prof-indicator ${profClass}" data-skill-toggle="${sk.id}" title="Alternar: Normal → Proficiente → Especialista"></span>
                  <span style="font-weight: 500; font-size: 13px;">${sk.name}</span>
                </div>
                <button class="skill-roll-btn" data-skill-roll="${sk.id}" style="font-size: 12px; padding: 2px 6px;" title="Rolar teste de ${sk.name}">
                  ${formatMod(totalBonus)} 🎲
                </button>
              </div>
            `;
          }).join('')}
        </div>
      `;
    } else {
      drawerContentHtml = `
        <div class="drawer-empty-msg">
          Constituição não possui perícias associadas. Usado para Pontos de Vida, Testes de Concentração e Vigor.
        </div>
      `;
    }

    wrapper.innerHTML = `
      <div class="attr-box-header">
        <div class="attr-title-group">
          <button class="attr-toggle-btn" data-attr-drawer-toggle="${key}" type="button" title="Clique para abrir ou fechar o Drawer de Perícias">
            <span class="attr-chevron">▸</span>
            <span>${label.full} (${label.short})</span>
            ${attrSkills.length > 0 ? `
              <span class="attr-skills-badge ${profCount > 0 ? 'has-prof' : ''}">
                ${attrSkills.length} períc.${profCount > 0 ? ` (${profCount} prof)` : ''}
              </span>
            ` : `
              <span class="attr-skills-badge">Salv. & Vigor</span>
            `}
          </button>
          
          <div class="attr-score-row">
            <input type="number" class="attr-score-input" data-attr="${key}" value="${score}" min="1" max="30" title="Pontuação">
            <label class="attr-save" title="Proficiência em Salvaguarda">
              <input type="checkbox" data-save="${key}" ${hasSaveProf ? 'checked' : ''}>
              <span>Salv: <strong>${formatMod(saveBonus)}</strong></span>
            </label>
          </div>
        </div>

        <button class="attr-mod-btn" data-attr-roll="${key}" title="Rolar Teste de ${label.full}">
          ${formatMod(mod)}
        </button>
      </div>

      <div class="attr-skills-drawer">
        ${drawerContentHtml}
      </div>
    `;

    container.appendChild(wrapper);
  });

  updateToggleAllButtonText();
}

function updateToggleAllButtonText() {
  const btn = document.getElementById('btn-toggle-all-drawers');
  if (!btn) return;
  if (openDrawers.size >= 5) {
    btn.textContent = '▴ Fechar Todas';
  } else {
    btn.textContent = '▾ Abrir Todas';
  }
}

// Para manter compatibilidade onde for chamado
function renderSkills() {
  renderAttributesAndSaves();
}

// ------------------------------------------
// Combate, PV e Sobrevivência
// ------------------------------------------
function renderCombatCard() {
  const current = currentChar.hp.current ?? 10;
  const max = Math.max(1, currentChar.hp.max ?? 10);
  const temp = currentChar.hp.temp ?? 0;

  document.getElementById('hp-current').value = current;
  document.getElementById('hp-max').value = max;
  document.getElementById('hp-temp').value = temp;

  // Atualizar Barra de Vida Visual
  updateHpVisualBar(current, max, temp);

  document.getElementById('hd-total').value = currentChar.hitDice.total || '1d10';
  document.getElementById('hd-used').value = currentChar.hitDice.used || 0;

  for (let i = 1; i <= 3; i++) {
    document.getElementById(`death-s-${i}`).checked = (currentChar.deathSaves.successes >= i);
    document.getElementById(`death-f-${i}`).checked = (currentChar.deathSaves.failures >= i);
  }
}

function updateHpVisualBar(current, max, temp) {
  const fillEl = document.getElementById('hp-bar-fill');
  const tempEl = document.getElementById('hp-bar-temp');
  const labelEl = document.getElementById('hp-bar-label');

  const currentPct = Math.min(100, Math.max(0, (current / max) * 100));
  const tempPct = Math.min(100, (temp / max) * 100);

  if (fillEl) {
    fillEl.style.width = `${currentPct}%`;
    // Transição de cor dinâmica conforme a vida cai
    if (currentPct <= 25) {
      fillEl.style.background = 'linear-gradient(90deg, #b91c1c 0%, #ef4444 100%)';
    } else if (currentPct <= 50) {
      fillEl.style.background = 'linear-gradient(90deg, #d97706 0%, #f59e0b 100%)';
    } else {
      fillEl.style.background = 'linear-gradient(90deg, #ef4444 0%, #10b981 100%)';
    }
  }

  if (tempEl) {
    tempEl.style.width = `${tempPct}%`;
  }

  if (labelEl) {
    labelEl.textContent = `${current} / ${max} PV ${temp > 0 ? `(+${temp} temp)` : ''}`;
  }
}

// ------------------------------------------
// Ataques & Weapon Masteries (2024)
// ------------------------------------------
function renderAttacks() {
  const container = document.getElementById('attacks-list-container');
  container.innerHTML = '';

  if (!currentChar.attacks || currentChar.attacks.length === 0) {
    container.innerHTML = '<div style="font-size: 13px; color: var(--text-dim); text-align: center; padding: 16px;">Nenhuma arma ou ataque adicionado ainda.</div>';
    return;
  }

  currentChar.attacks.forEach((atk, idx) => {
    const card = document.createElement('div');
    card.className = 'attack-card';

    // Opções de maestria
    const masteryOptions = WEAPON_MASTERIES.map(m => 
      `<option value="${m.name}" ${atk.mastery === m.name ? 'selected' : ''}>${m.name}</option>`
    ).join('');

    const masteryObj = WEAPON_MASTERIES.find(m => m.name === atk.mastery);
    const masteryDesc = masteryObj ? masteryObj.desc : '';

    card.innerHTML = `
      <div class="attack-header">
        <input type="text" class="input-field" style="font-weight:700; max-width: 200px;" data-atk-field="name" data-atk-idx="${idx}" value="${atk.name || ''}" placeholder="Nome da Arma">
        <div style="display:flex; gap: 6px;">
          <button class="btn btn-primary" style="padding: 4px 8px; font-size: 11px;" data-atk-roll="${idx}">
            🎲 Atacar (${atk.bonus || '+0'})
          </button>
          <button class="btn btn-danger btn-icon" data-atk-delete="${idx}" title="Excluir Arma">✕</button>
        </div>
      </div>

      <div class="attack-inputs-grid">
        <div class="input-group">
          <label class="input-label">Bônus de Ataque</label>
          <input type="text" class="input-field" data-atk-field="bonus" data-atk-idx="${idx}" value="${atk.bonus || '+0'}">
        </div>
        <div class="input-group">
          <label class="input-label">Dano & Tipo</label>
          <input type="text" class="input-field" data-atk-field="damage" data-atk-idx="${idx}" value="${atk.damage || '1d8'}">
        </div>
        <div class="input-group">
          <label class="input-label">Maestria de Arma (2024)</label>
          <select class="input-field" data-atk-field="mastery" data-atk-idx="${idx}">
            ${masteryOptions}
          </select>
        </div>
      </div>

      ${atk.mastery && atk.mastery !== 'Nenhuma' ? `
        <div style="font-size: 11px; color: var(--gold-primary); background: rgba(245, 158, 11, 0.08); padding: 4px 8px; border-radius: 4px; margin-bottom: 6px;">
          <strong>Propriedade de Maestria:</strong> ${masteryDesc}
        </div>
      ` : ''}

      <div class="input-group">
        <input type="text" class="input-field" style="font-size: 12px;" data-atk-field="notes" data-atk-idx="${idx}" value="${atk.notes || ''}" placeholder="Alcance, propriedades (Versátil, Leve, Munição, etc.)">
      </div>
    `;

    container.appendChild(card);
  });
}

// ------------------------------------------
// Magias (Spells)
// ------------------------------------------
function renderSpellcasting() {
  document.getElementById('spell-ability-select').value = currentChar.spellcasting.ability || 'int';

  const prof = getProfBonus(currentChar.level);
  const abilityMod = calcMod(currentChar.attributes[currentChar.spellcasting.ability || 'int']);
  
  const dc = 8 + prof + abilityMod;
  const atkBonus = prof + abilityMod;

  document.getElementById('spell-save-dc').textContent = dc;
  document.getElementById('spell-attack-bonus').textContent = formatMod(atkBonus);

  // Slots de Magia 1 a 9
  const slotsContainer = document.getElementById('spell-slots-container');
  slotsContainer.innerHTML = '';

  for (let lvl = 1; lvl <= 9; lvl++) {
    const slotData = currentChar.spellcasting.slots[lvl] || { total: 0, used: 0 };
    const row = document.createElement('div');
    row.className = 'spell-slot-tracker';

    let checkboxesHtml = '';
    for (let c = 0; c < slotData.total; c++) {
      const isUsed = c < slotData.used;
      checkboxesHtml += `<input type="checkbox" data-slot-level="${lvl}" data-slot-index="${c}" ${isUsed ? 'checked' : ''} title="Marcar slot usado">`;
    }

    row.innerHTML = `
      <div style="display:flex; align-items:center; gap: 8px;">
        <span style="font-weight:700; width: 65px;">${lvl}º Círculo</span>
        <input type="number" min="0" max="8" style="width: 44px; padding: 2px 4px;" class="input-field" data-slot-total="${lvl}" value="${slotData.total}">
      </div>
      <div class="slot-checkboxes">
        ${checkboxesHtml || '<span style="font-size: 11px; color: var(--text-dim);">Sem espaços</span>'}
      </div>
    `;
    slotsContainer.appendChild(row);
  }

  renderSpellsList();
}

function renderSpellsList() {
  const container = document.getElementById('spells-list-container');
  container.innerHTML = '';
  const filter = document.getElementById('spell-filter-level').value;

  const spells = currentChar.spellcasting.spells || [];
  const filtered = filter === 'all' ? spells : spells.filter(s => s.level.toString() === filter);

  if (filtered.length === 0) {
    container.innerHTML = '<div style="font-size: 13px; color: var(--text-dim); text-align: center; padding: 16px;">Nenhuma magia adicionada neste círculo.</div>';
    return;
  }

  filtered.forEach((spell) => {
    const card = document.createElement('div');
    card.className = 'spell-card';

    const levelObj = SPELL_LEVELS.find(l => l.level === spell.level);
    const levelName = levelObj ? levelObj.name : `${spell.level}º Círculo`;

    card.innerHTML = `
      <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom: 6px;">
        <div style="display:flex; align-items:center; gap: 8px;">
          <input type="checkbox" data-spell-prep="${spell.id}" ${spell.prepared ? 'checked' : ''} title="Magia Preparada">
          <input type="text" class="input-field" style="font-weight:700; width: 180px;" data-spell-field="name" data-spell-id="${spell.id}" value="${spell.name || ''}" placeholder="Nome da Magia">
          <span style="font-size: 11px; color: var(--gold-primary);">${levelName}</span>
        </div>
        <button class="btn btn-danger btn-icon" data-spell-delete="${spell.id}">✕</button>
      </div>

      <div style="display:grid; grid-template-columns: repeat(auto-fit, minmax(110px, 1fr)); gap: 6px; margin-bottom: 6px;">
        <input type="text" class="input-field" style="font-size: 11px;" data-spell-field="castingTime" data-spell-id="${spell.id}" value="${spell.castingTime || ''}" placeholder="Conjuração (1 Ação)">
        <input type="text" class="input-field" style="font-size: 11px;" data-spell-field="range" data-spell-id="${spell.id}" value="${spell.range || ''}" placeholder="Alcance (18m)">
        <input type="text" class="input-field" style="font-size: 11px;" data-spell-field="duration" data-spell-id="${spell.id}" value="${spell.duration || ''}" placeholder="Duração (Instantâneo)">
        <input type="text" class="input-field" style="font-size: 11px;" data-spell-field="components" data-spell-id="${spell.id}" value="${spell.components || ''}" placeholder="Componentes (V, S, M)">
      </div>

      <textarea class="input-field" rows="2" style="font-size: 12px; resize: vertical;" data-spell-field="notes" data-spell-id="${spell.id}" placeholder="Descrição ou efeitos da magia...">${spell.notes || ''}</textarea>
    `;

    container.appendChild(card);
  });
}

// ------------------------------------------
// Habilidades, Talentos & Proficiências
// ------------------------------------------
function renderFeatures() {
  const container = document.getElementById('features-list-container');
  container.innerHTML = '';

  const features = currentChar.features || [];
  if (features.length === 0) {
    container.innerHTML = '<div style="font-size: 13px; color: var(--text-dim); text-align: center; padding: 16px;">Nenhuma característica adicionada.</div>';
  } else {
    features.forEach((feat) => {
      const card = document.createElement('div');
      card.className = 'card';
      card.style.marginBottom = '10px';
      card.innerHTML = `
        <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom: 6px;">
          <div style="display:flex; gap: 8px; flex: 1;">
            <input type="text" class="input-field" style="font-weight:700; max-width: 240px;" data-feat-field="name" data-feat-id="${feat.id}" value="${feat.name || ''}" placeholder="Nome do Talento / Recurso">
            <input type="text" class="input-field" style="max-width: 200px; font-size:12px;" data-feat-field="source" data-feat-id="${feat.id}" value="${feat.source || ''}" placeholder="Origem (ex: Espécie, Feat, Nv 2)">
          </div>
          <button class="btn btn-danger btn-icon" data-feat-delete="${feat.id}">✕</button>
        </div>
        <textarea class="input-field" rows="2" style="font-size: 12px; resize: vertical;" data-feat-field="desc" data-feat-id="${feat.id}" placeholder="Detalhes da habilidade...">${feat.desc || ''}</textarea>
      `;
      container.appendChild(card);
    });
  }

  // Proficiências
  document.getElementById('prof-armor').value = currentChar.proficiencies.armor || '';
  document.getElementById('prof-weapons').value = currentChar.proficiencies.weapons || '';
  document.getElementById('prof-tools').value = currentChar.proficiencies.tools || '';
  document.getElementById('prof-languages').value = currentChar.proficiencies.languages || '';
}

// ------------------------------------------
// Inventário & Riquezas
// ------------------------------------------
function renderInventory() {
  // Moedas
  document.getElementById('coin-cp').value = currentChar.currency.cp || 0;
  document.getElementById('coin-sp').value = currentChar.currency.sp || 0;
  document.getElementById('coin-ep').value = currentChar.currency.ep || 0;
  document.getElementById('coin-gp').value = currentChar.currency.gp || 0;
  document.getElementById('coin-pp').value = currentChar.currency.pp || 0;

  // Attunement
  const attContainer = document.getElementById('attunement-container');
  attContainer.innerHTML = '';
  for (let i = 0; i < 3; i++) {
    const att = currentChar.attunement[i] || { name: '', active: false };
    const row = document.createElement('div');
    row.style.display = 'flex';
    row.style.alignItems = 'center';
    row.style.gap = '8px';
    row.innerHTML = `
      <input type="checkbox" data-att-active="${i}" ${att.active ? 'checked' : ''} title="Sintonizado">
      <input type="text" class="input-field" style="font-size:12px;" data-att-name="${i}" value="${att.name || ''}" placeholder="Item Mágico Sintonizado ${i + 1}">
    `;
    attContainer.appendChild(row);
  }

  // Lista de Itens
  const invContainer = document.getElementById('inventory-list-container');
  invContainer.innerHTML = '';
  const items = currentChar.inventory || [];

  if (items.length === 0) {
    invContainer.innerHTML = '<div style="font-size: 13px; color: var(--text-dim); text-align: center; padding: 16px;">Mochila vazia. Adicione itens acima.</div>';
    return;
  }

  items.forEach((item) => {
    const row = document.createElement('div');
    row.style.display = 'flex';
    row.style.alignItems = 'center';
    row.style.gap = '8px';
    row.style.marginBottom = '6px';
    row.style.background = 'var(--bg-input)';
    row.style.padding = '6px 8px';
    row.style.borderRadius = 'var(--radius-sm)';

    row.innerHTML = `
      <input type="checkbox" data-item-field="equipped" data-item-id="${item.id}" ${item.equipped ? 'checked' : ''} title="Equipado">
      <input type="text" class="input-field" style="flex: 2; font-weight: 500;" data-item-field="name" data-item-id="${item.id}" value="${item.name || ''}" placeholder="Nome do Item">
      <input type="number" class="input-field" style="width: 60px; text-align:center;" data-item-field="quantity" data-item-id="${item.id}" value="${item.quantity || 1}" min="1" title="Quantidade">
      <input type="text" class="input-field" style="width: 80px;" data-item-field="weight" data-item-id="${item.id}" value="${item.weight || ''}" placeholder="Peso">
      <button class="btn btn-danger btn-icon" data-item-delete="${item.id}">✕</button>
    `;
    invContainer.appendChild(row);
  });
}

// ------------------------------------------
// Notas & Roleplay
// ------------------------------------------
function renderNotes() {
  document.getElementById('note-personality').value = currentChar.notes.personality || '';
  document.getElementById('note-ideals').value = currentChar.notes.ideals || '';
  document.getElementById('note-bonds').value = currentChar.notes.bonds || '';
  document.getElementById('note-flaws').value = currentChar.notes.flaws || '';
  document.getElementById('note-appearance').value = currentChar.notes.appearance || '';
  document.getElementById('note-general').value = currentChar.notes.general || '';
}

// ==========================================
// ROLADOR DE DADOS & TOAST NOTIFICATION
// ==========================================

function rollDie(sides) {
  return Math.floor(Math.random() * sides) + 1;
}

function showToast(title, type = 'info', detail = '') {
  const container = document.getElementById('toast-container');
  const toast = document.createElement('div');
  toast.className = 'toast';

  if (type === 'crit') {
    toast.style.borderLeftColor = 'var(--gold-primary)';
    toast.style.background = '#271f0c';
  } else if (type === 'fumble') {
    toast.style.borderLeftColor = 'var(--crimson-primary)';
    toast.style.background = '#290f14';
  } else if (type === 'error') {
    toast.style.borderLeftColor = 'var(--crimson-primary)';
  }

  toast.innerHTML = `
    <div>
      <div style="font-weight: 700; font-size: 14px;">${title}</div>
      ${detail ? `<div style="font-size: 12px; color: var(--text-muted); margin-top: 2px;">${detail}</div>` : ''}
    </div>
  `;

  container.appendChild(toast);
  setTimeout(() => {
    toast.style.opacity = '0';
    toast.style.transition = 'opacity 0.3s ease';
    setTimeout(() => toast.remove(), 300);
  }, 3500);
}

function performD20Roll(label, bonus = 0) {
  const roll = rollDie(20);
  const total = roll + bonus;
  const exhaustion = currentChar.exhaustionLevel || 0;
  const exhaustPenalty = exhaustion * 2;
  const finalTotal = total - exhaustPenalty;

  let type = 'info';
  let title = `${label}: ${finalTotal}`;
  let detail = `Dado: [${roll}] ${formatMod(bonus)}`;

  if (exhaustPenalty > 0) {
    detail += ` - Exaustão Nv ${exhaustion} (-${exhaustPenalty})`;
  }

  if (roll === 20) {
    type = 'crit';
    title = `🌟 20 NATURAL! ${label}: ${finalTotal}`;
    detail += ' (Sucesso Crítico!)';
  } else if (roll === 1) {
    type = 'fumble';
    title = `💀 1 NATURAL! ${label}: ${finalTotal}`;
    detail += ' (Falha Crítica!)';
  }

  showToast(title, type, detail);
}

// ==========================================
// CONFIGURAÇÃO DE EVENT LISTENERS
// ==========================================

function setupEventListeners() {
  // Troca de Abas
  document.querySelectorAll('.tab-btn').forEach(btn => {
    btn.addEventListener('click', () => {
      document.querySelectorAll('.tab-btn').forEach(b => b.classList.remove('active'));
      document.querySelectorAll('.tab-content').forEach(c => c.classList.remove('active'));
      btn.classList.add('active');
      const targetId = btn.getAttribute('data-tab');
      document.getElementById(targetId)?.classList.add('active');
    });
  });

  // Troca de Personagem Ativo
  document.getElementById('char-selector').addEventListener('change', (e) => {
    const target = characters.find(c => c.id === e.target.value);
    if (target) {
      currentChar = target;
      saveToStorage({ syncCloud: false });
      renderAll();
      showToast(`Personagem alterado: ${currentChar.name}`);
      if (currentChar.shareCode) {
        pullLatestFromCloudIfNewer(currentChar, { notify: true });
      }
    }
  });

  // Criar Novo Personagem (já gera e salva o link curto automaticamente!)
  document.getElementById('btn-new-char').addEventListener('click', () => {
    const newChar = createNewCharacter();
    characters.push(newChar);
    currentChar = newChar;
    saveToStorage({ syncCloud: false });
    renderAll();
    showToast('Nova ficha criada! Gerando link curto...', 'info');
    autoCreateShortLinkForChar(newChar);
  });

  // Duplicar Personagem
  document.getElementById('btn-duplicate-char').addEventListener('click', () => {
    const duplicated = JSON.parse(JSON.stringify(currentChar));
    duplicated.id = 'char_' + Date.now() + '_' + Math.random().toString(36).substr(2, 6);
    duplicated.name = `${currentChar.name} (Cópia)`;
    delete duplicated.shareCode;
    delete duplicated.shareUpdatedAt;
    characters.push(duplicated);
    currentChar = duplicated;
    saveToStorage({ syncCloud: false });
    renderAll();
    showToast(`Ficha duplicada como "${duplicated.name}"! Gerando link curto...`, 'info');
    autoCreateShortLinkForChar(duplicated);
  });

  // Excluir Personagem
  document.getElementById('btn-delete-char').addEventListener('click', () => {
    if (characters.length <= 1) {
      alert('Você não pode excluir a única ficha restante. Crie uma nova antes de excluir esta.');
      return;
    }
    const confirmed = confirm(`Tem certeza que deseja excluir permanentemente a ficha de "${currentChar.name}"?`);
    if (confirmed) {
      characters = characters.filter(c => c.id !== currentChar.id);
      currentChar = characters[0];
      saveToStorage();
      renderAll();
      showToast('Ficha excluída com sucesso.');
    }
  });

  // Inspiração Heroica (2024 Toggle)
  document.getElementById('heroic-inspiration-card').addEventListener('click', () => {
    currentChar.heroicInspiration = !currentChar.heroicInspiration;
    saveToStorage();
    renderHeroStats();
    if (currentChar.heroicInspiration) {
      showToast('⭐ Inspiração Heroica Ativada!', 'crit', 'Você pode rolar novamente qualquer d20.');
    } else {
      showToast('Inspiração Heroica gasta.');
    }
  });

  // Rolar Iniciativa
  document.getElementById('btn-roll-initiative').addEventListener('click', () => {
    const dexMod = calcMod(currentChar.attributes.dex);
    const bonus = currentChar.initiativeBonusOverride !== null ? currentChar.initiativeBonusOverride : dexMod;
    performD20Roll('Iniciativa', bonus);
  });

  // Exaustão
  document.getElementById('char-exhaustion').addEventListener('change', (e) => {
    currentChar.exhaustionLevel = parseInt(e.target.value, 10);
    saveToStorage();
    updateExhaustionBadge();
  });

  // Rolagem de Dados de Vida
  document.getElementById('btn-roll-hd').addEventListener('click', () => {
    const total = currentChar.hitDice.total || '1d10';
    const match = total.match(/(\d*)d(\d+)/i);
    const sides = match ? parseInt(match[2], 10) : 10;
    const conMod = calcMod(currentChar.attributes.con);
    const roll = rollDie(sides);
    const recovered = Math.max(1, roll + conMod);
    showToast(`Dado de Vida (d${sides}): +${recovered} PV`, 'info', `Rolou [${roll}] ${formatMod(conMod)} de CON`);
  });

  // Salvaguarda contra Morte
  document.getElementById('btn-roll-death-save').addEventListener('click', () => {
    const roll = rollDie(20);
    if (roll === 20) {
      currentChar.hp.current = 1;
      currentChar.deathSaves.successes = 0;
      currentChar.deathSaves.failures = 0;
      saveToStorage();
      renderCombatCard();
      showToast('🌟 20 NATURAL NA MORTE!', 'crit', 'Você recupera 1 PV e volta à consciência!');
    } else if (roll >= 10) {
      currentChar.deathSaves.successes = Math.min(3, currentChar.deathSaves.successes + 1);
      saveToStorage();
      renderCombatCard();
      showToast(`Sucesso na Salvaguarda de Morte (${roll})`, 'info', `${currentChar.deathSaves.successes}/3 sucessos`);
    } else if (roll === 1) {
      currentChar.deathSaves.failures = Math.min(3, currentChar.deathSaves.failures + 2);
      saveToStorage();
      renderCombatCard();
      showToast('💀 1 NATURAL NA MORTE!', 'fumble', '2 falhas adicionadas!');
    } else {
      currentChar.deathSaves.failures = Math.min(3, currentChar.deathSaves.failures + 1);
      saveToStorage();
      renderCombatCard();
      showToast(`Falha na Salvaguarda de Morte (${roll})`, 'fumble', `${currentChar.deathSaves.failures}/3 falhas`);
    }
  });

  // Descanso Longo (2024 Rule)
  document.getElementById('btn-long-rest').addEventListener('click', () => {
    if (!confirm('Realizar Descanso Longo? Recuperará PV máximo, restaurará todos os slots de magia e resetará testes de morte.')) return;
    currentChar.hp.current = currentChar.hp.max;
    currentChar.hp.temp = 0;
    currentChar.deathSaves.successes = 0;
    currentChar.deathSaves.failures = 0;
    
    // Recupera todos os slots de magia
    Object.keys(currentChar.spellcasting.slots).forEach(lvl => {
      currentChar.spellcasting.slots[lvl].used = 0;
    });

    // Reduz 1 nível de exaustão se houver
    if (currentChar.exhaustionLevel > 0) {
      currentChar.exhaustionLevel = Math.max(0, currentChar.exhaustionLevel - 1);
    }

    saveToStorage();
    renderAll();
    showToast('🌙 Descanso Longo Concluído!', 'info', 'PV, magias e vitalidade restaurados.');
  });

  // Descanso Curto
  document.getElementById('btn-short-rest').addEventListener('click', () => {
    showToast('☕ Descanso Curto', 'info', 'Você pode rolar seus dados de vida para recuperar PV.');
  });

  // Botões Rápidos de Modificação de PV (+1, +5, -1, -5)
  document.querySelectorAll('[data-hp-mod]').forEach(btn => {
    btn.addEventListener('click', () => {
      const mod = parseInt(btn.dataset.hpMod, 10);
      const max = currentChar.hp.max || 10;
      const current = currentChar.hp.current || 0;
      const newHp = Math.min(max, Math.max(0, current + mod));
      currentChar.hp.current = newHp;
      saveToStorage();
      renderCombatCard();
      if (mod > 0) {
        showToast(`Cura rápida: +${mod} PV`, 'info', `PV atual: ${newHp}/${max}`);
      } else {
        showToast(`Dano rápido: ${mod} PV`, 'fumble', `PV atual: ${newHp}/${max}`);
      }
    });
  });

  // Botões de Dados Flutuantes (Barra Inferior)
  document.querySelectorAll('.dice-btn').forEach(btn => {
    btn.addEventListener('click', () => {
      const die = parseInt(btn.getAttribute('data-die'), 10);
      const res = rollDie(die);
      showToast(`Rolagem d${die}: ${res}`, die === 20 && res === 20 ? 'crit' : 'info');
    });
  });

  // Inputs de Texto / Números Principais com Auto-save
  const textBindings = [
    { id: 'char-name', field: 'name' },
    { id: 'char-species', field: 'species' },
    { id: 'char-class', field: 'characterClass' },
    { id: 'char-level', field: 'level', isNum: true, onChange: () => { renderHeroStats(); renderAttributesAndSaves(); renderSkills(); renderSpellcasting(); } },
    { id: 'char-subclass', field: 'subclass' },
    { id: 'char-background', field: 'background' },
    { id: 'char-origin-feat', field: 'originFeat' },
    { id: 'char-alignment', field: 'alignment' },
    { id: 'char-exp', field: 'experience', isNum: true },
    { id: 'char-ac', field: 'armorClass', isNum: true },
    { id: 'char-speed', field: 'speed' },
    { id: 'hp-current', field: 'hp.current', isNum: true, onChange: () => updateHpVisualBar(currentChar.hp.current, currentChar.hp.max, currentChar.hp.temp) },
    { id: 'hp-max', field: 'hp.max', isNum: true, onChange: () => updateHpVisualBar(currentChar.hp.current, currentChar.hp.max, currentChar.hp.temp) },
    { id: 'hp-temp', field: 'hp.temp', isNum: true, onChange: () => updateHpVisualBar(currentChar.hp.current, currentChar.hp.max, currentChar.hp.temp) },
    { id: 'hd-total', field: 'hitDice.total' },
    { id: 'hd-used', field: 'hitDice.used', isNum: true },
    { id: 'prof-armor', field: 'proficiencies.armor' },
    { id: 'prof-weapons', field: 'proficiencies.weapons' },
    { id: 'prof-tools', field: 'proficiencies.tools' },
    { id: 'prof-languages', field: 'proficiencies.languages' },
    { id: 'note-personality', field: 'notes.personality' },
    { id: 'note-ideals', field: 'notes.ideals' },
    { id: 'note-bonds', field: 'notes.bonds' },
    { id: 'note-flaws', field: 'notes.flaws' },
    { id: 'note-appearance', field: 'notes.appearance' },
    { id: 'note-general', field: 'notes.general' },
    { id: 'coin-cp', field: 'currency.cp', isNum: true },
    { id: 'coin-sp', field: 'currency.sp', isNum: true },
    { id: 'coin-ep', field: 'currency.ep', isNum: true },
    { id: 'coin-gp', field: 'currency.gp', isNum: true },
    { id: 'coin-pp', field: 'currency.pp', isNum: true },
  ];

  textBindings.forEach(binding => {
    const el = document.getElementById(binding.id);
    if (!el) return;
    el.addEventListener('input', () => {
      let val = el.value;
      if (binding.isNum) val = parseInt(val, 10) || 0;
      
      const parts = binding.field.split('.');
      if (parts.length === 1) {
        currentChar[parts[0]] = val;
      } else {
        currentChar[parts[0]][parts[1]] = val;
      }

      saveToStorage();
      if (binding.onChange) binding.onChange();
      if (binding.id === 'char-name') renderCharSelector();
    });
  });

  // Alternar todos os Drawers de Atributos/Perícias
  const btnToggleAll = document.getElementById('btn-toggle-all-drawers');
  if (btnToggleAll) {
    btnToggleAll.addEventListener('click', () => {
      const allKeys = Object.keys(ATTR_NAMES);
      if (openDrawers.size >= 5) {
        openDrawers.clear();
      } else {
        allKeys.forEach(k => openDrawers.add(k));
      }
      document.querySelectorAll('.attr-card-wrapper').forEach(w => {
        const key = w.getAttribute('data-attr-key');
        if (openDrawers.has(key)) {
          w.classList.add('open');
        } else {
          w.classList.remove('open');
        }
      });
      updateToggleAllButtonText();
    });
  }

  // Delegados em Containers Dinâmicos
  setupDynamicDelegates();

  // Exportar & Importar Modais
  setupExportImport();
}

function setupDynamicDelegates() {
  const attrContainer = document.getElementById('attributes-container');

  // Input de valores nos atributos
  attrContainer.addEventListener('input', (e) => {
    if (e.target.matches('.attr-score-input')) {
      const attr = e.target.dataset.attr;
      const score = parseInt(e.target.value, 10) || 10;
      currentChar.attributes[attr] = score;
      saveToStorage();
      renderAttributesAndSaves();
      renderHeroStats();
      renderSpellcasting();
    }
  });

  // Checkbox de Salvaguarda
  attrContainer.addEventListener('change', (e) => {
    if (e.target.matches('input[data-save]')) {
      const attr = e.target.dataset.save;
      currentChar.savingThrows[attr] = e.target.checked;
      saveToStorage();
      renderAttributesAndSaves();
    }
  });

  // Cliques no Container de Atributos: Rolar Atributo, Toggle Drawer, Toggle Perícia, Rolar Perícia
  attrContainer.addEventListener('click', (e) => {
    // 1. Rolar Teste de Atributo Puro
    const rollAttrBtn = e.target.closest('[data-attr-roll]');
    if (rollAttrBtn) {
      const attr = rollAttrBtn.dataset.attrRoll;
      const mod = calcMod(currentChar.attributes[attr]);
      performD20Roll(`Teste de ${ATTR_NAMES[attr].full}`, mod);
      return;
    }

    // 2. Abrir / Fechar Drawer de Perícias do Atributo
    const drawerToggleBtn = e.target.closest('[data-attr-drawer-toggle]');
    if (drawerToggleBtn) {
      const key = drawerToggleBtn.dataset.attrDrawerToggle;
      const wrapper = drawerToggleBtn.closest('.attr-card-wrapper');
      if (openDrawers.has(key)) {
        openDrawers.delete(key);
        wrapper?.classList.remove('open');
      } else {
        openDrawers.add(key);
        wrapper?.classList.add('open');
      }
      updateToggleAllButtonText();
      return;
    }

    // 3. Alternar Proficiência da Perícia (Normal -> Proficiente -> Especialista)
    const skillToggle = e.target.closest('[data-skill-toggle]');
    if (skillToggle) {
      const skillId = skillToggle.dataset.skillToggle;
      const currentVal = currentChar.skills[skillId] || 0;
      currentChar.skills[skillId] = (currentVal + 1) % 3;
      saveToStorage();
      renderAttributesAndSaves();
      if (skillId === 'perception') renderHeroStats();
      return;
    }

    // 4. Rolar Teste de Perícia
    const skillRollBtn = e.target.closest('[data-skill-roll]');
    if (skillRollBtn) {
      const skillId = skillRollBtn.dataset.skillRoll;
      const sk = SKILLS_CONFIG.find(s => s.id === skillId);
      if (sk) {
        const profLevel = currentChar.skills[sk.id] || 0;
        const attrMod = calcMod(currentChar.attributes[sk.attr]);
        const profBonus = getProfBonus(currentChar.level);
        const totalBonus = attrMod + (profLevel * profBonus);
        performD20Roll(`Perícia ${sk.name}`, totalBonus);
      }
      return;
    }
  });

  // Checkboxes de Morte
  for (let i = 1; i <= 3; i++) {
    document.getElementById(`death-s-${i}`).addEventListener('change', () => {
      let count = 0;
      for (let j = 1; j <= 3; j++) {
        if (document.getElementById(`death-s-${j}`).checked) count++;
      }
      currentChar.deathSaves.successes = count;
      saveToStorage();
    });

    document.getElementById(`death-f-${i}`).addEventListener('change', () => {
      let count = 0;
      for (let j = 1; j <= 3; j++) {
        if (document.getElementById(`death-f-${j}`).checked) count++;
      }
      currentChar.deathSaves.failures = count;
      saveToStorage();
    });
  }

  // Ataques: Adicionar, Deletar, Rolar, Editar
  document.getElementById('btn-add-attack').addEventListener('click', () => {
    if (!currentChar.attacks) currentChar.attacks = [];
    currentChar.attacks.push({
      id: 'atk_' + Date.now(),
      name: 'Nova Arma',
      bonus: '+4',
      damage: '1d6+2 cortante',
      mastery: 'Nenhuma',
      notes: '',
    });
    saveToStorage();
    renderAttacks();
  });

  const attacksContainer = document.getElementById('attacks-list-container');
  attacksContainer.addEventListener('input', (e) => {
    const field = e.target.dataset.atkField;
    const idx = parseInt(e.target.dataset.atkIdx, 10);
    if (field && !isNaN(idx) && currentChar.attacks[idx]) {
      currentChar.attacks[idx][field] = e.target.value;
      saveToStorage();
      if (field === 'mastery') renderAttacks();
    }
  });

  attacksContainer.addEventListener('click', (e) => {
    const delBtn = e.target.closest('[data-atk-delete]');
    if (delBtn) {
      const idx = parseInt(delBtn.dataset.atkDelete, 10);
      currentChar.attacks.splice(idx, 1);
      saveToStorage();
      renderAttacks();
      return;
    }

    const rollBtn = e.target.closest('[data-atk-roll]');
    if (rollBtn) {
      const idx = parseInt(rollBtn.dataset.atkRoll, 10);
      const atk = currentChar.attacks[idx];
      const matchBonus = (atk.bonus || '+0').replace('+', '');
      const bonusNum = parseInt(matchBonus, 10) || 0;
      performD20Roll(`Ataque com ${atk.name || 'Arma'}`, bonusNum);
    }
  });

  // Magias: Habilidade chave, Slots e Lista
  document.getElementById('spell-ability-select').addEventListener('change', (e) => {
    currentChar.spellcasting.ability = e.target.value;
    saveToStorage();
    renderSpellcasting();
  });

  document.getElementById('btn-reset-spell-slots').addEventListener('click', () => {
    Object.keys(currentChar.spellcasting.slots).forEach(lvl => {
      currentChar.spellcasting.slots[lvl].used = 0;
    });
    saveToStorage();
    renderSpellcasting();
    showToast('Espaços de Magia recarregados!');
  });

  const slotsContainer = document.getElementById('spell-slots-container');
  slotsContainer.addEventListener('change', (e) => {
    if (e.target.matches('input[data-slot-total]')) {
      const lvl = e.target.dataset.slotTotal;
      const val = Math.max(0, parseInt(e.target.value, 10) || 0);
      if (!currentChar.spellcasting.slots[lvl]) currentChar.spellcasting.slots[lvl] = { total: 0, used: 0 };
      currentChar.spellcasting.slots[lvl].total = val;
      if (currentChar.spellcasting.slots[lvl].used > val) currentChar.spellcasting.slots[lvl].used = val;
      saveToStorage();
      renderSpellcasting();
    }

    if (e.target.matches('input[data-slot-level]')) {
      const lvl = e.target.dataset.slotLevel;
      const checkedBoxes = slotsContainer.querySelectorAll(`input[data-slot-level="${lvl}"]:checked`);
      currentChar.spellcasting.slots[lvl].used = checkedBoxes.length;
      saveToStorage();
    }
  });

  document.getElementById('spell-filter-level').addEventListener('change', () => {
    renderSpellsList();
  });

  document.getElementById('btn-add-spell').addEventListener('click', () => {
    const curFilter = document.getElementById('spell-filter-level').value;
    const initialLevel = curFilter === 'all' ? 1 : parseInt(curFilter, 10);
    if (!currentChar.spellcasting.spells) currentChar.spellcasting.spells = [];
    currentChar.spellcasting.spells.push({
      id: 'spl_' + Date.now(),
      name: 'Nova Magia',
      level: initialLevel,
      castingTime: '1 Ação',
      range: '18m (60ft)',
      duration: 'Instantâneo',
      components: 'V, S',
      prepared: true,
      notes: '',
    });
    saveToStorage();
    renderSpellsList();
  });

  const spellsContainer = document.getElementById('spells-list-container');
  spellsContainer.addEventListener('input', (e) => {
    const field = e.target.dataset.spellField;
    const id = e.target.dataset.spellId;
    if (field && id) {
      const spell = currentChar.spellcasting.spells.find(s => s.id === id);
      if (spell) {
        spell[field] = e.target.value;
        saveToStorage();
      }
    }
  });

  spellsContainer.addEventListener('change', (e) => {
    if (e.target.matches('input[data-spell-prep]')) {
      const id = e.target.dataset.spellPrep;
      const spell = currentChar.spellcasting.spells.find(s => s.id === id);
      if (spell) {
        spell.prepared = e.target.checked;
        saveToStorage();
      }
    }
  });

  spellsContainer.addEventListener('click', (e) => {
    const del = e.target.closest('[data-spell-delete]');
    if (del) {
      const id = del.dataset.spellDelete;
      currentChar.spellcasting.spells = currentChar.spellcasting.spells.filter(s => s.id !== id);
      saveToStorage();
      renderSpellsList();
    }
  });

  // Habilidades / Características
  document.getElementById('btn-add-feature').addEventListener('click', () => {
    if (!currentChar.features) currentChar.features = [];
    currentChar.features.push({
      id: 'feat_' + Date.now(),
      name: 'Nova Característica',
      source: 'Classe / Talento',
      desc: '',
    });
    saveToStorage();
    renderFeatures();
  });

  const featuresContainer = document.getElementById('features-list-container');
  featuresContainer.addEventListener('input', (e) => {
    const field = e.target.dataset.featField;
    const id = e.target.dataset.featId;
    if (field && id) {
      const feat = currentChar.features.find(f => f.id === id);
      if (feat) {
        feat[field] = e.target.value;
        saveToStorage();
      }
    }
  });

  featuresContainer.addEventListener('click', (e) => {
    const del = e.target.closest('[data-feat-delete]');
    if (del) {
      const id = del.dataset.featDelete;
      currentChar.features = currentChar.features.filter(f => f.id !== id);
      saveToStorage();
      renderFeatures();
    }
  });

  // Attunement
  const attContainer = document.getElementById('attunement-container');
  attContainer.addEventListener('input', (e) => {
    if (e.target.matches('input[data-att-name]')) {
      const idx = parseInt(e.target.dataset.attName, 10);
      if (!currentChar.attunement[idx]) currentChar.attunement[idx] = { name: '', active: false };
      currentChar.attunement[idx].name = e.target.value;
      saveToStorage();
    }
  });
  attContainer.addEventListener('change', (e) => {
    if (e.target.matches('input[data-att-active]')) {
      const idx = parseInt(e.target.dataset.attActive, 10);
      if (!currentChar.attunement[idx]) currentChar.attunement[idx] = { name: '', active: false };
      currentChar.attunement[idx].active = e.target.checked;
      saveToStorage();
    }
  });

  // Inventário
  document.getElementById('btn-add-item').addEventListener('click', () => {
    if (!currentChar.inventory) currentChar.inventory = [];
    currentChar.inventory.push({
      id: 'inv_' + Date.now(),
      name: 'Novo Item',
      quantity: 1,
      weight: '0.5 kg',
      equipped: false,
    });
    saveToStorage();
    renderInventory();
  });

  const invContainer = document.getElementById('inventory-list-container');
  invContainer.addEventListener('input', (e) => {
    const field = e.target.dataset.itemField;
    const id = e.target.dataset.itemId;
    if (field && id) {
      const item = currentChar.inventory.find(i => i.id === id);
      if (item) {
        let val = e.target.value;
        if (field === 'quantity') val = Math.max(1, parseInt(val, 10) || 1);
        item[field] = val;
        saveToStorage();
      }
    }
  });

  invContainer.addEventListener('change', (e) => {
    if (e.target.matches('input[data-item-field="equipped"]')) {
      const id = e.target.dataset.itemId;
      const item = currentChar.inventory.find(i => i.id === id);
      if (item) {
        item.equipped = e.target.checked;
        saveToStorage();
      }
    }
  });

  invContainer.addEventListener('click', (e) => {
    const del = e.target.closest('[data-item-delete]');
    if (del) {
      const id = del.dataset.itemDelete;
      currentChar.inventory = currentChar.inventory.filter(i => i.id !== id);
      saveToStorage();
      renderInventory();
    }
  });
}

// ==========================================
// EXPORTAÇÃO E IMPORTAÇÃO JSON
// ==========================================

function downloadJson(data, filename) {
  const jsonStr = JSON.stringify(data, null, 2);
  const blob = new Blob([jsonStr], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

let _isGeneratingShortLink = false;

async function copyTextSafe(text) {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    const ta = document.createElement('textarea');
    ta.value = text;
    ta.style.position = 'fixed';
    ta.style.opacity = '0';
    document.body.appendChild(ta);
    ta.select();
    const ok = document.execCommand('copy');
    document.body.removeChild(ta);
    return ok;
  }
}

function renderShortLinkUI() {
  const pill = document.getElementById('btn-short-link-pill');
  const pillText = document.getElementById('short-link-pill-text');
  const badge = document.getElementById('share-status-badge');
  const resultBox = document.getElementById('share-result-box');
  const linkOutput = document.getElementById('share-link-output');
  const codeDisplay = document.getElementById('share-code-display');
  const primaryBtn = document.getElementById('btn-share-cloud-primary');

  const code = currentChar?.shareCode || '';

  if (pill && pillText) {
    pill.classList.toggle('is-empty', !code && !_isGeneratingShortLink);
    pill.classList.toggle('is-loading', _isGeneratingShortLink);
    if (_isGeneratingShortLink) {
      pillText.textContent = 'Gerando…';
      pill.title = 'Salvando link curto na nuvem...';
    } else if (code) {
      pillText.textContent = code;
      pill.title = `Clique para copiar o link curto (${buildShareUrl(code)})`;
    } else {
      pillText.textContent = 'Criar link';
      pill.title = 'Gerar um link curto para esta ficha';
    }
  }

  if (badge && resultBox && linkOutput && codeDisplay && primaryBtn) {
    if (code) {
      badge.textContent = code;
      badge.className = 'share-badge share-badge-ready';
      linkOutput.value = buildShareUrl(code);
      codeDisplay.textContent = code;
      resultBox.classList.remove('hidden');
      primaryBtn.classList.add('hidden');
    } else {
      badge.textContent = 'Sem link ainda';
      badge.className = 'share-badge share-badge-empty';
      linkOutput.value = '';
      codeDisplay.textContent = '---';
      resultBox.classList.add('hidden');
      primaryBtn.classList.remove('hidden');
    }
  }
}

async function autoCreateShortLinkForChar(targetChar, { notifyOnSuccess = true } = {}) {
  if (!targetChar) return null;
  _isGeneratingShortLink = true;
  if (currentChar && currentChar.id === targetChar.id) {
    renderShortLinkUI();
  }
  try {
    const { code, url } = await shareSheetToCloud(targetChar);
    targetChar.shareCode = code;
    targetChar.shareUpdatedAt = new Date().toISOString();
    saveToStorage({ syncCloud: false });
    if (currentChar && currentChar.id === targetChar.id) {
      renderShortLinkUI();
    }
    if (notifyOnSuccess) {
      showToast(`Link curto pronto: ${code}`, 'crit', 'Clique na pílula no topo para copiar.');
    }
    return { code, url };
  } catch (err) {
    console.error('Erro ao gerar link curto automaticamente:', err);
    showToast('Ficha criada localmente (sem link curto no momento).', 'info');
    return null;
  } finally {
    _isGeneratingShortLink = false;
    if (currentChar && currentChar.id === targetChar.id) {
      renderShortLinkUI();
    }
  }
}

function importSingleCharacterData(rawChar, sourceLabel = 'Importada', shareCode = null, shareUpdatedAt = null) {
  if (!rawChar || !rawChar.attributes) {
    throw new Error('Formato de ficha inválido.');
  }
  const imported = JSON.parse(JSON.stringify(rawChar));
  const existingIdx = shareCode ? characters.findIndex(c => c.shareCode === shareCode) : -1;

  if (existingIdx !== -1) {
    imported.id = characters[existingIdx].id;
    imported.shareCode = shareCode;
    if (shareUpdatedAt) imported.shareUpdatedAt = shareUpdatedAt;
    characters[existingIdx] = imported;
    currentChar = imported;
    saveToStorage({ syncCloud: false });
    renderAll();
    showToast(`Ficha "${imported.name || sourceLabel}" sincronizada (${shareCode})!`, 'crit');
    return;
  }

  imported.id = 'char_' + Date.now() + '_' + Math.random().toString(36).substr(2, 6);
  if (shareCode) {
    imported.shareCode = shareCode;
    if (shareUpdatedAt) imported.shareUpdatedAt = shareUpdatedAt;
  }
  characters.push(imported);
  currentChar = imported;
  saveToStorage({ syncCloud: false });
  renderAll();
  showToast(`Ficha "${imported.name || sourceLabel}" carregada com sucesso!`, 'crit');
}

function getSharedCodeFromUrl() {
  const params = new URLSearchParams(window.location.search);
  const queryCode = params.get('s');
  if (queryCode) return queryCode;

  const pathMatch = window.location.pathname.match(/\/s\/([a-z0-9]{4,12})\/?$/i);
  if (pathMatch) return pathMatch[1];

  return null;
}

async function loadSharedCode(code, { cleanUrl = false } = {}) {
  try {
    showToast(`Buscando ficha "${code}"...`, 'info');
    const row = await fetchSharedSheet(code);
    importSingleCharacterData(
      row.payload,
      row.character_name || 'Compartilhada',
      row.code,
      row.updated_at || row.created_at || null
    );
    if (cleanUrl) {
      window.history.replaceState({}, document.title, window.location.pathname.startsWith('/s/') ? '/ficha.html' : window.location.pathname);
    }
    return true;
  } catch (err) {
    console.error('Erro ao carregar ficha compartilhada:', err);
    showToast(err.message || 'Erro ao carregar ficha compartilhada.', 'error');
    return false;
  }
}

async function checkSharedCodeInUrl() {
  const code = getSharedCodeFromUrl();
  if (code) {
    await loadSharedCode(code, { cleanUrl: true });
    return;
  }
  if (currentChar?.shareCode) {
    await pullLatestFromCloudIfNewer(currentChar, { notify: true });
  }
}

document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'visible' && currentChar?.shareCode) {
    pullLatestFromCloudIfNewer(currentChar, { notify: true });
  }
});

function setupExportImport() {
  const exportModal = document.getElementById('export-modal');
  const btnExportMenu = document.getElementById('btn-export-menu');
  const btnCloseModal = document.getElementById('btn-close-export-modal');
  const btnShortLinkPill = document.getElementById('btn-short-link-pill');
  const btnShareCloud = document.getElementById('btn-share-cloud');
  const btnShareCloudPrimary = document.getElementById('btn-share-cloud-primary');
  const shareLinkOutput = document.getElementById('share-link-output');
  const btnCopyShareLink = document.getElementById('btn-copy-share-link');
  const btnCopyShareCode = document.getElementById('btn-copy-share-code');
  const importCodeInput = document.getElementById('import-code-input');
  const btnImportCode = document.getElementById('btn-import-code');
  const btnImportFileModal = document.getElementById('btn-import-file-modal');

  // Menu dropdown secundário (⋯)
  const btnMoreMenu = document.getElementById('btn-more-menu');
  const moreDropdown = document.getElementById('header-more-dropdown');

  const closeMoreMenu = () => {
    if (!moreDropdown || !btnMoreMenu) return;
    moreDropdown.classList.add('hidden');
    btnMoreMenu.setAttribute('aria-expanded', 'false');
  };

  if (btnMoreMenu && moreDropdown) {
    btnMoreMenu.addEventListener('click', (e) => {
      e.stopPropagation();
      const willOpen = moreDropdown.classList.contains('hidden');
      if (willOpen) {
        moreDropdown.classList.remove('hidden');
        btnMoreMenu.setAttribute('aria-expanded', 'true');
      } else {
        closeMoreMenu();
      }
    });

    moreDropdown.querySelectorAll('button.dropdown-item, a.dropdown-item').forEach(el => {
      el.addEventListener('click', () => closeMoreMenu());
    });

    document.addEventListener('click', (e) => {
      if (!moreDropdown.classList.contains('hidden') && !moreDropdown.contains(e.target) && !btnMoreMenu.contains(e.target)) {
        closeMoreMenu();
      }
    });
  }

  // Abrir/fechar modal unificado com gestão de foco e Escape
  const openExportModal = () => {
    closeMoreMenu();
    renderShortLinkUI();
    exportModal.classList.remove('hidden');
    btnExportMenu.setAttribute('aria-expanded', 'true');
    setTimeout(() => {
      const target = currentChar?.shareCode ? btnCopyShareLink : importCodeInput;
      target?.focus();
    }, 30);
  };

  const closeExportModal = () => {
    if (exportModal.classList.contains('hidden')) return;
    exportModal.classList.add('hidden');
    btnExportMenu.setAttribute('aria-expanded', 'false');
    btnExportMenu.focus();
  };

  btnExportMenu.addEventListener('click', openExportModal);
  btnCloseModal.addEventListener('click', closeExportModal);

  exportModal.addEventListener('click', (e) => {
    if (e.target === exportModal) closeExportModal();
  });

  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
      if (!exportModal.classList.contains('hidden')) {
        closeExportModal();
      } else if (moreDropdown && !moreDropdown.classList.contains('hidden')) {
        closeMoreMenu();
        btnMoreMenu?.focus();
      }
    }
  });

  // Pílula de Link Curto no cabeçalho (1 clique copia ou cria)
  if (btnShortLinkPill) {
    btnShortLinkPill.addEventListener('click', async () => {
      if (_isGeneratingShortLink) return;
      if (currentChar?.shareCode) {
        const url = buildShareUrl(currentChar.shareCode);
        await copyTextSafe(url);
        const textEl = document.getElementById('short-link-pill-text');
        btnShortLinkPill.classList.add('is-copied');
        if (textEl) textEl.textContent = 'Copiado!';
        showToast(`Link copiado: ${currentChar.shareCode}`);
        setTimeout(() => {
          btnShortLinkPill.classList.remove('is-copied');
          renderShortLinkUI();
        }, 1600);
      } else {
        const created = await autoCreateShortLinkForChar(currentChar, { notifyOnSuccess: false });
        if (created) {
          await copyTextSafe(created.url);
          showToast(`Link criado e copiado: ${created.code}`, 'crit');
        }
      }
    });
  }

  // Handler reutilizável para gerar/atualizar snapshot na nuvem
  const handleGenerateSnapshot = async (btnEl) => {
    if (_isGeneratingShortLink) return;
    const originalText = btnEl.textContent;
    btnEl.disabled = true;
    btnEl.textContent = 'Gerando…';
    const created = await autoCreateShortLinkForChar(currentChar, { notifyOnSuccess: false });
    btnEl.disabled = false;
    btnEl.textContent = originalText;
    if (created) {
      await copyTextSafe(created.url);
      showToast(`Novo snapshot salvo e copiado: ${created.code}`, 'crit');
    }
  };

  if (btnShareCloud) {
    btnShareCloud.addEventListener('click', () => handleGenerateSnapshot(btnShareCloud));
  }
  if (btnShareCloudPrimary) {
    btnShareCloudPrimary.addEventListener('click', () => handleGenerateSnapshot(btnShareCloudPrimary));
  }

  if (btnCopyShareLink) {
    btnCopyShareLink.addEventListener('click', async () => {
      if (!shareLinkOutput.value) return;
      await copyTextSafe(shareLinkOutput.value);
      showToast('Link curto copiado!');
    });
  }

  if (btnCopyShareCode) {
    btnCopyShareCode.addEventListener('click', async () => {
      const code = currentChar?.shareCode;
      if (!code) return;
      await copyTextSafe(code);
      showToast(`Código "${code}" copiado!`);
    });
  }

  if (btnImportCode && importCodeInput) {
    btnImportCode.addEventListener('click', async () => {
      const code = importCodeInput.value.trim().toLowerCase();
      if (!code) {
        showToast('Digite um código curto (ex.: baku7m).', 'error');
        importCodeInput.focus();
        return;
      }
      btnImportCode.disabled = true;
      const ok = await loadSharedCode(code);
      btnImportCode.disabled = false;
      if (ok) {
        importCodeInput.value = '';
        closeExportModal();
      }
    });

    importCodeInput.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') btnImportCode.click();
    });
  }

  // Exportar Ficha Atual
  document.getElementById('btn-export-current').addEventListener('click', () => {
    const cleanName = (currentChar.name || 'personagem').replace(/[^a-z0-9_-]/gi, '_').toLowerCase();
    const filename = `ficha_dd2024_${cleanName}.json`;
    downloadJson(currentChar, filename);
    exportModal.classList.add('hidden');
    showToast(`Ficha exportada: ${filename}`);
  });

  // Exportar Backup Completo
  document.getElementById('btn-export-all').addEventListener('click', () => {
    const dateStr = new Date().toISOString().split('T')[0];
    const filename = `backup_completo_fichas_dd2024_${dateStr}.json`;
    downloadJson(characters, filename);
    exportModal.classList.add('hidden');
    showToast(`Backup de ${characters.length} fichas exportado!`);
  });

  // Trigger do Input de Importação (.json) — tanto do dropdown quanto do modal
  const importFileInput = document.getElementById('import-file-input');
  const openJsonPicker = () => {
    importFileInput.value = '';
    importFileInput.click();
  };
  document.getElementById('btn-import-trigger')?.addEventListener('click', openJsonPicker);
  btnImportFileModal?.addEventListener('click', openJsonPicker);

  // Processamento do Arquivo Importado
  importFileInput.addEventListener('change', (e) => {
    const file = e.target.files[0];
    if (!file) return;

    const reader = new FileReader();
    reader.onload = (event) => {
      try {
        const importedData = JSON.parse(event.target.result);
        
        // Verifica se é um array de fichas (backup) ou uma única ficha
        if (Array.isArray(importedData)) {
          let count = 0;
          importedData.forEach(item => {
            if (item && item.attributes) {
              item.id = 'char_' + Date.now() + '_' + Math.random().toString(36).substr(2, 6);
              characters.push(item);
              count++;
            }
          });
          if (count > 0) {
            currentChar = characters[characters.length - 1];
            saveToStorage();
            renderAll();
            showToast(`Sucesso! ${count} fichas importadas.`);
          } else {
            showToast('Nenhuma ficha válida encontrada no arquivo.', 'error');
          }
        } else if (importedData && importedData.attributes) {
          // Ficha individual
          importedData.id = 'char_' + Date.now() + '_' + Math.random().toString(36).substr(2, 6);
          characters.push(importedData);
          currentChar = importedData;
          saveToStorage();
          renderAll();
          showToast(`Ficha "${importedData.name || 'Importada'}" carregada com sucesso!`, 'crit');
        } else {
          showToast('Formato de arquivo JSON inválido para ficha D&D.', 'error');
        }
      } catch (err) {
        console.error(err);
        showToast('Erro ao processar arquivo JSON. Verifique se o arquivo está corrompido.', 'error');
      }
    };
    reader.readAsText(file);
  });
}

// Inicia aplicação
window.addEventListener('DOMContentLoaded', initApp);
