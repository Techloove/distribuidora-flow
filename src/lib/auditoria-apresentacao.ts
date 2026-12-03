import { brl, dataBr, dataHoraBr, mesBr } from "./formatacao";

export type ObjetoAuditoria = Record<string, unknown>;
export type EventoAuditoria = ObjetoAuditoria & {
  id: string;
  tabela: string;
  acao: string;
  created_at: string;
  user_id: string | null;
  registro_id: string | null;
  detalhe: unknown;
  responsavel?: string | null;
};
export const MODULOS_AUDITORIA: Record<string, string> = {
  pedidos: "Pedidos",
  pedido_itens: "Itens do pedido",
  produtos: "Produtos",
  clientes: "Clientes",
  pessoas: "Cadastro unificado",
  fornecedores: "Fornecedores",
  representantes: "Representantes",
  compras: "Compras",
  compra_itens: "Itens da compra",
  contas_receber: "Contas a receber",
  contas_pagar: "Contas a pagar",
  boletos: "Boletos",
  devolucoes: "Devoluções",
  devolucao_itens: "Itens da devolução",
  cargas: "Cargas",
  expedicoes: "Expedição",
  entregas: "Entregas",
  comissoes: "Comissões",
  regras_comissao: "Regras de comissão",
  comissao_faixas: "Faixas de comissão",
  comissao_pagamentos: "Pagamentos de comissão",
  centros: "Lojas",
  depositos: "Depósitos",
  inventarios: "Inventários",
  estoque_movimentos: "Movimentações de estoque",
  estoque_saldos: "Saldos do estoque",
  profiles: "Usuários",
  user_roles: "Papéis dos usuários",
  parametros: "Configurações",
  regras_administrativas_393: "Restrições administrativas",
  sicredi_config: "Configuração Sicredi",
  sicredi_cnab_config: "Configuração CNAB Sicredi",
  sicoob_config_316: "Configuração Sicoob",
  formas_pagamento: "Formas de pagamento",
  rotas: "Rotas",
  descontos_peso: "Descontos por peso",
  movimentos_financeiros: "Movimentos financeiros",
  contas_financeiras: "Contas financeiras",
};
const CAMPOS: Record<string, string> = {
  ajuste_acrescimo: "Acréscimo de arredondamento",
  total_calculado: "Total calculado com os encargos",
  valor_nominal: "Valor nominal",
  valor_recebido: "Valor recebido no banco",
  comissoes_somente_admin: "Comissões somente por administradores",
  id: "Código interno",
  centro_id: "Loja",
  cliente_id: "Cliente",
  pessoa_id: "Cadastro unificado",
  representante_id: "Vendedor / representante",
  fornecedor_id: "Fornecedor",
  produto_id: "Produto",
  pedido_id: "Pedido",
  compra_id: "Compra",
  deposito_id: "Depósito",
  rota_id: "Rota",
  forma_pagamento_id: "Forma de pagamento",
  conta_financeira_id: "Conta financeira",
  categoria_id: "Categoria",
  created_by: "Criado por",
  updated_by: "Alterado por",
  user_id: "Usuário",
  profile_id: "Usuário",
  created_at: "Criado em",
  updated_at: "Atualizado em",
  registro_id: "Registro",
  acao: "Ação",
  tabela: "Módulo",
  detalhe: "Detalhes",
  razao_social: "Razão social",
  nome_fantasia: "Nome fantasia",
  cnpj_cpf: "CPF / CNPJ",
  inscricao_estadual: "Inscrição estadual",
  preco: "Preço",
  preco_venda: "Preço de venda",
  preco_custo: "Preço de custo",
  custo_medio: "Custo médio",
  ultimo_custo: "Último custo",
  total_liquido: "Total líquido",
  total_bruto: "Total bruto",
  frete_valor: "Valor do frete",
  custo_frete: "Custo do frete",
  desconto_valor: "Valor do desconto",
  juros: "Juros",
  multa: "Multa",
  valor_pago: "Valor pago",
  limite_credito: "Limite de crédito",
  comissao_percentual: "Comissão (%)",
  markup_percentual: "Markup (%)",
  estoque_atual: "Estoque atual",
  estoque_minimo: "Estoque mínimo",
  quantidade: "Quantidade",
  qtd: "Quantidade",
  parcelas: "Número de parcelas",
  data_pedido: "Data do pedido",
  nosso_numero: "Nosso número",
  seu_numero: "Número do documento",
  nf_numero: "Número da nota fiscal",
  modalidade_venda: "Modalidade de venda",
  faturado_em: "Faturado em",
  motivo: "Motivo",
  chave: "Configuração",
  sessao: "Sessão",
  antes: "Antes",
  depois: "Depois",
  anterior: "Anterior",
  novo: "Novo",
  nova: "Nova",
  esperado: "Esperado",
};
const ESTADOS: Record<string, string> = {
  ativo: "Ativo",
  inativo: "Inativo",
  bloqueado: "Bloqueado",
  aberto: "Em aberto",
  pago: "Pago",
  parcial: "Parcial",
  cancelado: "Cancelado",
  registrado: "Registrado",
  liquidado: "Liquidado",
  rascunho: "Rascunho",
  digitacao: "Em digitação",
  aprovado: "Aprovado",
  confirmado: "Confirmado",
  aguardando_aprovacao: "Aguardando aprovação",
  separacao: "Em separação",
  separado: "Separado",
  conferido: "Conferido",
  entregue: "Entregue",
  orcamento: "Orçamento",
  recusado: "Recusado",
  estoque: "Estoque",
  intermediacao: "Intermediação",
  producao: "Produção",
  homologacao: "Homologação",
  pix: "Pix",
  boleto: "Boleto",
  prevista: "Prevista",
  liberada: "Liberada",
  paga: "Paga",
  api: "API bancária",
};
export const objetoAuditoria = (v: unknown): ObjetoAuditoria =>
  v && typeof v === "object" && !Array.isArray(v) ? (v as ObjetoAuditoria) : {};
