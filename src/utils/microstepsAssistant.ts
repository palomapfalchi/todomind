/**
 * Assistente local (100% offline-first) para quebrar tarefas complexas em 3 a 5
 * micropassos gentis e de baixo atrito, pensados para TDAH.
 */

interface PatternRule {
  keywords: RegExp;
  variants: string[][];
}

const DOMAIN_RULES: PatternRule[] = [
  {
    keywords: /\b(pagar|boleto|conta|fatura|banco|pix|transfer|finan[çc]|imposto|irpf)\b/i,
    variants: [
      [
        'Abrir o app do banco ou separar o boleto/código',
        'Conferir valor e data de vencimento',
        'Fazer o pagamento ou agendar para o dia certo',
        'Salvar o comprovante (se precisar)',
      ],
      [
        'Encontrar a fatura no e-mail ou aplicativo',
        'Copiar o código de barras ou chave Pix',
        'Concluir o pagamento e marcar como pago',
      ],
    ],
  },
  {
    keywords: /\b(limpar|faxina|organizar|arrumar|quarto|sala|cozinha|banheiro|arm[aá]rio|guarda.?roupa|mesa|casa)\b/i,
    variants: [
      [
        'Pegar um saco de lixo e recolher só o que for lixo (2 min)',
        'Tirar do lugar o que pertence a outro cômodo',
        'Agrupar os itens parecidos em uma pilha só',
        'Guardar um grupinho por vez (sem buscar perfeição)',
      ],
      [
        'Escolher apenas 1 cantinho ou superfície para começar',
        'Colocar um timer leve de 5 minutos e tirar o excesso',
        'Passar pano rápido ou devolver o essencial pro lugar',
      ],
    ],
  },
  {
    keywords: /\b(lou[çc]a|roupa|lavar|m[aá]quina|dobrar|estender)\b/i,
    variants: [
      [
        'Separar o primeiro lote pequeno (sem tentar fazer tudo de uma vez)',
        'Iniciar a lavagem ou colocar na máquina',
        'Estender ou guardar assim que terminar',
      ],
      [
        'Tirar o que já está limpo/seco do caminho primeiro',
        'Fazer só os primeiros 5 minutos com música ou podcast',
        'Finalizar o restante no seu ritmo',
      ],
    ],
  },
  {
    keywords: /\b(mercado|supermercado|compra|feira|farm[aá]cia|hortifruti)\b/i,
    variants: [
      [
        'Dar uma olhada rápida na geladeira e despensa',
        'Anotar só os itens essenciais que estão faltando',
        'Separar sacola reutilizável e ir/fazer pedido',
        'Guardar primeiro os itens gelados ao chegar',
      ],
    ],
  },
  {
    keywords: /\b(m[eé]dic|dentista|consulta|exame|cl[ií]nica|terapia|psic[oó]log|agendar|marcar)\b/i,
    variants: [
      [
        'Separar carteirinha do convênio ou contato da clínica',
        'Enviar mensagem ou ligar perguntando horários livres',
        'Escolher o melhor horário e salvar no Google Agenda',
        'Separar exames/documentos no dia anterior',
      ],
    ],
  },
  {
    keywords: /\b(estudar|prova|curso|aula|ler|livro|resumo|trabalho da facul|tcc|artigo)\b/i,
    variants: [
      [
        'Abrir o material e escolher só 1 tópico pequeno',
        'Ler ou assistir por 10 minutos sem cobrança',
        'Anotar 3 pontos principais com suas palavras',
        'Fazer 1 pausa curta antes de decidir se continua',
      ],
      [
        'Separar caderno/arquivo e silenciar notificações',
        'Revisar o objetivo principal em 2 minutos',
        'Completar o primeiro bloco de estudo (15 min)',
        'Salvar progresso e anotar onde parar',
      ],
    ],
  },
  {
    keywords: /\b(e-?mail|responder|mensagem|whatsapp|ligar|contato|falar com|enviar)\b/i,
    variants: [
      [
        'Abrir a conversa ou rascunho em branco',
        'Escrever a ideia principal em 2 frases simples (sem perfeccionismo)',
        'Revisar rapidinho e clicar em enviar',
      ],
    ],
  },
  {
    keywords: /\b(viajar|viagem|mala|hotel|passagem|voo|roteiro)\b/i,
    variants: [
      [
        'Conferir datas, documentos e reservas principais',
        'Separar roupas básicas por dia + itens de higiene',
        'Separar carregadores, remédios e fones',
        'Fechar a mala e revisar documentos na bolsa de mão',
      ],
    ],
  },
  {
    keywords: /\b(cozinhar|almo[çc]o|jantar|receita|marmita|comida|caf[eé])\b/i,
    variants: [
      [
        'Separar os ingredientes na bancada antes de começar',
        'Lavar/picar o básico primeiro',
        'Preparar o prato principal',
        'Enxaguar os utensílios usados enquanto esfria',
      ],
    ],
  },
  {
    keywords: /\b(relat[oó]rio|apresenta[çc][aã]o|slide|projeto|planilha|documento|proposta|reuni[aã]o)\b/i,
    variants: [
      [
        'Criar o arquivo e escrever apenas o título e 3 tópicos-chave',
        'Preencher o rascunho feio do primeiro tópico (sem editar ainda)',
        'Completar os dados ou exemplos principais',
        'Fazer uma revisão rápida final e salvar/enviar',
      ],
    ],
  },
  {
    keywords: /\b(presente|anivers[aá]rio|festa|comemorar)\b/i,
    variants: [
      [
        'Anotar 2 ou 3 ideias que combinam com a pessoa',
        'Definir faixa de valor e pesquisar rapidinho',
        'Comprar ou encomendar com folga',
        'Separar embalagem ou cartão',
      ],
    ],
  },
  {
    keywords: /\b(academia|treino|caminha|correr|exerc[ií]cio|alongar|yoga)\b/i,
    variants: [
      [
        'Trocar de roupa e encher a garrafa de água (passo zero)',
        'Fazer só 5 minutos de aquecimento para vencer a inércia',
        'Completar o treino no nível de energia de hoje',
      ],
    ],
  },
  {
    keywords: /\b(consertar|arrumar|manuten[çc][aã]o|carro|moto|revis[aã]o|t[eé]cnico)\b/i,
    variants: [
      [
        'Tirar foto ou anotar exatamente qual é o problema',
        'Pesquisar peça ou pedir orçamento para 1–2 lugares',
        'Agendar o conserto ou separar a ferramenta',
        'Testar depois de pronto',
      ],
    ],
  },
];

