# Roadmap & TODO de Versões — ToDoMind

Plano de evolução do **ToDoMind** com foco em organização visual em caixas, redução de atrito para pessoas neurodivergentes (especialmente TDAH) e sincronização com conta por e-mail e Google Agenda.

---

## v1.0 — Base Offline (Concluída)
- [x] PWA instalável (Android/Desktop) 100% offline com Dexie (IndexedDB)
- [x] CRUD de listas e tarefas (título, prioridade, vencimento opcional, checkbox)
- [x] Ordenação automática (pendentes no topo por vencimento → prioridade → criação)
- [x] Tema claro e escuro com preferência salva localmente

---

## v1.5 — Visual em Caixas & Despejo Rápido (Concluída)
- [x] Migration Dexie `v2` (`color`, `icon`, `pinned`, `order`, `isInbox` nas caixas; `order` nas ações)
- [x] Tela inicial em grade de **Caixas** (estilo Bento / Google Keep) com cor, ícone e opção de fixar no topo
- [x] Checkboxes clicáveis e criação rápida inline direto dentro de cada caixa
- [x] Caixa permanente **Despejo (Inbox)** + barra de captura rápida ("Tirar da cabeça")
- [x] Entrada em lote (multi-linha): colar ou digitar várias linhas gera uma ação por linha
- [x] Mover ação entre caixas ao editar (facilita organizar o que caiu no Despejo)
- [x] Atalhos de aplicativo no PWA (`Despejo Rápido` e `Nova Caixa`)
- [x] Exportação e importação de backup local em JSON (mesclar ou substituir)

---

## v1.6 — Polimento Mobile, Reordenação & Notas (Concluída)
- [x] Migration Dexie `v3` (`description` nas ações e `sortMode` manual/automático nas caixas)
- [x] Despejo e entrada rápida com quebra de linha nativa (`Enter` cria várias linhas → várias ações de uma vez)
- [x] Notificação visual (toast) sempre que itens ou caixas são salvos/movidos
- [x] Reordenação manual de caixas na tela inicial e de ações dentro de cada caixa (com opção de voltar à ordenação automática)
- [x] Campo de **Descrição / Nota** acima do vencimento da ação (exibido no detalhe e sinalizado no card)
- [x] Caixas com altura fixa uniforme exibindo os 2 primeiros itens pendentes + tipografia mais compacta e confortável no celular
- [x] Auditoria completa de botões, fechamento de modais com `×`/`Esc` e botão para limpar data

---

## v2.0 — Foco & Recursos TDAH (Concluída)
- [x] Migration Dexie `v4` (`subtasks`, `dueTime`, `estimatedMinutes`, `energy`, `archivedAt`, `isReusable`)
- [x] **Subtarefas / Micropassos:** quebrar tarefas grandes em passos pequenos com barra de progresso
- [x] **Rotinas reutilizáveis:** botão *"Resetar checklist"* em caixas como Mercado, Rotina da Manhã ou Mala
- [x] **Atrasos sem culpa:** botão de 1 toque *"Trazer atrasadas para hoje"* ou *"Adiar para amanhã"*
- [x] **Etiquetas de tempo e energia:** marcar ações rápidas (2 min / 5 min / 15 min / 30 min / 1h) e nível de energia
- [x] Feedback tátil leve (`navigator.vibrate`) e micro-animação ao concluir ações
- [x] Arrastar e soltar (drag-and-drop) para mover ações entre caixas e reordenar ações (touch + mouse)

---