export const uuidAuditoria = (v: unknown): v is string =>
  typeof v === "string" && /^[\da-f]{8}-[\da-f]{4}-[\da-f]{4}-[\da-f]{4}-[\da-f]{12}$/i.test(v);
export const campoTecnicoAuditoria = (campo: string) =>
  /^(id|created_at|updated_at|sessao|txid|hash|request_id|operacao_id)$/.test(campo);
const TERMOS: Record<string, string> = {
  condicoes: "condições",
  emissao: "emissão",
  liquidacao: "liquidação",
  operacao: "operação",
  comissao: "comissão",
  observacoes: "observações",
  situacao: "situação",
  aprovacao: "aprovação",
  codigo: "código",
  numero: "número",
  preco: "preço",
  unitario: "unitário",
  estoque: "estoque",
  percentual: "percentual",
  alteracao: "alteração",
  usuario: "usuário",
  beneficiario: "beneficiário",
  diario: "diário",
  juros: "juros",
  cobranca: "cobrança",
  producao: "produção",
  homologacao: "homologação",
  cancelamento: "cancelamento",
  inscricao: "inscrição",
  bancaria: "bancária",
  previsao: "previsão",
  maximo: "máximo",
  minimo: "mínimo",
  endereco: "endereço",
  configuracao: "configuração",
  descricao: "descrição",
  condicao: "condição",
  geracao: "geração",
  reducao: "redução",
  conferencia: "conferência",
  devolucao: "devolução",
};
export function rotuloAuditoria(campo: string): string {
  return (
    CAMPOS[campo] ??
    campo
      .replace(/_id$/, "")
      .split("_")
      .map((p) => TERMOS[p] ?? p)
      .join(" ")
      .replace(/^./, (c) => c.toUpperCase())
  );
}
export const moduloAuditoria = (tabela: string) =>
  MODULOS_AUDITORIA[tabela] ?? rotuloAuditoria(tabela);
