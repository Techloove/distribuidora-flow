const uid = "00000000-0000-4000-8000-000000000001",
  center = "00000000-0000-4000-8000-000000000010";
const id = (n) => "00000000-0000-4000-8000-" + String(n).padStart(12, "0");
const long = "Distribuidora de Materiais e Ferragens com Nome Extenso para Conferência Visual";
const cliente = {
  id: id(20),
  codigo: "CLI-00001",
  razao_social: long,
  nome_fantasia: "Loja com nome longo no centro da cidade",
  rota_id: id(30),
  representante_id: id(40),
  centro_id: center,
  pessoa_id: id(20),
  ativo: true,
  status: "ativo",
  limite_credito: 9999999,
  is_cliente: true,
  telefone: "(28) 99999-9999",
  cnpj_cpf: "00.000.000/0001-00",
  cidade: "São José do Calçado",
  uf: "ES",
  logradouro: "Rua de teste com endereço comprido",
  numero: "123",
  bairro: "Centro",
};
const produto = {
  id: id(50),
  codigo: "PROD-123456",
  descricao: "Arame galvanizado reforçado com descrição longa para testar leitura no telefone",
  unidade: "UN",
  peso_kg: 1,
  preco_venda: 12345.67,
  custo_medio: 100,
  estoque_atual: 10000,
  ativo: true,
  centro_id: center,
};
const pedido = {
  id: id(60),
  numero: 12345678,
  cliente_id: cliente.id,
  centro_id: center,
  rota_id: id(30),
  representante_id: id(40),
  created_by: uid,
  data_pedido: "2026-10-29",
  status: "rascunho",
  tipo_documento: "pedido",
  total_liquido: 1234567.89,
  total_itens: 1234567.89,
  parcelas: 3,
  forma_pagamento_id: id(70),
  observacoes:
    "Entregar pela entrada lateral. Observação longa de exemplo para testar a apresentação do pedido.",
};
const titulo = {
  id: id(80),
  cliente_id: cliente.id,
  pedido_id: pedido.id,
  centro_id: center,
  documento: "PED-12345678",
  parcela: 1,
  valor: 1234567.89,
  valor_pago: 0,
  saldo: 1234567.89,
  vencimento: "2026-11-30",
  status: "aberto",
  cliente: long,
  razao_social: long,
};
const boleto = {
  id: id(90),
  cliente_id: cliente.id,
  pedido_id: pedido.id,
  conta_receber_id: titulo.id,
  centro_id: center,
  documento: titulo.documento,
  parcela: 1,
  nosso_numero: "600000123",
  valor: 1234567.89,
  status: "registrado",
  canal: "api",
  banco: "sicredi",
  data_emissao: "2026-10-29",
  vencimento: "2026-11-30",
  pedidos: { status: "cancelado" },
  ajuste_pedido_motivo_285:
    "Cliente solicitou cancelamento com texto longo para verificar avisos na apresentação do celular.",
  ajuste_pedido_tipo_285: "cancelamento_pedido",
};
const separacao = {
  pedido_id: pedido.id,
  item_id: id(100),
  produto_id: produto.id,
  centro_id: center,
  numero: pedido.numero,
  cliente: long,
  produto: produto.descricao,
  produto_codigo: produto.codigo,
  codigo: produto.codigo,
  rota: "Rota Caparaó e Municípios Vizinhos",
  representante: "Representante Comercial Exemplo Sobrenome",
  status: "separacao",
  quantidade: 100,
  quantidade_pedida: 100,
  quantidade_separada: 25,
  estoque_atual: 10000,
  sequencia: 1,
};
const rows = {
  profiles: [
    {
      id: uid,
      ativo: true,
      cadastro_status: "aprovado",
      precisa_completar_cadastro: false,
      nome: "Administrador de teste",
    },
  ],
  user_roles: [{ role: "admin" }],
  centros: [{ id: center, nome: "Loja Matriz com nome extenso para teste de apresentação" }],
  clientes: [cliente],
  pessoas: [cliente],
  produtos: [produto],
  rotas: [{ id: id(30), nome: "Rota Caparaó e Municípios Vizinhos", ativo: true }],
  representantes: [
    { id: id(40), profile_id: uid, nome: "Representante Comercial Exemplo Sobrenome", ativo: true },
  ],
  formas_pagamento: [{ id: id(70), nome: "Boleto bancário em três parcelas", ativo: true }],
  pedidos: [pedido],
  pedido_itens: [
    {
      id: id(100),
      pedido_id: pedido.id,
      produto_id: produto.id,
      quantidade: 100,
      preco_unitario: 12345.6789,
      total: 1234567.89,
      created_at: "2026-10-29T12:00:00Z",
    },
  ],
  boletos: [boleto],
  contas_receber: [titulo],
  vw_titulos_receber: [titulo],
  vw_titulos_pagar: [{ ...titulo, fornecedor: long }],
  vw_separacao: [separacao],
  vw_cargas: [
    {
      id: id(110),
      numero: 12345,
      centro_id: center,
      data: "2026-10-29",
      rota: "Rota Caparaó e Municípios Vizinhos",
      motorista: "Motorista de exemplo com nome completo",
      placa: "ABC1D23",
      pedidos: 100,
      clientes: 45,
      peso_kg: 12345.678,
      valor_total: 1234567.89,
      status: "em_preparacao",
    },
  ],
  vw_expedicoes: [
    {
      id: id(120),
      numero: 12345,
      pedido_id: pedido.id,
      centro_id: center,
      status: "aguardando",
      previsao_entrega: "2026-11-01",
    },
  ],
};
module.exports = { uid, center, id, rows, pedido };
module.exports.rpcs = {
  prazo_padrao_loja_392: 30,
  agenda_clientes_228: {
    rows: [
      {
        ...cliente,
        cliente_id: cliente.id,
        centro_id: center,
        aberto: 1234567.89,
        vencido: 12345,
        ultima_compra: "2026-08-01",
        dias_sem_comprar: 89,
      },
    ],
    count: 1,
    resumo: { aberto: 1234567.89, vencido: 12345, sem_comprar: 1, potencial: 12345 },
  },
  agenda_titulos_228: { rows: [], count: 0 },
  entregas_listar_232: {
    rows: [
      {
        expedicao_id: id(120),
        pedido_id: pedido.id,
        numero: pedido.numero,
        status: "em_rota",
        pedido_status: "em_rota",
        cliente: long,
        codigo_cliente: "CLI-00001",
        cidade: cliente.cidade,
        uf: "ES",
        endereco: cliente.logradouro,
        telefone: cliente.telefone,
        rota: "Rota Caparaó e Municípios Vizinhos",
        centro: "Matriz",
        motorista: "Motorista exemplo",
        romaneio: 12345,
        carga_numero: 12345,
        itens: 10,
        parcial: false,
        data_pedido: "2026-10-29",
        data_saida: "2026-10-29",
        previsao_entrega: "2026-11-01",
      },
    ],
    count: 1,
    pendentes: 1,
    entregues: 0,
    rotas: [{ id: id(30), nome: "Rota Caparaó e Municípios Vizinhos" }],
  },
  relatorio_vendas_filtros_230: {
    rotas: rows.rotas,
    representantes: rows.representantes,
    centros: rows.centros,
    cidades: ["São José do Calçado"],
  },
  relatorio_vendas_230: {
    rentabilidade: true,
    totais: { vendas: 1234567.89, pedidos: 1, clientes: 1 },
    anterior: {},
    ranking: [],
    grupos: 0,
    pedidos: [],
    mensal: [],
    comparativo: [],
    produtos: [],
    comissoes: [],
    comparativo_inicio: "2026-09-01",
    comparativo_fim: "2026-09-30",
  },
};

