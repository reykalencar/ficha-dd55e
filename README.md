# Grimório 2024 - Sistema Web de Fichas de RPG (D&D 5.5e)

Um sistema web completo, responsivo e moderno para gerenciamento de fichas de RPG baseado nas regras revisadas de **Dungeons & Dragons 2024 (5.5e)**.

O sistema opera **100% no navegador (Client-Side Only)** através do `localStorage`, sem qualquer dependência de banco de dados ou backend, garantindo privacidade, funcionamento offline e backup simples via importação e exportação em formato `.json`.

---

## 🎲 Principais Recursos e Regras D&D 2024 (5.5e)

- **Novas Regras de Criação de Personagem (2024)**:
  - **Espécie (Species)**: Nova nomenclatura atualizada.
  - **Antecedente (Background) & Talento de Origem (Origin Feat)**: Onde residem os bônus iniciais e o talento inicial (ex: *Alerta*, *Sortudo*, *Resistente*).
  - **Inspiração Heroica (Heroic Inspiration)**: Alternador visual que permite rolar novamente d20 em testes.
  - **Maestrias de Armas (Weapon Masteries)**: Campo dedicado em cada arma com seleção das propriedades oficiais da versão 2024 (*Cleave*, *Graze*, *Nick*, *Push*, *Sap*, *Slow*, *Topple*, *Vex*) e descrições automáticas das regras.
  - **Regra Simplificada de Exaustão (2024)**: Níveis 1 a 6 com cálculo dinâmico da penalidade em d20 (-2 por nível) e redução no deslocamento (-1,5m por nível).

- **Cálculos e Automatizações em Tempo Real**:
  - **Modificadores de Atributo**: Calculados automaticamente a partir da pontuação (1 a 30).
  - **Bônus de Proficiência**: Atualizado dinamicamente pelo nível do personagem (+2 a +6).
  - **Salvaguardas & Perícias**: 18 perícias clássicas com alternância em 1 clique (Nenhuma → Proficiente → Especialização / Expertise) e bônus recalculados instantaneamente.
  - **Iniciativa & Percepção Passiva**: Vinculadas aos modificadores de Destreza e Sabedoria.
  - **CD de Salvaguarda & Ataque Mágico**: Calculados automaticamente pelo atributo chave de conjuração escolhido (INT, SAB, CAR, etc.).

- **Rolador de Dados Integrado**:
  - Clique em qualquer modificador de atributo, salvaguarda, perícia, ataque ou iniciativa para rolar o d20 virtual com o bônus aplicado.
  - Destaque com efeitos visuais e sonoros para **20 Natural (Crítico!)** e **1 Natural (Falha Crítica!)**.
  - Barra de dados rápidos inferior (`d4`, `d6`, `d8`, `d10`, `d12`, `d20`, `d100`).

- **Gerenciamento de Fichas & LocalStorage**:
  - Salva automaticamente a cada digitação ou clique.
  - Suporte a múltiplos personagens: criar novas fichas, duplicar existentes ou excluir.
  - **Exportar**:
    - *Ficha Atual (.json)*: Para backup individual ou compartilhamento com amigos/Mestre.
    - *Backup Completo (.json)*: Salva todas as fichas cadastradas em um único arquivo.
  - **Importar**: Carrega o arquivo `.json` e adiciona ao seu banco local sem perda de dados.

- **Descanso Curto e Descanso Longo (Long Rest)**:
  - Botão de 1 clique que restaura a vida máxima, zera PV temporários, redefine salvaguardas de morte, recupera todos os espaços de magia gastos e reduz 1 nível de exaustão.

---

## 🚀 Como Usar

Você não precisa compilar nada nem instalar bibliotecas pesadas:

1. **Abrir diretamente no Navegador**:
   - Dê um duplo clique no arquivo [`index.html`](file:///home/reyk.alencar/workspaces/ficha-dd5e/index.html) e ele abrirá em qualquer navegador (Chrome, Firefox, Edge, Safari, Opera).

2. **(Opcional) Executar via Servidor Local**:
   ```bash
   # Com Python:
   python3 -m http.server 3000

   # Ou com Node.js:
   npx serve .
   ```
   Acesse no navegador: `http://localhost:3000`

---

## 📁 Estrutura de Arquivos

- [`index.html`](file:///home/reyk.alencar/workspaces/ficha-dd5e/index.html) - Estrutura semântica da aplicação e layout por abas.
- [`styles.css`](file:///home/reyk.alencar/workspaces/ficha-dd5e/styles.css) - Design temático dark fantasy (estilo D&D Beyond), responsivo para celular e computador.
- [`app.js`](file:///home/reyk.alencar/workspaces/ficha-dd5e/app.js) - Lógica de cálculos, reatividade, persistência no `localStorage`, rolador de dados e import/export.
- [`data-defaults.js`](file:///home/reyk.alencar/workspaces/ficha-dd5e/data-defaults.js) - Configurações padrão de perícias, dados e tabela oficial de *Weapon Masteries (2024)*.
