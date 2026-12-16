import { motivoRecusaSicoob } from "./sicoob-erros";
// Exclusivo do servidor: mTLS com certificado A1. Nunca aceita endereço fornecido pelo cliente.
import { request } from "node:https";
import { createSecureContext } from "node:tls";
import { SICOOB_AUTH, SICOOB_BASE, SICOOB_SANDBOX, SICOOB_SCOPES } from "./sicoob-api";
export type CertificadoSicoob = { pfx?: string; senha?: string; sandbox_token?: string };
export function validarCertificadoSicoob(c: CertificadoSicoob) {
  if (
    !c.pfx ||
    c.pfx.length > 400000 ||
    !/^[A-Za-z0-9+/]+={0,2}$/.test(c.pfx) ||
    (c.senha?.length ?? 0) > 512
  )
    throw Error("Informe um certificado A1 .pfx válido, com até 280 KB.");
  try {
    createSecureContext({ pfx: Buffer.from(c.pfx, "base64"), passphrase: c.senha });
  } catch {
    throw Error("Não foi possível abrir o certificado A1. Confira o arquivo e a senha.");
  }
}
export type RespostaSicoob = {
  status: number;
  json: Record<string, unknown>;
  motivo?: string | null;
  rastreio?: Record<string, string>;
};
/** Somente IDs públicos de atendimento e data da resposta, nunca cookies ou cabeçalhos de autenticação. */
export function rastreioRespostaSicoob(
  headers: Record<string, string | string[] | undefined>,
  segredos: readonly string[] = [],
): Record<string, string> {
  const out: Record<string, string> = {};
  for (const nome of [
    "x-request-id",
    "x-correlation-id",
    "x-amzn-requestid",
    "x-amz-apigw-id",
    "x-sicoob-request-id",
    "x-b3-traceid",
    "trace-id",
    "date",
  ]) {
    const valor = headers[nome];
    if (typeof valor !== "string" || valor.length > 160 || !/^[A-Za-z0-9._:/+,= -]+$/.test(valor))
      continue;
    if (segredos.some((s) => !!s && (valor === s || (s.length >= 6 && valor.includes(s)))))
      continue;
    out[nome] = valor;
  }
  return out;
}
export type TransporteSicoob = (
  url: string,
  method: string,
  headers: Record<string, string>,
  body: string | undefined,
  cert: CertificadoSicoob,
) => Promise<RespostaSicoob>;
export const transporteSicoob: TransporteSicoob = (endereco, method, headers, body, cert) =>
  new Promise((resolve, reject) => {
    const u = new URL(endereco);
    if (
      ![
        new URL(SICOOB_BASE).hostname,
        new URL(SICOOB_AUTH).hostname,
        new URL(SICOOB_SANDBOX).hostname,
      ].includes(u.hostname) ||
      u.protocol !== "https:" ||
      (u.port && u.port !== "443")
    )
      return reject(Error("Endereço Sicoob inválido."));
    const req = request(
      u,
      {
        method,
        headers:
          method === "DELETE" && body
            ? { ...headers, "Content-Length": String(Buffer.byteLength(body)) }
            : headers,
        pfx: cert.pfx ? Buffer.from(cert.pfx, "base64") : undefined,
        passphrase: cert.senha,
        rejectUnauthorized: true,
        timeout: 15000,
      },
      (res) => {
        if ((res.statusCode ?? 0) >= 300 && (res.statusCode ?? 0) < 400) {
          res.resume();
          reject(Error("Redirecionamento bancário não permitido."));
          return;
        }
        const chunks: Buffer[] = [];
        let bytes = 0;
        res.on("data", (x: Buffer) => {
          bytes += x.length;
          if (bytes > 8 * 1024 * 1024) {
            req.destroy();
            reject(Error("Resposta Sicoob excedeu o limite."));
          } else chunks.push(x);
        });
        res.on("error", () =>
          reject(Error("Resposta bancária interrompida. Consulte a situação antes de repetir.")),
        );
        res.on("end", () => {
          const texto = Buffer.concat(chunks).toString("utf8");
          try {
            resolve({
              status: res.statusCode ?? 0,
              rastreio: rastreioRespostaSicoob(res.headers, [
                headers["Authorization"]?.replace(/^Bearer /, "") ?? "",
                headers["client_id"] ?? "",
                cert.senha ?? "",
                cert.pfx ?? "",
              ]),
              json: texto ? (JSON.parse(texto) as Record<string, unknown>) : {},
            });
          } catch {
            reject(Error("Resposta Sicoob inválida. Consulte a situação antes de repetir."));
          }
        });
      },
    );
    req.on("timeout", () => {
      req.destroy();
      reject(Error("Tempo de resposta Sicoob esgotado. Consulte antes de repetir."));
    });
    req.on("error", () =>
      reject(
        Error(
          "Falha de conexão segura entre o sistema e o Sicoob. Esse retorno não confirma certificado inválido. Consulte a tentativa antes de emitir novamente.",
        ),
      ),
    );
    if (body) req.write(body);
    req.end();
  });