export function tipoAuditoria(acao: string) {
  const a = acao.toLowerCase();
  if (["insert", "insert_campos"].includes(a)) return "criacao";
  if (["update", "update_campos"].includes(a)) return "alteracao";
  if (["delete", "delete_campos"].includes(a)) return "exclusao";
  return "operacao";
}
export const TIPOS_AUDITORIA = {
  criacao: "Criação",
  alteracao: "Alteração",
  exclusao: "Exclusão",
  operacao: "Operação",
};
export function acaoAuditoria(acao: string) {
  const tipo = tipoAuditoria(acao);
  if (tipo !== "operacao")
    return {
      criacao: "Registro criado",
      alteracao: "Registro alterado",
      exclusao: "Registro excluído",
    }[tipo];
  const conhecidas: Record<string, string> = {
    arredondamento_sicoob: "Arredondamento na liquidação Sicoob",
    arredondamento_liquidacao: "Arredondamento na liquidação Sicredi",
    alterar_restricao_comissoes: "Restrição administrativa de comissões alterada",
    acesso_sessao: "Acesso ao sistema",
    confirmar_pedido: "Pedido confirmado",
    receber_compra: "Compra recebida",
    cancelar_pedido: "Pedido cancelado",
    negociar_confirmado: "Preço de pedido confirmado negociado",
    negociar_preco_item: "Preço do item negociado",
    trocar_representante: "Vendedor / representante alterado",
    instalada: "Atualização instalada",
  };
  const nome = acao.replace(/_\d+$/, "");
  return conhecidas[nome] ?? rotuloAuditoria(nome);
}
export type AlteracaoAuditoria = { campo: string; antes: unknown; depois: unknown };
const igual = (a: unknown, b: unknown): boolean => {
  if (a === b) return true;
  if (Array.isArray(a) && Array.isArray(b))
    return a.length === b.length && a.every((v, i) => igual(v, b[i]));
  if (a && b && typeof a === "object" && typeof b === "object") {
    const ka = Object.keys(a),
      kb = Object.keys(b);
    return (
      ka.length === kb.length &&
      ka.every(
        (k) => Object.hasOwn(b, k) && igual((a as ObjetoAuditoria)[k], (b as ObjetoAuditoria)[k]),
      )
    );
  }
  return false;
};
export function detalhesAuditoria(detalhe: unknown) {
  const d = objetoAuditoria(detalhe);
  const temPar = (a: string, b: string) => Object.hasOwn(d, a) || Object.hasOwn(d, b);
  const par = temPar("antes", "depois")
    ? ["antes", "depois"]
    : Object.hasOwn(d, "anterior") && (Object.hasOwn(d, "novo") || Object.hasOwn(d, "nova"))
      ? ["anterior", Object.hasOwn(d, "novo") ? "novo" : "nova"]
      : null;
  const alteracoes: AlteracaoAuditoria[] = [];
  const informacoes: ObjetoAuditoria = {};
  if (par) {
    const a = d[par[0]!],
      b = d[par[1]!];
    if (
      (a != null && typeof a !== "object") ||
      (b != null && typeof b !== "object") ||
      Array.isArray(a) ||
      Array.isArray(b)
    ) {
      if (!igual(a, b)) alteracoes.push({ campo: "valor", antes: a, depois: b });
    } else {
      const antes = objetoAuditoria(a),
        depois = objetoAuditoria(b);
      for (const campo of new Set([...Object.keys(antes), ...Object.keys(depois)])) {
        if (!igual(antes[campo] ?? null, depois[campo] ?? null))
          alteracoes.push({ campo, antes: antes[campo], depois: depois[campo] });
      }
    }
  }
  for (const [campo, valor] of Object.entries(d)) {
    if (par?.includes(campo)) continue;
    const m = /^(.*)_(antes|anterior)$/.exec(campo);
    if (m) {
      const fim = [`${m[1]}_depois`, `${m[1]}_novo`, `${m[1]}_nova`].find((k) =>
        Object.hasOwn(d, k),
      );
      if (fim) {
        if (!igual(valor, d[fim])) alteracoes.push({ campo: m[1]!, antes: valor, depois: d[fim] });
        continue;
      }
    }
    if (
      /_(depois|novo|nova)$/.test(campo) &&
      Object.keys(d).some(
        (k) =>
          k === campo.replace(/_(depois|novo|nova)$/, "_antes") ||
          k === campo.replace(/_(depois|novo|nova)$/, "_anterior"),
      )
    )
      continue;
    if (valor !== null && valor !== undefined) informacoes[campo] = valor;
  }
  return { alteracoes, informacoes };
}
export function textoValorAuditoria(valor: unknown, campo: string): string {
  if (valor === null || valor === undefined || valor === "") return "Não informado";
  if (typeof valor === "boolean") return valor ? "Sim" : "Não";
  if (uuidAuditoria(valor)) return "Registro vinculado não disponível";
  if (["competencia", "mes"].includes(campo)) return mesBr(valor);
  if (/^(data(?:_|$)|vencimento|vigencia_|periodo_(inicio|fim))|(_em|_at)$/.test(campo))
    return /(_em|_at)$/.test(campo) ? dataHoraBr(valor) : dataBr(valor);
  const numero =
    typeof valor === "number" || (typeof valor === "string" && /^-?\d+(\.\d+)?$/.test(valor));
  if (
    numero &&
    !/(percentual|percent|_kg|_dias|_id)$/.test(campo) &&
    /^(valor($|_)|preco($|_)|custo($|_)|total($|_)|saldo$|frete_valor$|desconto_valor$|limite_credito$|juros$|multa$|acrescimo$|ajuste_acrescimo$|desconto$|ultimo_custo$)/.test(
      campo,
    )
  )
    return brl(valor);
  if (numero && /(percentual|percent|_pct)$/.test(campo))
    return `${Number(valor).toLocaleString("pt-BR", { maximumFractionDigits: 4 })}%`;
  if (typeof valor === "number") return valor.toLocaleString("pt-BR", { maximumFractionDigits: 6 });
  if (typeof valor === "object")
    return Array.isArray(valor) ? `${valor.length} registro(s)` : "Dados complementares";
  return /^(status|situacao|modalidade_venda|ambiente|canal|tipo|modo|forma)$/.test(campo)
    ? (ESTADOS[String(valor)] ?? rotuloAuditoria(String(valor)))
    : String(valor);
}

