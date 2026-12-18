import { lerPaginas, erroTempoConsulta } from "./paginacao";
import type { SupabaseClient } from "@supabase/supabase-js";
import { queryOptions } from "@tanstack/react-query";
type Row = Record<string, unknown>;

// Preserva o formato consumido pelos adaptadores sem transferir o retorno bancário inteiro.
export function montarBoletoLista({
  situacao,
  situacaoBoleto,
  cancelamento_sicredi_pendente,
  solicitacao,
  abatimento,
  descontos,
  tipoDesconto,
  ...row
}: Row): Row {
  return {
    ...row,
    retorno: {
      situacao,
      situacaoBoleto,
      cancelamento_sicredi_pendente,
      resposta_baixa: { _solicitado_em_sistema: solicitacao },
      abatimento,
      descontos,
      tipoDesconto,
    },
  };
}
export function consultaBoletos(
  client: SupabaseClient | null,
  usuario: string | undefined,
  centro: string,
  modalidade: string,
  hoje: string,
  status: string,
  ids?: string[],
) {
  const prioridade = status === "vencido";
  return queryOptions({
    staleTime: 60_000,
    retry: (tentativa, erro) => tentativa < 1 && !erroTempoConsulta(erro),
    queryKey: [
      ...[
        "boletos",
        "lista-operacional",
        usuario,
        centro,
        prioridade ? hoje : status || "completa",
      ],
      modalidade,
      ids ?? null,
    ],
    enabled: !!client && !!usuario && (!ids || ids.length > 0),
    queryFn: async ({ signal }) => {
      // O histórico de cada boleto envolve várias relações. Em timeout, retomar só a página afetada.
      const rows = await lerPaginas<Row>(
        (inicio, fim) => {
          signal.throwIfAborted();
          let query = client!
            .from("boletos")
            .select(
              "id,centro_id,banco,canal,ambiente,status,cliente_id,conta_receber_id,pedido_id,documento,parcela,nosso_numero,seu_numero,linha_digitavel,valor,valor_liquidado,vencimento,data_emissao,data_liquidacao,erro,txid,qrcode_pix,ajuste_pedido_tipo_285,ajuste_pedido_motivo_285,pagamento_apos_ajuste_285,vencimento_solicitacao_id,vencimento_solicitado,condicoes_sicredi_292,condicoes_pendente_292,sicoob_pendente_316,sicoob_recebimento_359,sicredi_liquidacao_api,situacao:retorno->situacao,situacaoBoleto:retorno->situacaoBoleto,cancelamento_sicredi_pendente:retorno->cancelamento_sicredi_pendente,solicitacao:retorno->resposta_baixa->_solicitado_em_sistema,abatimento:retorno->abatimento,descontos:retorno->descontos,tipoDesconto:retorno->tipoDesconto,pedidos(status,representante_id,rota_id,forma_pagamento_id,data_pedido,representantes(nome),rotas(nome),formas_pagamento(nome)),alteracoes_vencimento:sicredi_boleto_alteracoes!sicredi_boleto_alteracoes_boleto_id_fkey(id,estado,vencimento_anterior,vencimento_novo,created_at,updated_at),historico_condicoes:sicredi_condicoes_historico_292!sicredi_condicoes_historico_292_boleto_id_fkey(id,tipo,estado,motivo,anterior,esperado,updated_at,created_at),operacoes_sicoob:sicoob_operacoes_316!sicoob_operacoes_316_boleto_id_fkey(id,tipo,estado,motivo,nota,anterior,esperado,created_at,updated_at)",
            )
            // Homologação não pertence à carteira real. Preserva legados sem ambiente.
            .or("ambiente.is.null,ambiente.neq.homologacao")
            .order("updated_at", { referencedTable: "historico_condicoes", ascending: false })
            .limit(30, { referencedTable: "historico_condicoes" })
            .order("created_at", { referencedTable: "operacoes_sicoob", ascending: false })
            .limit(30, { referencedTable: "operacoes_sicoob" })
            .order("vencimento", { ascending: prioridade })
            .order("id");
          if (ids) query = query.in("id", ids);
          if (centro) query = query.eq("centro_id", centro);
          // O banco também pode sinalizar atraso antes de a data local refletir a mudança.
          if (prioridade)
            query = query
              .in("status", ["registrado", "vencido"])
              .is("data_liquidacao", null)
              .or(
                "status.eq.vencido,vencimento.lt." +
                  hoje +
                  ",retorno->>situacao.ilike.*vencid*,retorno->>situacaoBoleto.ilike.*vencid*",
              );
          else if (status === "em_aberto")
            query = query.in("status", ["registrado", "vencido"]).is("data_liquidacao", null);
          else if (status === "cancelados") query = query.in("status", ["baixado", "cancelado"]);
          else if (status) query = query.eq("status", status);
          return query.range(inicio, fim).abortSignal(signal);
        },
        80,
        Number.MAX_SAFE_INTEGER,
        20,
      );
      return rows.map(montarBoletoLista);
    },
  });
}
