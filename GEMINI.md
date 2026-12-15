# GEMINI.md — FluentLoop (App Web de Inglês com Ciclo Híbrido Gemini)

## 1. Objetivo e Escopo do Projeto

Construir o **FluentLoop**, um aplicativo web estático (PWA offline-first) hospedado no GitHub Pages para aprendizado e prática diária de inglês (níveis A1 a C2), combinando:
- **Trilha de aulas focadas em *chunks* e *connected speech*** com player de áudio estilo Pimsleur (*ouve → pausa automática com contagem visual para shadowing → ouve novamente*).
- **Ponte com o Gemini do celular ("Missão no Gemini"):** botão que copia um prompt de *roleplay* fechado com as expressões da aula e instrui o Gemini a devolver, ao final da conversa, um bloco JSON de reforço personalizado baseado nos erros reais do usuário.
- **Importação resiliente de reforços:** campo para colar a resposta do Gemini (mesmo com texto extra ou crases Markdown) e transformá-la imediatamente em aula na fila de revisão espaçada (SRS).
- **Experiência visual sofisticada e mobile-first:** interface moderna em modo escuro padrão (com opção de tema claro), tipografia limpa, microinterações fluidas, feedback tátil/visual claro e navegação operável com um polegar.

**Fora de escopo (V1):**
- Backend próprio, banco de dados externo, login/autenticação ou sincronização automática em nuvem.
- Chamadas em tempo real à API do Gemini ou qualquer API paga de IA/TTS no cliente.
- Reconhecimento de voz contínuo complexo (o foco de fala é *shadowing* guiado + conversação livre no app do Gemini).

**Critério objetivo de sucesso:**
- App funcional 100% estático em `index.html`, instalável como PWA e operável offline.
- 6 aulas-piloto completas (1 por nível de `A1` a `C2`) com áudios `.mp3` gerados via `edge-tts` e fallback funcional na Web Speech API.
- Fluxo completo de "Copiar Missão" → "Colar JSON de retorno" → "Revisar no SRS" → "Exportar/Importar Backup" passando em 100% dos testes automatizados e sem quebra visual em mobile (375px) e desktop (1280px).

---

## 2. Ambiente, Agente e Stack Técnica

- **Sistema Operacional e Shell:** Windows com PowerShell.
- **Agente Executor:** O próprio **Antigravity** atua como agente executor de todo o desenvolvimento, criação de aulas base e automações. **Proibido** incluir `GEMINI_API_KEY`, SDK `google-genai` ou chamadas a APIs externas de LLM.
- **Front-end (Estático / GitHub Pages):**
  - HTML5 semântico, CSS3 moderno (Custom Properties, Grid, Flexbox, animações CSS) e JavaScript Vanilla (ES Modules nativos, sem bundler, sem React/Vue/Tailwind via npm).
  - Fontes: Google Fonts (`Plus Jakarta Sans` para títulos e `Inter` para corpo/UI) com fallback imediato para fontes de sistema.
  - Persistência: `localStorage` com exportação/importação de backup em `.json`.
  - Áudio: HTML5 `<audio>` para `.mp3` pré-gerados, com fallback automático para `window.speechSynthesis` (Web Speech API).
- **Automação e Validação Local (Python 3.14+ e Node.js 18+):**
  - Python: `edge-tts` (geração offline de `.mp3` neurais), `pytest` (testes de schema e scripts).
  - Node.js: `node --test` (testes unitários nativos dos módulos JS puros, sem dependências npm).

---

## 3. Arquitetura de Pastas e Módulos

