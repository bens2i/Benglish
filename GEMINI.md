# GEMINI.md — FluentLoop V2 (App Web de Inglês com Shadowing Interativo e Ciclo Gemini Live)

## 1. Objetivo e Escopo do Projeto

Evoluir o **FluentLoop** para a V2: um aplicativo web estático (PWA offline-first) hospedado no GitHub Pages para aprendizado e prática diária de inglês (níveis A1 a C2), combinando:
- **Catálogo expandido com matriz completa de temas (A1–C2):** pacote inicial de **24 aulas base** (4 por nível, cobrindo os principais temas gramaticais, funcionais e de vocabulário de cada nível), com tags explícitas (`topics`), resumo gramatical (`grammar_note`) e filtros dinâmicos por nível e tema na aba Trilha.
- **Diálogos completos e conectados:** aulas base estruturadas como mini-diálogos ou histórias contínuas de **8 a 12 falas** (e aulas de reforço do Gemini com 3 a 6 falas), incluindo modo **"Ouvir diálogo completo"** antes da prática frase a frase.
- **Shadowing interativo com gravação e correção:** player estilo Pimsleur integrado à `MediaRecorder API` (grava a voz do usuário para comparação lado a lado com o áudio nativo) e à `SpeechRecognition API` (transcreve a fala e destaca palavras acertadas em verde e ausentes/incorretas em vermelho).
- **Fluxo otimizado para Gemini Live + Atalho `J`:** botão "Missão no Gemini" gera prompt preparado para uso por voz no Gemini Live (o Gemini apenas confirma e aguarda o modo voz) e define o atalho de 1 letra (**`J`**) no chat após encerrar o Live para retornar apenas o bloco JSON de reforço.
- **Experiência mobile-first sofisticada:** tema escuro padrão (com opção claro), navegação operável com um polegar, microinterações fluidas e persistência em `localStorage` com backup `.json`.

**Fora de escopo (V2):**
- Backend próprio, banco de dados externo, login/autenticação ou sincronização automática em nuvem.
- Chamadas em tempo real à API do Gemini ou qualquer API paga de IA/TTS no cliente.
- Avaliação fonética de sotaque por ML externo (a correção usa apenas transcrição nativa da `SpeechRecognition API` + autoavaliação auditiva via `MediaRecorder`).

**Critério objetivo de sucesso:**
- App 100% estático em `index.html`, instalável como PWA e operável offline (exceto `SpeechRecognition`, que depende do navegador/conexão).
- 24 aulas base válidas em `data/lessons.json` (4 por nível A1–C2, 8 a 12 falas cada) com áudios `.mp3` gerados via `edge-tts` e fallback na Web Speech API.
- Filtros combinados (Nível + Tema dinâmico), player de diálogo completo, shadowing com gravação/diff de palavras, fluxo Gemini Live + atalho `J` e importação de JSON passando em todos os testes automatizados e validados em mobile (375px) e desktop (1280px).

---

## 2. Ambiente, Agente e Stack Técnica

- **Sistema Operacional e Shell:** Windows com PowerShell.
- **Agente Executor:** O próprio **Antigravity** atua como agente executor de todo o desenvolvimento, criação das 24 aulas base e automações. **Proibido** incluir `GEMINI_API_KEY`, SDK `google-genai` ou chamadas a APIs externas de LLM.
- **Front-end (Estático / GitHub Pages):**
  - HTML5 semântico, CSS3 moderno (Custom Properties, Grid, Flexbox, animações CSS) e JavaScript Vanilla (ES Modules nativos, sem bundler e sem frameworks npm).
  - Fontes: Google Fonts (`Plus Jakarta Sans` e `Inter`) com fallback de sistema.
  - Persistência: `localStorage` com exportação/importação de backup em `.json`.
  - Áudio e Voz: HTML5 `<audio>` (`.mp3` pré-gerados), fallback `window.speechSynthesis`, gravação via `MediaRecorder` (armazenada apenas em memória/Blob temporário da sessão, nunca no `localStorage`) e reconhecimento via `window.SpeechRecognition || window.webkitSpeechRecognition`.