// Lista fechada: nunca usa um nome de tabela vindo do log para montar consultas.
export const REFERENCIAS_AUDITORIA: Record<
  string,
  { tabela: string; campos: string; titulo: string }
> = {
  centros: { tabela: "centros", campos: "id,codigo,nome", titulo: "Loja" },
  clientes: { tabela: "clientes", campos: "id,codigo,razao_social,pessoa_id", titulo: "Cliente" },
  pessoas: { tabela: "pessoas", campos: "id,codigo,razao_social", titulo: "Cadastro" },
  fornecedores: { tabela: "fornecedores", campos: "id,codigo,razao_social", titulo: "Fornecedor" },
  representantes: { tabela: "representantes", campos: "id,codigo,nome", titulo: "Representante" },
  produtos: { tabela: "produtos_consulta_324", campos: "id,codigo,descricao", titulo: "Produto" },
  profiles: { tabela: "profiles", campos: "id,nome", titulo: "Usuário" },
  pedidos: { tabela: "pedidos", campos: "id,numero", titulo: "Pedido" },
  compras: { tabela: "compras", campos: "id,numero", titulo: "Compra" },
  rotas: { tabela: "rotas", campos: "id,nome", titulo: "Rota" },
  depositos: { tabela: "depositos", campos: "id,nome", titulo: "Depósito" },
  formas_pagamento: { tabela: "formas_pagamento", campos: "id,nome", titulo: "Forma de pagamento" },
  contas_financeiras: {
    tabela: "contas_financeiras",
    campos: "id,nome",
    titulo: "Conta financeira",
  },
};
const VINCULOS: Record<string, string> = {
  centro_id: "centros",
  cliente_id: "clientes",
  pessoa_id: "pessoas",
  fornecedor_id: "fornecedores",
  representante_id: "representantes",
  produto_id: "produtos",
  pedido_id: "pedidos",
  pedido: "pedidos",
  compra_id: "compras",
  compra: "compras",
  rota_id: "rotas",
  deposito_id: "depositos",
  forma_pagamento_id: "formas_pagamento",
  conta_financeira_id: "contas_financeiras",
  user_id: "profiles",
  profile_id: "profiles",
  created_by: "profiles",
  updated_by: "profiles",
};
export function chaveReferenciaAuditoria(campo: string, valor: unknown, tabela?: string) {
  const grupo = campo === "id" ? tabela : VINCULOS[campo];
  return grupo && REFERENCIAS_AUDITORIA[grupo] && uuidAuditoria(valor) ? `${grupo}:${valor}` : null;
}
export function referenciasEventoAuditoria(evento: EventoAuditoria) {
  const refs = new Map<string, Set<string>>();
  const adicionar = (chave: string | null) => {
    if (!chave) return;
    const [grupo, id] = chave.split(":");
    if (!refs.has(grupo!)) refs.set(grupo!, new Set());
    refs.get(grupo!)!.add(id!);
  };
  adicionar(chaveReferenciaAuditoria("id", evento.registro_id, evento.tabela));
  adicionar(chaveReferenciaAuditoria("user_id", evento.user_id));
  const ler = (v: unknown, tabela?: string, profundidade = 0) => {
    if (profundidade > 8) return;
    if (Array.isArray(v)) {
      v.forEach((x) => ler(x, undefined, profundidade + 1));
      return;
    }
    for (const [campo, valor] of Object.entries(objetoAuditoria(v))) {
      adicionar(chaveReferenciaAuditoria(campo, valor, tabela));
      if (valor && typeof valor === "object")
        ler(
          valor,
          ["antes", "depois", "anterior", "novo", "nova"].includes(campo) ? tabela : undefined,
          profundidade + 1,
        );
    }
  };
  ler(evento.detalhe, evento.tabela);
  return refs;
}
export function nomeReferenciaAuditoria(grupo: string, row: ObjetoAuditoria) {
  const nome = row["nome"] ?? row["razao_social"] ?? row["descricao"];
  const codigo = row["codigo"] ?? row["numero"];
  return nome
    ? `${codigo ? `${codigo} · ` : ""}${nome}`
    : `${REFERENCIAS_AUDITORIA[grupo]?.titulo ?? "Registro"} ${codigo ?? "vinculado"}`;
}
