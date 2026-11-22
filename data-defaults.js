/**
 * Dados padrão e constantes para D&D 5.5e (Versão 2024)
 */

export const SKILLS_CONFIG = [
  { id: 'acrobatics', name: 'Acrobacia', attr: 'dex' },
  { id: 'animal_handling', name: 'Adestrar Animais', attr: 'wis' },
  { id: 'arcana', name: 'Arcanismo', attr: 'int' },
  { id: 'athletics', name: 'Atletismo', attr: 'str' },
  { id: 'stealth', name: 'Furtividade', attr: 'dex' },
  { id: 'history', name: 'História', attr: 'int' },
  { id: 'intimidation', name: 'Intimidação', attr: 'cha' },
  { id: 'insight', name: 'Intuição', attr: 'wis' },
  { id: 'investigation', name: 'Investigação', attr: 'int' },
  { id: 'medicine', name: 'Medicina', attr: 'wis' },
  { id: 'nature', name: 'Natureza', attr: 'int' },
  { id: 'perception', name: 'Percepção', attr: 'wis' },
  { id: 'performance', name: 'Atuação', attr: 'cha' },
  { id: 'persuasion', name: 'Persuasão', attr: 'cha' },
  { id: 'sleight_of_hand', name: 'Prestidigitação', attr: 'dex' },
  { id: 'religion', name: 'Religião', attr: 'int' },
  { id: 'survival', name: 'Sobrevivência', attr: 'wis' },
  { id: 'deception', name: 'Enganação', attr: 'cha' },
];

export const WEAPON_MASTERIES = [
  { name: 'Nenhuma', desc: 'Sem propriedade de maestria ativa.' },
  { name: 'Cleave (Fender)', desc: 'Se acertar um ataque corpo a corpo, pode fazer outro ataque contra criatura adjacente a até 1,5m.' },
  { name: 'Graze (Arranhão)', desc: 'Se errar um ataque, causa dano igual ao modificador do atributo do ataque.' },
  { name: 'Nick (Golpe Rápido)', desc: 'Permite o ataque extra de combate com duas armas como parte da Ação de Ataque (em vez de ação bônus).' },
  { name: 'Push (Empurrão)', desc: 'Ao acertar, empurra a criatura Grande ou menor a até 3m de distância em linha reta.' },
  { name: 'Sap (Debilitar)', desc: 'Ao acertar, o alvo tem desvantagem no próximo ataque dele antes do início do seu próximo turno.' },
  { name: 'Slow (Lentidão)', desc: 'Ao acertar e causar dano, reduz o deslocamento do alvo em 3m até o início do seu próximo turno.' },
  { name: 'Topple (Derrubar)', desc: 'Ao acertar, o alvo deve passar em Salvaguarda de CON (CD 8 + mod prof + mod atributo) ou cair derrubado (Prone).' },
  { name: 'Vex (Aossar)', desc: 'Ao acertar e causar dano, você ganha vantagem na próxima jogada de ataque contra a criatura até o final do seu próximo turno.' },
];

export const SPELL_LEVELS = [
  { level: 0, name: 'Truques (Cantrips)', hasSlots: false },
  { level: 1, name: '1º Círculo', hasSlots: true },
  { level: 2, name: '2º Círculo', hasSlots: true },
  { level: 3, name: '3º Círculo', hasSlots: true },
  { level: 4, name: '4º Círculo', hasSlots: true },
  { level: 5, name: '5º Círculo', hasSlots: true },
  { level: 6, name: '6º Círculo', hasSlots: true },
  { level: 7, name: '7º Círculo', hasSlots: true },
  { level: 8, name: '8º Círculo', hasSlots: true },
  { level: 9, name: '9º Círculo', hasSlots: true },
];

