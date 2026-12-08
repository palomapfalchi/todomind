# ToDoMind — PWA de Organização em Caixas (Offline-First + Nuvem)

Aplicativo mobile-first em **pt-BR**, instalável no Android (PWA), pensado para ajudar pessoas neurodivergentes (especialmente com TDAH) a tirar tarefas da cabeça com o mínimo de atrito. Todos os dados funcionam instantaneamente no dispositivo via **IndexedDB (Dexie)** com sincronização opcional em segundo plano via **Supabase**.

Veja o plano completo das próximas versões em [ROADMAP.md](./ROADMAP.md).

## Stack
- Vite + React + TypeScript
- Dexie (`dexie` + `dexie-react-hooks`) — Schema `v7` (UUID + soft-delete + sync + Google Agenda + compartilhamento)
- Supabase (`@supabase/supabase-js`) — Auth (E-mail/Senha, Magic Link e Google), Postgres com RLS (`list_shares`) e Edge Function (`google-calendar`)
- `vite-plugin-pwa` (Workbox + App Shortcuts)
- Web Speech API (`pt-BR`) para captura por voz
- CSS puro com tema claro/escuro + Modo Baixo Estímulo
- Lucide React (ícones)

## Funcionalidades (v4.5)
- **Captura por voz (`pt-BR`):** dite tarefas direto na barra de Despejo ou dentro de qualquer caixa (dizendo *"nova linha"* para criar várias ações)
- **Compartilhamento de caixas:** compartilhe caixas específicas (como *Mercado*) por e-mail pelo menu `⋮` da caixa
- **Assistente de micropassos, Progresso Gentil & Modo Baixo Estímulo:** quebre tarefas em 3–5 passos com 1 toque (offline), acompanhe conquistas sem culpa em **Meu progresso** e ative a paleta neutra de baixo estímulo pelo Menu `☰`
- **Google Agenda & Agenda de Hoje:** checkbox `[ ] Incluir no Google Agenda` em cada ação (e padrão opcional por caixa, como *Compromissos*), visão **Agenda de Hoje** (Hoje e Próximos 7 dias), **Time-blocking em 1 toque** e conexão OAuth segura via Supabase Edge Function
- **Navegação mobile por gesto de voltar:** suporte ao gesto nativo de voltar do Android (`popstate`) + gesto de deslizar da esquerda para a direita para retornar à tela anterior sem fechar o app
- **Login & Nuvem Offline-First (Supabase):** entre com **Google**, **e-mail + senha** ou **Magic Link** pelo Menu `☰`; migração automática dos dados locais ao criar conta e sincronização silenciosa em segundo plano mantendo o app 100% instantâneo offline
- **Interface limpa com Menu Hambúrguer (`☰`) e menu `⋮` nas caixinhas:** tela inicial minimalista (apenas `☰` e `🔍` no topo), reunindo conta/nuvem, reordenação, lembretes, arquivadas, tema e backup no drawer lateral
- **Visual em Caixas (Grid Bento uniforme):** caixas com altura fixa exibindo o nome completo e os 2 primeiros itens pendentes, cor, ícone, fixação no topo e arquivamento de caixas pausadas
- **Busca global instantânea (`🔍`) & Filtros rápidos:** pesquise em todas as caixas, notas e micropassos e filtre por tempo livre (`Até 5/15/30 min`), energia ou prioridade
- **Despejo Rápido multi-linha ("Tirar da cabeça"):** barra fixa no topo com caixa **Despejo (Inbox)** permanente onde pular linha (`Enter`) cria várias ações de uma única vez
- **Arrastar e soltar (touch + mouse):** arraste ações de uma caixa para outra (na tela inicial ou pela barra destino dentro da caixa) e reordene arrastando
- **Recursos pensados para TDAH:**
  - **Micropassos / Subtarefas editáveis** (edição rápida direto no card da ação e no formulário) com barra de progresso interativa
  - **Rotinas reutilizáveis** com botão *"Resetar checklist"* (ideal para Mercado, Casa, Mala)
  - **Atrasos sem culpa** com botões de 1 toque *"Trazer para hoje"* e *"Adiar p/ amanhã"*
  - **Etiquetas de tempo estimado** (`2 min` a `1h`), **nível de energia**, **horário opcional** e **lembretes locais** (Notification API)
  - **Feedback tátil leve** (`navigator.vibrate`) e micro-animação ao concluir ações
- **Backup local em JSON & PWA instalável:** exporte/importe dados e use os atalhos no ícone do app Android (*Despejo Rápido* e *Nova Caixa*)

## Como rodar localmente

```bash
npm install
npm run pwa-assets
npm run dev
```

## Configurar Nuvem (Supabase — opcional)
1. Crie um projeto gratuito em [supabase.com](https://supabase.com).
2. No **SQL Editor**, cole e execute o conteúdo de [supabase/schema.sql](./supabase/schema.sql).
3. Em **Authentication → URL Configuration**, adicione sua URL do app (ex.: `https://palomapfalchi.github.io/todomind/` e `http://localhost:5173/`) em **Site URL** e **Redirect URLs**.
4. Configure as chaves:
   - Localmente: copie `.env.example` para `.env.local` e preencha `VITE_SUPABASE_URL` e `VITE_SUPABASE_ANON_KEY`.
   - No GitHub Pages: em **Settings → Secrets and variables → Actions**, adicione `VITE_SUPABASE_URL` e `VITE_SUPABASE_ANON_KEY`.

## Publicação no GitHub Pages (HTTPS para instalar no Android)
1. Suba o repositório para o GitHub (branch `main`).
2. Vá em **Settings -> Pages -> Source** e selecione **GitHub Actions**.
3. O workflow em `.github/workflows/deploy.yml` fará o build e deploy automaticamente.
4. Abra a URL gerada no Chrome do Android e toque em **Instalar app**.