export async function clienteSicoob(
  clientId: string,
  cert: CertificadoSicoob,
  io: TransporteSicoob = transporteSicoob,
  ambiente: "producao" | "homologacao" = "producao",
) {
  if (ambiente === "homologacao") {
    if (!cert.sandbox_token || !/^[A-Za-z0-9._~+/=:-]{8,16000}$/.test(cert.sandbox_token))
      throw Error("Informe o token fornecido pelo sandbox Sicoob.");
    return async (path: string, method = "GET", body?: Record<string, unknown>) => {
      if (
        !path.startsWith("/") ||
        path.includes("..") ||
        path.includes("\\") ||
        path.startsWith("//")
      )
        throw Error("Operação bancária inválida.");
      return io(
        SICOOB_SANDBOX + path,
        method,
        {
          "Content-Type": "application/json",
          Accept: "application/json",
          Authorization: "Bearer " + cert.sandbox_token,
          client_id: clientId,
        },
        body ? JSON.stringify(body) : undefined,
        {},
      );
    };
  }
  validarCertificadoSicoob(cert);
  const token = await io(
    SICOOB_AUTH,
    "POST",
    { "Content-Type": "application/x-www-form-urlencoded" },
    new URLSearchParams({
      grant_type: "client_credentials",
      client_id: clientId,
      scope: SICOOB_SCOPES,
    }).toString(),
    cert,
  );
  if (
    token.status !== 200 ||
    typeof token.json["access_token"] !== "string" ||
    !token.json["access_token"]
  )
    throw Error(
      "Sicoob não autorizou a autenticação. Confira aplicativo, certificado e permissões de Cobrança Bancária v3.",
    );
  const bearer = token.json["access_token"];
  return async (path: string, method = "GET", body?: Record<string, unknown>) => {
    if (
      !path.startsWith("/") ||
      path.includes("..") ||
      path.includes("\\") ||
      path.startsWith("//")
    )
      throw Error("Operação bancária inválida.");
    const resposta = await io(
      SICOOB_BASE + path,
      method,
      {
        "Content-Type": "application/json",
        Accept: "application/json",
        Authorization: "Bearer " + bearer,
        client_id: clientId,
      },
      body ? JSON.stringify(body) : undefined,
      cert,
    );
    if (resposta.status >= 400)
      return {
        ...resposta,
        motivo: motivoRecusaSicoob(resposta.json, [
          bearer,
          cert.pfx ?? "",
          cert.senha ?? "",
          clientId,
        ]),
      };
    return resposta;
  };
}