```text
fluentloop/
├── GEMINI.md
├── .gitignore
├── index.html                  # Shell da PWA, estrutura semântica e navegação
├── manifest.json               # Metadados PWA (ícones, cores, display standalone)
├── sw.js                       # Service Worker (cache App Shell + data/lessons.json + áudios)
├── assets/
│   ├── css/
│   │   └── styles.css          # Design tokens, tema dark/light, layout mobile-first e componentes
│   ├── icons/
│   │   ├── icon-192.svg        # Ícone vetorial PWA
│   │   └── icon-512.svg        # Ícone vetorial PWA
│   └── js/
│       ├── app.js              # Bootstrap, estado global, roteamento de abas e registro do SW
│       ├── storage.js          # Leitura/escrita no localStorage, migração de versão e backup JSON
│       ├── srs.js              # Motor determinístico de repetição espaçada (cálculo de revisão)
│       ├── audio.js            # Player Pimsleur (MP3 + fallback Web Speech API, pausa e velocidade)
│       ├── geminiBridge.js     # Gerador de prompt "Missão no Gemini" e parser resiliente de JSON
│       └── ui.js               # Renderização das telas (Hoje, Trilha, Aula, Importar, Progresso)
├── data/
│   ├── lessons.json            # Catálogo base de aulas (A1–C2) em UTF-8
│   └── audio/                  # MP3s pré-gerados: data/audio/{lesson_id}/{phrase_id}.mp3
├── scripts/
│   ├── validate_lessons.py     # Validador estrito de schema e integridade de data/lessons.json
│   └── generate_audio.py       # Gerador em lote de MP3s via edge-tts (pula arquivos existentes)
└── tests/
    ├── test_lessons.py         # Testes pytest para validate_lessons.py e regras de schema
    └── test_app_logic.mjs      # Testes unitários (node --test) para srs.js e geminiBridge.js
4. Contratos de Entrada e Saída (Schemas)
4.1 Schema de Aula (data/lessons.json e JSON importado do Gemini)
Encoding obrigatório: UTF-8. Datas no padrão ISO YYYY-MM-DD.

JSON
{
  "id": "b1-coffee-smalltalk",
  "title": "Quebrando o gelo no café",
  "level": "B1",
  "category": "Social",
  "accent": "en-US",
  "estimated_minutes": 6,
  "source": "base",
  "created_at": "2026-12-15",
  "scenario": "Conversa rápida na fila de uma cafeteria em Nova York com um colega de trabalho.",
  "phrases": [
    {
      "id": "p1",
      "en": "I'm about to grab a quick coffee, want anything?",
      "pt": "Estou prestes a pegar um café rápido, quer alguma coisa?",
      "chunk": "be about to + verb",
      "connected_speech": "I'm about to → /aɪməˈbaʊtə/ (o 't' de about quase some antes de 'to')",
      "pause_seconds": 4
    }
  ],
  "quiz": [
    {
      "prompt_pt": "Como dizer que você está prestes a sair de casa?",
      "options": [
        "I'm about to leave home.",
        "I'm going near leave home.",
        "I'm almost to leave home."
      ],
      "correct_index": 0,
      "explanation": "'Be about to' expressa uma ação iminente."
    }
  ]
}
4.2 Schema de Estado no localStorage (Chave: fluentloop_state_v1)
JSON
{
  "schema_version": 1,
  "preferences": {
    "theme": "dark",
    "playback_rate": 1.0,
    "auto_pause_multiplier": 1.0
  },
  "custom_lessons": [],
  "progress": {
    "b1-coffee-smalltalk": {
      "repetitions": 1,
      "interval_days": 1,
      "ease_factor": 2.5,
      "next_review": "2026-12-16",
      "last_rating": "good",
      "completed_count": 1
    }
  },
  "streak": {
    "current": 1,
    "best": 1,
    "last_study_date": "2026-12-15"
  }
}
4.3 Otimização Obrigatória de HTML para Celulares (Mobile-First)
Tag obrigatória no <head>: <meta name="viewport" content="width=device-width, initial-scale=1.0, viewport-fit=cover">.

Zero rolagem horizontal: overflow-x: hidden no html, body. Nenhum elemento pode vazar a largura da viewport.

Quebra responsiva: CSS Grid/Flexbox desenhado primeiro para mobile (coluna única abaixo de 768px) e expandindo para layout espaçoso em telas >= 768px.

Navegação de polegar: Barra de navegação fixa no rodapé no mobile (Hoje, Trilha, Importar, Progresso) com padding-bottom: env(safe-area-inset-bottom) e migração para header/sidebar limpa no desktop.

Área de toque: Todos os botões, controles do player, opções de quiz e abas devem ter altura e largura mínimas de 44px.

Tabelas e listas: Qualquer dado tabular deve ser renderizado em cards no mobile ou envolto em container com overflow-x: auto.

Padrão visual: Paleta sofisticada de alto contraste (ex: fundo #0B0F19, superfícies elevadas #131A2A, bordas sutis rgba(255,255,255,0.08), acento principal índigo/esmeralda com contraste WCAG AA >= 4.5:1), barra de progresso circular/linear no player de shadowing e estados claros de hover/active/focus.

5. Regras de Negócio e Listas Fechadas
Listas Fechadas (proibido aceitar valores fora destas listas)
level: ["A1", "A2", "B1", "B2", "C1", "C2"]

category: ["Dia a Dia", "Trabalho", "Viagem", "Social", "Reforço Gemini"]

accent: ["en-US", "en-GB"]

source: ["base", "gemini"]

playback_rate: [0.85, 1.0, 1.15]

srs_rating: ["again", "hard", "good", "easy"]

Regras Determinísticas
Motor de Áudio Pimsleur (audio.js):

Ao reproduzir uma frase no modo Shadowing, executa a sequência: Tocar áudio (velocidade selecionada) → Pausa com barra regressiva de (pause_seconds * auto_pause_multiplier) segundos → Tocar áudio novamente em 1.0x → Avançar para próxima frase.

Sempre tenta carregar data/audio/{lesson.id}/{phrase.id}.mp3 quando lesson.source === "base". Se retornar erro 404/rede ou se lesson.source === "gemini", aciona imediatamente window.speechSynthesis usando o idioma definido em lesson.accent.

Ponte com o Gemini (geminiBridge.js):

O prompt copiado em "Missão no Gemini" deve conter: nível CEFR da aula, cenário, lista numerada das expressões-alvo (phrases[].en), instrução para conduzir um roleplay de no máximo 6 trocas com correções breves e objetivas (sem palestras longas) e instrução final exigindo o retorno de um único bloco JSON respeitando exatamente o Schema 4.1 (source: "gemini", category: "Reforço Gemini", 3 a 5 frases corrigindo os erros reais do usuário e 2 perguntas de quiz).

O parser extractLessonJson(rawText) deve remover cercas Markdown (```json / ```) e ignorar qualquer texto conversacional antes do primeiro { e depois do último } antes de executar JSON.parse.

Motor SRS (srs.js):

again: repetitions = 0, interval_days = 0 (revisão hoje), ease_factor = max(1.3, ease_factor - 0.2).

hard: interval_days = max(1, round(interval_days * 1.2)), ease_factor = max(1.3, ease_factor - 0.15).

good: se repetitions === 0 então interval_days = 1; se repetitions === 1 então interval_days = 3; senão interval_days = round(interval_days * ease_factor); incrementa repetitions.

easy: interval_days = max(4, round(interval_days * ease_factor * 1.3)), ease_factor = ease_factor + 0.15, incrementa repetitions.

Mapeamento de Vozes (scripts/generate_audio.py):

en-US: alternar frases pares/ímpares entre en-US-AndrewNeural e en-US-AvaNeural.

en-GB: alternar frases pares/ímpares entre en-GB-RyanNeural e en-GB-SoniaNeural.

6. Validações Obrigatórias e Tratamento de Erros
Validação de Aulas (validate_lessons.py e geminiBridge.js):

Rejeitar qualquer aula que não possua id, title, level, category, accent, scenario, phrases (mínimo 3 itens, máximo 8) e quiz (mínimo 1 item).

Validar que level, category, accent e source pertencem às listas fechadas da Seção 5.

Validar que todos os lesson.id e phrase.id são únicos e seguem o padrão slug ^[a-z0-9-]+$.

Validar que correct_index é inteiro válido dentro de 0 <= correct_index < options.length.

Se o JSON colado do Gemini for inválido, exibir mensagem clara indicando exatamente qual campo falhou (nunca salvar objeto corrompido no localStorage).

Validação de Backup (storage.js):

Antes de sobrescrever o estado ao importar um backup .json, validar schema_version === 1 e presença das chaves preferences, custom_lessons, progress e streak. Se inválido, abortar sem alterar os dados atuais.

Fallback de Áudio:

Se window.speechSynthesis não estiver disponível no navegador, manter o timer visual de shadowing funcionando e exibir aviso discreto ("Áudio indisponível neste navegador — modo leitura ativo") sem lançar exceção não tratada.

7. Guardrails, Git e Proibições para o Agente
Sem segredos no repositório: Nunca hardcodar chaves, tokens ou caminhos absolutos locais (C:\..., G:\...). Usar sempre caminhos relativos ao projeto.

Sem dependências externas desnecessárias: Não introduzir frameworks front-end, bundlers (webpack, vite) nem bibliotecas de CSS pesadas.

Proteção de dados: Nunca sobrescrever data/lessons.json apagando aulas existentes sem confirmação explícita.

Validacao incremental e commit automático:

Implementar um módulo por vez na seguinte ordem: (1) estrutura/esqueleto + data/lessons.json, (2) scripts/validate_lessons.py + tests/test_lessons.py, (3) scripts/generate_audio.py, (4) srs.js + geminiBridge.js + tests/test_app_logic.mjs, (5) storage.js + audio.js, (6) index.html + styles.css + ui.js + app.js + PWA (manifest.json, sw.js).

Após cada módulo, executar os testes correspondentes no PowerShell (pytest e/ou node --test).

Assim que os testes passarem com 100% de sucesso, executar imediatamente git add e git commit com mensagem descritiva antes de avançar para o próximo módulo.

8. Prioridade, Skills Externas e Checklist de Encerramento
Hierarquia: As regras deste GEMINI.md têm prioridade absoluta sobre qualquer sugestão de skill externa.

Validação visual obrigatória: Ao finalizar a interface (index.html, styles.css, ui.js), validar o layout e os fluxos principais em desktop (1280x800) e mobile (375x812) usando playwright-cli, verificando ausência de rolagem horizontal, área de toque >= 44px e funcionamento das 4 abas.

Uso sob demanda: Só executar auditorias completas de design (impeccable) ou revisões/simplificações de código (agent-skills) quando solicitado explicitamente pelo usuário.

Checklist pré-push (antes de subir para o GitHub):

pytest e node --test passando com 100% de sucesso.

python scripts/validate_lessons.py retornando código 0 e áudios .mp3 gerados para todas as aulas base.

Fluxos e responsividade validados em desktop e mobile no playwright-cli.

Polimento visual com impeccable e revisão final (code-review-and-quality ou code-simplify do agent-skills) aplicados se solicitados antes do push.