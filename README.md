# ToDoMind — PWA de Organização em Caixas (Offline-First + Nuvem)

Aplicativo mobile-first em **pt-BR**, instalável no Android (PWA), pensado para ajudar pessoas neurodivergentes (especialmente com TDAH) a tirar tarefas da cabeça com o mínimo de atrito. Todos os dados funcionam instantaneamente no dispositivo via **IndexedDB (Dexie)** com sincronização opcional em segundo plano via **Supabase**.

Veja o plano completo das próximas versões em [ROADMAP.md](./ROADMAP.md).

## Stack
- Vite + React + TypeScript
- Dexie (`dexie` + `dexie-react-hooks`) — Schema `v5` (UUID + soft-delete + status de sync)
- Supabase (`@supabase/supabase-js`) — Auth (E-mail/Senha, Magic Link, Google) + Postgres com RLS
- `vite-plugin-pwa` (Workbox + App Shortcuts)
- CSS puro com tema claro/escuro automático + alternância manual
- Lucide React (ícones)

## Funcionalidades (v3.0)
- **Login & Nuvem Offline-First (Supabase):** entre com **e-mail + senha**, **Magic Link** ou **Google** pelo Menu `☰`; migração automática dos dados locais ao criar conta e sincronização silenciosa em segundo plano mantendo o app 100% instantâneo offline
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
4. (Opcional) Em **Authentication → Providers → Google**, ative o login com Google.
5. Configure as chaves:
   - Localmente: copie `.env.example` para `.env.local` e preencha `VITE_SUPABASE_URL` e `VITE_SUPABASE_ANON_KEY`.
   - No GitHub Pages: em **Settings → Secrets and variables → Actions**, adicione `VITE_SUPABASE_URL` e `VITE_SUPABASE_ANON_KEY`.

## Publicação no GitHub Pages (HTTPS para instalar no Android)
1. Suba o repositório para o GitHub (branch `main`).
2. Vá em **Settings -> Pages -> Source** e selecione **GitHub Actions**.
3. O workflow em `.github/workflows/deploy.yml` fará o build e deploy automaticamente.
4. Abra a URL gerada no Chrome do Android e toque em **Instalar app**.