## v2.5 — Menu Limpo (`☰`), Busca, Arquivamento & Lembretes (Concluída)
- [x] **Menu Hambúrguer (`☰`):** drawer lateral concentrando visões, reordenação de caixas, lembretes, tema e backup JSON (mantendo a tela inicial limpa com apenas `☰` e `🔍`)
- [x] **Menu compacto (`⋮`) em cada caixinha:** ações de fixar, editar, resetar checklist, arquivar e excluir sem poluir o card
- [x] **Busca global instantânea (`🔍`):** pesquisa em tempo real por caixas, títulos, descrições e micropassos
- [x] **Filtros rápidos:** filtrar por tempo livre (`Até 5/15/30 min`), nível de energia ou prioridade
- [x] **Arquivar caixas pausadas:** ocultar caixas da tela inicial preservando o histórico, com tela dedicada para restaurar
- [x] **Horário opcional + Lembretes locais:** campo `dueTime` ao lado do vencimento e alertas via Notification API / Service Worker

---

## v3.0 — Login por E-mail, Nuvem Offline-First & Edição de Micropassos (Concluída)
- [x] Migration Dexie `v5` (`uuid`, `syncStatus`, `deletedAt` para soft-delete, `lastSyncedAt`)
- [x] Autenticação com **e-mail + senha** e **Magic Link** via **Supabase** integrado ao Menu `☰` (com schema SQL + RLS pronto em `supabase/schema.sql`)
- [x] Migração automática dos dados locais do dispositivo ao entrar/criar conta + reconciliação da caixa *Despejo* entre dispositivos
- [x] Sincronização em segundo plano entre celular e computador mantendo a interface 100% instantânea offline
- [x] **Edição de micropassos:** editar o texto dos micropassos diretamente no formulário da ação e inline no card da tarefa

---

## v4.0 — Integração com Google Agenda & Gestos Mobile (Concluída)
- [x] Migration Dexie `v6` (`calendarSync`, `googleEventId` nas ações e `calendarAutoSync` nas caixas) + tabela segura `google_calendar_connections` no Supabase
- [x] Conexão OAuth com Google Calendar via Supabase Edge Function (`supabase/functions/google-calendar`) com tokens protegidos no backend, acessível pelo Menu `☰`
- [x] Sincronização bidirecional seletiva com checkbox `[ ] Incluir no Google Agenda` na ação (e padrão opcional por caixa, ex.: *Compromissos*)
- [x] Visão especial **"Agenda de Hoje"** dentro do ToDoMind exibindo compromissos do Google Calendar + ações agendadas (Hoje e Próximos 7 dias)
- [x] *Time-blocking* em 1 toque: agendar uma tarefa diretamente em um bloco de horário no calendário (com fallback instantâneo via link do Google Agenda)
- [x] **Gesto de voltar no celular:** suporte ao gesto nativo de voltar do Android (History API `popstate`) e deslizar da esquerda para a direita com indicador visual

---

## v4.5 — Expansão, Compartilhamento & Comando de Voz (Concluída)
- [x] Migration Dexie `v7` (`ownerId`, `sharedByEmail`, `isShared`) + tabela `list_shares` e políticas RLS compartilhadas no Supabase
- [x] **Login com Google (OAuth provider):** botão *"Entrar com Google"* integrado ao modal de Conta no Menu `☰` (além de e-mail + senha e Magic Link)
- [x] **Captura por voz (Web Speech API `pt-BR`):** ditar ideias direto para a caixa *Despejo* ou para qualquer caixa específica (suportando *"nova linha"* para criar vários itens)
- [x] **Compartilhamento de caixas específicas:** convidar pessoas por e-mail pelo menu `⋮` da caixa (ex.: *Mercado* compartilhada com família) com edição colaborativa sincronizada
- [x] **Assistente opcional de micropassos:** botão *"Sugerir passos"* no formulário da ação que quebra tarefas complexas em 3 a 5 micropassos editáveis (100% offline-first)
- [x] **Estatísticas gentis de progresso:** visão **Meu progresso** no Menu `☰` celebrando conquistas do dia, dos últimos 7 dias e micropassos — sem punição por sequências perdidas
- [x] **Modo Baixo Estímulo:** alternador no Menu `☰` aplicando paleta neutra, ocultando badges secundários e reduzindo movimento para dias de sobrecarga sensorial
