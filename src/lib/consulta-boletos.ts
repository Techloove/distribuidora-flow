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
}: Row) {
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
  prioridade: boolean,
) {
  return queryOptions({
    queryKey: [
      ...["boletos", "lista-operacional", usuario, centro, prioridade ? hoje : "completa"],
      modalidade,
    ],
    enabled: !!client && !!usuario,
    queryFn: async ({ signal }) => {
      const rows: Row[] = [];
      for (let offset = 0; ; offset += 500) {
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
        const { data, error } = await query.range(offset, offset + 499).abortSignal(signal);
        if (error) throw new Error(error.message);
        for (const item of data ?? []) rows.push(montarBoletoLista(item));
        if (!data || data.length < 500) break;
      }
      return rows;
    },
  });
}