/** Consulta de leitura: sandbox publica mocks de boletos, não necessariamente /health. */
export async function testarSandboxSicoob(
  api: (path: string) => Promise<RespostaSicoob>,
  numeroCliente: number | null,
) {
  const cliente = numeroCliente ?? 25546454;
  const r = await api(`/boletos?numeroCliente=${cliente}&codigoModalidade=1&nossoNumero=1`);
  if (r.status === 401 || r.status === 403)
    throw Error(
      `Sandbox Sicoob recusou a autorização (HTTP ${r.status}). Copie novamente o Client ID e o Access token (Bearer) da mesma sessão do portal, salve e teste novamente.`,
    );
  if (r.status === 404 || r.status === 405)
    throw Error(
      `A consulta de boletos não está disponível no sandbox Sicoob (HTTP ${r.status}). Confira a disponibilidade da API Cobrança Bancária v3 no portal.`,
    );
  if (r.status === 429 || r.status >= 500)
    throw Error(
      `Sandbox Sicoob temporariamente indisponível (HTTP ${r.status}). Aguarde e teste novamente.`,
    );
  if (r.status !== 200)
    throw Error(
      `Não foi possível validar a consulta no sandbox Sicoob (HTTP ${r.status}). Confira os números de exemplo do beneficiário e os dados disponíveis no portal.`,
    );
  const resultado = r.json["resultado"];
  // O sandbox oficial devolve mocks com nossoNumero=-2147483648.
  // Valida o contrato da consulta; não certifica esse número como boleto operacional.
  const b = resultado as Record<string, unknown> | null;
  if (
    !b ||
    typeof b !== "object" ||
    Array.isArray(b) ||
    typeof b["nossoNumero"] !== "number" ||
    !Number.isSafeInteger(b["nossoNumero"]) ||
    typeof b["numeroCliente"] !== "number" ||
    !Number.isSafeInteger(b["numeroCliente"]) ||
    b["numeroCliente"] <= 0 ||
    b["codigoModalidade"] !== 1 ||
    typeof b["valor"] !== "number" ||
    !Number.isFinite(b["valor"]) ||
    b["valor"] < 0
  )
    throw Error(
      "O sandbox Sicoob retornou uma resposta sem os dados esperados de boleto. A conexão não foi habilitada.",
    );
}

/** Cliente exclusivo para leitura do extrato; não oferece rota de transferência. */
export async function consultarExtratoContaSicoob(
  clientId: string,
  cert: CertificadoSicoob,
  path: string,
  io: TransporteSicoob = transporteSicoob,
) {
  const { SICOOB_CONTA_BASE, SICOOB_CONTA_SCOPES } = await import("./sicoob-extrato");
  if (
    !/^\/extrato\/\d{1,2}\/\d{4}\?/.test(path) ||
    path.includes("..") ||
    path.includes("#") ||
    path.includes("\\")
  )
    throw Error("Consulta de extrato inválida.");
  validarCertificadoSicoob(cert);
  const token = await io(
    SICOOB_AUTH,
    "POST",
    { "Content-Type": "application/x-www-form-urlencoded" },
    new URLSearchParams({
      grant_type: "client_credentials",
      client_id: clientId,
      scope: SICOOB_CONTA_SCOPES,
    }).toString(),
    cert,
  );
  if (
    token.status !== 200 ||
    typeof token.json["access_token"] !== "string" ||
    !token.json["access_token"]
  )
    throw Error(
      "Sicoob não autorizou o extrato. Confira Client ID de Conta Corrente, certificado e escopos cco_consulta e openid.",
    );
  const r = await io(
    SICOOB_CONTA_BASE + path,
    "GET",
    {
      Accept: "application/json",
      Authorization: "Bearer " + token.json["access_token"],
      client_id: clientId,
    },
    undefined,
    cert,
  );
  if (r.status === 403)
    throw Error(
      "Sicoob recusou o acesso ao extrato (HTTP 403), após obter o token. Confirme com o banco a autorização do aplicativo de Conta Corrente para esta conta e o certificado vinculado. Reduzir o período não resolve essa recusa.",
    );
  if (r.status !== 200)
    throw Error(
      `Consulta do extrato recusada pelo Sicoob (HTTP ${r.status}). Confira a conta e a liberação do aplicativo.`,
    );
  return r.json;
}