- **Automação e Validação Local (Python 3.14+ e Node.js 18+):**
  - Python: `edge-tts` (geração em lote de `.mp3` neurais), `pytest` (testes de schema e scripts).
  - Node.js: `node --test` (testes unitários nativos para `srs.js`, `geminiBridge.js` e `speechDiff.js`).

---

## 3. Arquitetura de Pastas e Módulos

```text
fluentloop/
├── GEMINI.md
├── .gitignore
├── index.html                  # Shell da PWA, estrutura semântica e navegação
├── manifest.json               # Metadados PWA
├── sw.js                       # Service Worker (cache App Shell + data/lessons.json + áudios)
├── assets/
│   ├── css/
│   │   └── styles.css          # Design tokens, tema dark/light, layout mobile-first e componentes
│   ├── icons/
│   │   ├── icon-192.svg
│   │   └── icon-512.svg
│   └── js/
│       ├── app.js              # Bootstrap, estado global, roteamento e registro do SW
│       ├── storage.js          # Leitura/escrita no localStorage, migração de schema e backup JSON
│       ├── srs.js              # Motor determinístico de repetição espaçada
│       ├── audio.js            # Player de diálogo completo, Pimsleur (MP3/TTS) e MediaRecorder
│       ├── speechDiff.js       # Wrapper SpeechRecognition + normalização e diff palavra a palavra
│       ├── geminiBridge.js     # Prompt "Missão Gemini Live" (atalho J) e parser resiliente de JSON
│       └── ui.js               # Renderização (Hoje, Trilha com filtros dinâmicos, Aula, Importar, Progresso)
├── data/
│   ├── lessons.json            # Catálogo base com 24 aulas (A1–C2) em UTF-8
│   └── audio/                  # MP3s pré-gerados: data/audio/{lesson_id}/{phrase_id}.mp3
├── scripts/
│   ├── validate_lessons.py     # Validador estrito de schema, contagem de falas e matriz de temas
│   └── generate_audio.py       # Gerador em lote de MP3s via edge-tts (pula arquivos existentes)
└── tests/
    ├── test_lessons.py         # Testes pytest para validate_lessons.py e data/lessons.json
    └── test_app_logic.mjs      # Testes unitários (node --test) para srs.js, geminiBridge.js e speechDiff.js
4. Contratos de Entrada e Saída (Schemas)
4.1 Schema de Aula (data/lessons.json e JSON importado do Gemini)
Encoding obrigatório: UTF-8. Datas no padrão ISO YYYY-MM-DD.

JSON
{
  "id": "b1-project-delay-sync",
  "title": "Alinhando um atraso no projeto",
  "level": "B1",
  "category": "Trabalho",
  "topics": ["Present Perfect", "Phrasal Verbs", "Connected Speech"],
  "grammar_note": "Usa Present Perfect para ações que começaram no passado e impactam o agora ('have run into') combinado com phrasal verbs de rotina corporativa.",
  "accent": "en-US",
  "estimated_minutes": 8,
  "source": "base",
  "created_at": "2026-12-15",
  "scenario": "Reunião rápida de alinhamento entre dois colegas sobre um atraso na entrega da semana.",
  "phrases": [
    {
      "id": "p1",
      "speaker": "Alex",
      "en": "Hey Sam, have you had a chance to look at the timeline yet?",
      "pt": "Oi Sam, você já teve a chance de olhar o cronograma?",
      "chunk": "have a chance to + verb",
      "connected_speech": "look at the → /lʊkəðə/ (ligação direta do 'k' com 'at')",
      "pause_seconds": 5
    }
  ],
  "quiz": [
    {
      "prompt_pt": "Como perguntar se alguém já teve a chance de revisar o arquivo?",
      "options": [
        "Have you had a chance to review the file yet?",
        "Did you had a chance to review the file yet?",
        "Have you chance to review the file?"
      ],
      "correct_index": 0,
      "explanation": "O Present Perfect usa 'have + particípio (had)' para perguntar sobre algo até o momento presente."
    }
  ]
}
4.2 Schema de Estado no localStorage (Chave: fluentloop_state_v2)
Se existir fluentloop_state_v1 no navegador, storage.js deve migrar automaticamente preferences, custom_lessons, progress e streak para fluentloop_state_v2 sem perda de dados.

Campos adicionais em preferences: "recording_enabled": true, "speech_recognition_enabled": true.

4.3 Otimização Obrigatória de HTML para Celulares (Mobile-First)
Tag obrigatória no <head>: <meta name="viewport" content="width=device-width, initial-scale=1.0, viewport-fit=cover">.

Zero rolagem horizontal: overflow-x: hidden em html, body. Carrosséis de chips de filtro (Nível e Temas) devem usar overflow-x: auto interno sem vazar a largura da página.

Quebra responsiva: coluna única abaixo de 768px, expandindo para layout espaçoso em >= 768px.

Navegação de polegar: barra fixa no rodapé no mobile (Hoje, Trilha, Importar, Progresso) com padding-bottom: env(safe-area-inset-bottom) e barra lateral/superior limpa no desktop.

Área de toque: botões, chips de filtro, controles de gravação/shadowing e opções de quiz com altura mínima de 44px.

Feedback visual do Shadowing: exibir a frase-alvo com destaque palavra a palavra (span.word-hit em verde esmeralda, span.word-miss em coral/vermelho suave), percentual de acerto e dois botões claros lado a lado: "Ouvir Nativo" e "Ouvir Minha Voz".

5. Regras de Negócio e Listas Fechadas
Listas Fechadas
level: ["A1", "A2", "B1", "B2", "C1", "C2"]

category: ["Dia a Dia", "Trabalho", "Viagem", "Social", "Reforço Gemini"]

accent: ["en-US", "en-GB"]

source: ["base", "gemini"]

playback_rate: [0.85, 1.0, 1.15]

srs_rating: ["again", "hard", "good", "easy"]

Matriz de Temas Obrigatória nas 24 Aulas Base (topics)
Cada aula deve conter de 2 a 4 tags em topics. As 24 aulas base (4 por nível) devem cobrir, no mínimo, os temas abaixo:

A1: Verb to Be, Simple Present, Present Continuous, Prepositions (in/on/at), Wh- Questions, Rotina e Horas

A2: Simple Past, Future (going to / will), Comparatives & Superlatives, Countable & Uncountable, Basic Modals (can/must/should)

B1: Present Perfect, Past Continuous, Conditionals (1st & 2nd), Phrasal Verbs, Passive Voice, Used to, Connectors

B2: Past Perfect, Conditionals (3rd & Mixed), Reported Speech, Modals of Deduction, Gerund vs. Infinitive, Collocations

C1: Inversion, Cleft Sentences, Idioms, Negotiation & Business, Register & Tone, Connected Speech

C2: Subjunctive & Rhetoric, Subtext & Irony, Precision Vocabulary, Complex Argumentation, Regional Nuances

Regras Determinísticas
Filtros Dinâmicos (ui.js): A lista de chips de tema na aba Trilha é construída dinamicamente a partir da união de topics de todas as aulas (base + importadas), ordenadas por frequência/alfabeticamente, permitindo filtro combinado Nível + Tema + Busca textual.

Player de Diálogo Completo e Shadowing (audio.js + speechDiff.js):

Modo Diálogo Completo: reproduz sequencialmente p1 até pN com intervalo curto (600ms) entre falas e destaque automático da fala ativa na tela.

Modo Shadowing Interativo: Tocar áudio nativo → Ativar gravação (MediaRecorder) + SpeechRecognition simultaneamente durante a janela de fala (ou até o usuário tocar em Parar) → Exibir diff verde/vermelho e habilitar botão "Ouvir Minha Voz".

Normalização do Diff (speechDiff.js): converter para minúsculas, remover pontuação (exceto apóstrofos internos de contrações como I'm, don't), aceitar equivalências comuns de contração (ex: i'm == i am, don't == do not, gonna == going to) e calcular accuracy = acertos / total_palavras_alvo.

Fluxo Gemini Live + Atalho J (geminiBridge.js):

O prompt copiado pelo botão "Missão no Gemini Live" deve instruir o Gemini a:

Responder apenas: "Pronto! Pode ativar o Gemini Live para começarmos." e aguardar a entrada por voz (sem iniciar o diálogo em texto).

Conduzir o roleplay por voz no nível CEFR da aula, focando nos topics e nas expressões-alvo (phrases[].en), fazendo correções curtas e naturais.

Quando o usuário encerrar o Live e enviar apenas a letra J (maiúscula ou minúscula) no chat, responder exclusivamente com um bloco JSON válido no Schema 4.1 (source: "gemini", category: "Reforço Gemini", 3 a 6 frases corrigindo os erros reais do usuário, topics refletindo os erros e 2 perguntas de quiz).

O parser extractLessonJson(rawText) deve remover cercas Markdown e texto fora do primeiro { e último }, preencher defaults seguros se o Gemini omitir created_at ou speaker e validar todos os campos obrigatórios.

Motor SRS (srs.js): manter as regras determinísticas da V1 (again, hard, good, easy).

Vozes (scripts/generate_audio.py): mapear falas por speaker ou índice par/ímpar alternando en-US-AndrewNeural / en-US-AvaNeural (US) e en-GB-RyanNeural / en-GB-SoniaNeural (UK).

6. Validações Obrigatórias e Tratamento de Erros
Validação de Aulas (validate_lessons.py e geminiBridge.js):

Aulas source === "base" devem ter entre 8 e 12 itens em phrases e pelo menos 2 itens em quiz.

Aulas source === "gemini" devem ter entre 3 e 8 itens em phrases e pelo menos 1 item em quiz.

Todas as aulas devem ter topics (array não vazio de 2 a 4 strings) e grammar_note (string não vazia).

validate_lessons.py deve verificar que existem pelo menos 4 aulas base por nível (A1 a C2, total mínimo de 24 aulas).

Rejeitar IDs duplicados, slugs inválidos (^[a-z0-9-]+$) ou correct_index fora do intervalo.

Permissões e Compatibilidade de Microfone/Voz:

Se o navegador não suportar SpeechRecognition, manter a gravação (MediaRecorder) e o timer de shadowing funcionando normalmente, exibindo aviso discreto ("Correção automática de voz indisponível neste navegador — gravação manual ativa").

Se o usuário negar permissão de microfone, degradar graciosamente para o modo shadowing clássico (timer visual sem gravação) sem lançar erro não tratado.

Sempre liberar o MediaStream (track.stop()) ao finalizar a gravação ou sair da aula.

7. Guardrails, Git e Proibições para o Agente
Sem segredos nem caminhos absolutos: usar apenas caminhos relativos; nunca hardcodar chaves ou C:\....

Sem frameworks/bundlers: manter HTML/CSS/JS Vanilla puro compatível com GitHub Pages.

Não salvar áudio no localStorage: gravações do usuário ficam apenas em URL.createObjectURL(blob) durante a sessão e devem ser revogadas (URL.revokeObjectURL) ao trocar de frase/aula.

Validação incremental e commit automático:

Executar um módulo por vez na ordem: (1) atualizar GEMINI.md, scripts/validate_lessons.py e tests/test_lessons.py, (2) expandir data/lessons.json para 24 aulas (8–12 falas + matriz de temas) e validar com pytest, (3) atualizar e rodar scripts/generate_audio.py, (4) implementar speechDiff.js, atualizar geminiBridge.js e storage.js + validar com node --test, (5) atualizar audio.js, ui.js, styles.css, app.js e sw.js.

Após cada módulo passar com 100% de sucesso nos testes no PowerShell (pytest e/ou node --test), executar imediatamente git add e git commit com mensagem descritiva antes de avançar para o próximo módulo.

8. Prioridade, Skills Externas e Checklist de Encerramento
Hierarquia: As regras deste GEMINI.md têm prioridade absoluta sobre qualquer sugestão de skill externa.

Validação visual obrigatória: Ao concluir a UI V2, validar layout, filtros dinâmicos, player de diálogo completo e área de shadowing em desktop (1280x800) e mobile (375x812) usando playwright-cli.

Uso sob demanda: Só executar auditorias completas de design (impeccable) ou revisões/simplificações de código (agent-skills) quando solicitado explicitamente pelo usuário.

Checklist pré-push (antes de subir para o GitHub):

pytest e node --test passando com 100% de sucesso.

python scripts/validate_lessons.py retornando código 0 com as 24 aulas base e áudios .mp3 gerados.

Layout e fluxos validados em desktop e mobile no playwright-cli (sem rolagem horizontal e toque >= 44px).

Polimento visual (impeccable) e revisão final (agent-skills) aplicados se solicitados antes do push.