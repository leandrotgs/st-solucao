export const ROTAS_PADRAO = { // Rotas padrão SP -> MT
  DIRETO_SINOP: { // Carga fechada
    tipoRota: "DIRETO_SINOP", // Identificador
    label: "Direto — Sinop", // Rótulo
    cidadesDestino: ["Sinop"] // Praças atendidas
  }, // Fim DIRETO_SINOP
  PRACAS_SUL_CENTRO: { // Praças 1
    tipoRota: "PRACAS", // Identificador
    label: "Praças: Rondonópolis / Cuiabá / Nova Mutum", // Rótulo
    cidadesDestino: ["Rondonópolis", "Cuiabá", "Nova Mutum"] // Praças atendidas
  }, // Fim PRACAS_SUL_CENTRO
  PRACAS_NORTE: { // Praças 2
    tipoRota: "PRACAS", // Identificador
    label: "Praças: Lucas do Rio Verde / Sorriso / Sinop", // Rótulo
    cidadesDestino: ["Lucas do Rio Verde", "Sorriso", "Sinop"] // Praças atendidas
  } // Fim PRACAS_NORTE
}; // Fim ROTAS_PADRAO

export function ordenarFilaOficial(viagens) { // Ordena fila pelo servidor
  return [...viagens].sort((a, b) => { // Clona e ordena
    const tA = a.chegadaPatioSP?.toMillis?.() ?? Number.MAX_SAFE_INTEGER; // Timestamp A
    const tB = b.chegadaPatioSP?.toMillis?.() ?? Number.MAX_SAFE_INTEGER; // Timestamp B
    return tA - tB; // Menor horário vem primeiro
  }); // Fim sort
} // Fim ordenarFilaOficial

export function sugerirRotaPorPosicao(indiceNaFila) { // Sugere rota pela fila
  if (indiceNaFila === 0) return ROTAS_PADRAO.DIRETO_SINOP; // 1º da fila
  if (indiceNaFila % 2 === 1) return ROTAS_PADRAO.PRACAS_SUL_CENTRO; // Alternância 1
  return ROTAS_PADRAO.PRACAS_NORTE; // Alternância 2
} // Fim sugerirRotaPorPosicao