export function createNewCharacter() {
  const id = 'char_' + Date.now() + '_' + Math.random().toString(36).substr(2, 6);
  return {
    id,
    version: '2024-5.5e',
    updatedAt: new Date().toISOString(),
    
    // Informações Básicas (D&D 2024)
    name: 'Novo Aventureiro',
    species: 'Humano',
    characterClass: 'Guerreiro',
    subclass: 'Campeão',
    level: 1,
    background: 'Soldado',
    alignment: 'Neutro Bom',
    experience: 0,
    originFeat: 'Alerta (Alert)',
    heroicInspiration: false, // Regra 2024: Heroic Inspiration

    // Atributos (Scores)
    attributes: {
      str: 15,
      dex: 14,
      con: 14,
      int: 10,
      wis: 12,
      cha: 10,
    },

    // Proficiência em Salvaguardas (true / false)
    savingThrows: {
      str: true,
      dex: false,
      con: true,
      int: false,
      wis: false,
      cha: false,
    },

    // Proficiência em Perícias: 0 = nenhuma, 1 = proficiente, 2 = especialização (expertise)
    skills: {
      acrobatics: 0,
      animal_handling: 0,
      arcana: 0,
      athletics: 1,
      stealth: 0,
      history: 0,
      intimidation: 1,
      insight: 0,
      investigation: 0,
      medicine: 0,
      nature: 0,
      perception: 1,
      performance: 0,
      persuasion: 0,
      sleight_of_hand: 0,
      religion: 0,
      survival: 1,
      deception: 0,
    },

    // Combate & Vitalidade
    hp: {
      current: 12,
      max: 12,
      temp: 0,
    },
    hitDice: {
      total: '1d10',
      used: 0,
    },
    deathSaves: {
      successes: 0,
      failures: 0,
    },
    exhaustionLevel: 0, // Regra 2024: Penalidade d20 = level * 2, Speed = -1.5m * level
    armorClassOverride: null, // se nulo, calcula ou usa manual
    armorClass: 16,
    speed: '9m (30ft)',
    initiativeBonusOverride: null,

    // Ataques & Ações (Incluindo Weapon Masteries 2024)
    attacks: [
      {
        id: 'atk_1',
        name: 'Espada Longa',
        bonus: '+4',
        damage: '1d8+2 cortante (Versátil 1d10)',
        mastery: 'Sap (Debilitar)',
        notes: 'Corpo a corpo 1,5m',
      },
      {
        id: 'atk_2',
        name: 'Besta Leve',
        bonus: '+4',
        damage: '1d8+2 perfurante',
        mastery: 'Slow (Lentidão)',
        notes: 'Distância 24/96m, Munição',
      }
    ],

    // Magia
    spellcasting: {
      ability: 'int', // str, dex, con, int, wis, cha
      customDc: null,
      customAttackBonus: null,
      slots: {
        1: { total: 0, used: 0 },
        2: { total: 0, used: 0 },
        3: { total: 0, used: 0 },
        4: { total: 0, used: 0 },
        5: { total: 0, used: 0 },
        6: { total: 0, used: 0 },
        7: { total: 0, used: 0 },
        8: { total: 0, used: 0 },
        9: { total: 0, used: 0 },
      },
      spells: [
        // { id, name, level: 0..9, castingTime, range, duration, components, prepared: true, notes }
      ]
    },

    // Habilidades, Talentos e Características
    features: [
      {
        id: 'feat_1',
        name: 'Retomar o Fôlego (Second Wind)',
        source: 'Classe (Guerreiro)',
        desc: 'Ação Bônus: Recupera 1d10 + nível de Guerreiro PV. Regra 2024: Usos baseados no nível, recarrega 1 uso em descanso curto e todos em longo.',
      },
      {
        id: 'feat_2',
        name: 'Alerta (Alert)',
        source: 'Talento de Origem (Origin Feat)',
        desc: 'Proficiência em Iniciativa; pode trocar o valor de iniciativa com um aliado voluntário no início do combate.',
      }
    ],

    // Equipamento e Riquezas
    inventory: [
      { id: 'inv_1', name: 'Armadura de Cota de Malha', quantity: 1, weight: '25 kg', equipped: true },
      { id: 'inv_2', name: 'Mochila de Aventureiro', quantity: 1, weight: '5 kg', equipped: false },
      { id: 'inv_3', name: 'Tochas', quantity: 10, weight: '5 kg', equipped: false },
    ],
    currency: {
      cp: 0,
      sp: 0,
      ep: 0,
      gp: 15,
      pp: 0,
    },
    attunement: [
      { id: 'att_1', name: '', active: false },
      { id: 'att_2', name: '', active: false },
      { id: 'att_3', name: '', active: false },
    ],

    // Proficiências Gerais e Idiomas
    proficiencies: {
      armor: 'Armaduras leves, médias, pesadas e escudos',
      weapons: 'Armas simples e marciais',
      tools: 'Jogo de Dados',
      languages: 'Comum, Élfico',
    },

    // Notas e Roleplay
    notes: {
      personality: 'Protejo meus aliados e mantenho a calma sob pressão.',
      ideals: 'Honra e dever acima de ganho pessoal.',
      bonds: 'Meu antigo pelotão e meus companheiros de aventura.',
      flaws: 'Às vezes reluto em recuar mesmo quando a luta está perdida.',
      appearance: 'Cicatriz no supercílio esquerdo, porte atlético.',
      general: '',
    }
  };
}
