/** Representante sem admin mantém a própria carteira; administração prioriza o cliente. */
export function representantePadraoDocumento(
  roles: readonly string[],
  representanteCliente: unknown,
  representanteLogin: string,
): string {
  if (roles.includes("representante") && !roles.includes("admin")) return representanteLogin;
  return String(representanteCliente || representanteLogin || "");
}