// Perfil alternativo para conferir o painel e a carteira no telefone.
if (process.env.MOBILE_ROLE === "representante") {
  rows.user_roles = [{ role: "representante" }];
  rows.role_menus = [
    "dashboard",
    "pedidos",
    "pessoas",
    "produtos",
    "agenda-comercial",
    "metas",
    "comissoes",
  ].map((path) => ({ role: "representante", path: "/" + path }));
  module.exports.rpcs.minhas_permissoes = [
    "clientes_reativar",
    "cobranca_acompanhar",
    "pedidos_orcamentos",
    "clientes_cadastrar",
  ];
  module.exports.rpcs.painel_vendas_representante_284 = {
    ano: 2026,
    total: 1234567.89,
    carteira: 100,
    credito_pendente: 5,
    meses: Array.from({ length: 12 }, (_, i) => ({ mes: i + 1, valor: 1234567.89, pedidos: 100 })),
  };
}
// Projeção de leitura usada no cadastro e nas opções de produtos.
module.exports.rows.produtos_consulta_324 = module.exports.rows.produtos;

// Mantém a sessão fictícia compatível com a verificação atual de mensalidade.
module.exports.rpcs.saas_status_330 = {
  proprietario: false,
  master: false,
  bloqueado: false,
  controle_ativo: false,
  estado: "nao_configurado",
  vencimento: null,
  limite_regularizacao: null,
};
module.exports.rpcs.dashboard_resumo_mes_307 = {
  clientes: 1,
  produtos: 1,
  pedidosAbertos: 1,
  vendasConfirmadas: 1234567.89,
  receber: 1234567.89,
  receberVencido: 500,
  pagar: 12345,
  pagarVencido: 10,
  comissoes: 1000,
  alertas: [],
};
module.exports.rpcs.dashboard_rankings_mes_307 = { rotas: [], representantes: [], produtos: [] };