const GENERIC_VARIANTS: string[][] = [
  [
    'Separar o que você precisa para começar (1 min)',
    'Fazer apenas os primeiros 2 minutos sem buscar perfeição',
    'Concluir a parte principal no seu ritmo',
    'Dar uma olhada rápida e marcar como feito',
  ],
  [
    'Definir qual é o menor passo possível agora',
    'Executar a primeira metade sem distrações',
    'Finalizar os últimos detalhes e encerrar',
  ],
];

export function suggestMicrosteps(
  title: string,
  description = '',
  variantIndex = 0
): string[] {
  const combined = `${title} ${description}`.trim();

  for (const rule of DOMAIN_RULES) {
    if (rule.keywords.test(combined)) {
      const list = rule.variants[variantIndex % rule.variants.length];
      return [...list];
    }
  }

  // Se houver frases separadas por vírgula ou "e" no título/descrição, aproveita como pista
  const cleanDescLines = description
    .split(/\r?\n/)
    .map((line) => line.trim().replace(/^[-*•]\s*/, ''))
    .filter((line) => line.length >= 4 && line.length <= 90);

  if (cleanDescLines.length >= 2 && cleanDescLines.length <= 5 && variantIndex === 0) {
    return cleanDescLines;
  }

  const generic = GENERIC_VARIANTS[variantIndex % GENERIC_VARIANTS.length];
  return [...generic];
}
