import { db } from "./firebase-config.js";
import {
  collection,
  query,
  where,
  onSnapshot,
  doc,
  updateDoc,
  serverTimestamp,
  Timestamp,
  deleteField
} from "https://www.gstatic.com/firebasejs/10.12.0/firebase-firestore.js";
import { ROTAS_PADRAO, ordenarFilaOficial, sugerirRotaPorPosicao } from "./regras-fila.js";
import { exigirPerfil, configurarBotaoSair } from "./sessao.js";

// Referências dos corpos das 3 tabelas
const tbodyFila = document.getElementById("tabela-fila-patio");
const tbodyTransito = document.getElementById("tabela-em-transito");
const tbodyExecucao = document.getElementById("tabela-em-execucao");

// Formata Timestamp do Firestore ou string de data para dd/mm, hh:mm
function formatarDataHora(valor, textoVazio = "—") {
  if (!valor) return textoVazio;
  if (valor?.toDate) {
    return valor.toDate().toLocaleString("pt-BR", {
      day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit"
    });
  }
  const data = new Date(valor);
  if (Number.isNaN(data.getTime())) return String(valor);
  return data.toLocaleString("pt-BR", {
    day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit"
  });
}

// Traduz códigos de status para texto legível
function labelStatus(status) {
  const mapa = {
    EM_VIAGEM_SP: "Em viagem (MT → SP)",
    DESCARREGANDO_SP: "Descarregando em SP",
    VAZIO_INDO_ST: "Vazio — indo para a ST",
    NO_PATIO_ST: "No pátio da ST",
    CARREGANDO: "Carregando",
    CARGA_FINALIZADA: "Carga finalizada",
    EM_VIAGEM_MT: "Em viagem (SP → MT)",
    "Carga de terceiro — previsão informada": "Terceiro — previsão informada"
  };
  return mapa[status] || status || "—";
}

// Selo visual para identificar cargas de terceiro
function badgeTerceiro(viagem) {
  if (viagem.tipoCarga !== "terceiro") return "";
  return ` <span class="badge" style="background:#fef3c7;color:#92400e;">TERCEIRO</span>`;
}

// Retira a viagem da fila/painel sem apagar o histórico no Firestore
async function cancelarOuLimparViagem(viagemId, descricao, motivoPadrao) {
  const ok = confirm(
    `Remover "${descricao}" do painel?\n\nO registro ficará salvo como CANCELADO no histórico e liberará o motorista.`
  );
  if (!ok) return;

  await updateDoc(doc(db, "viagens", viagemId), {
    status: "CANCELADA",
    motivoCancelamento: motivoPadrao,
    chegadaPatioSP: deleteField(),
    canceladoEm: serverTimestamp(),
    atualizadoEm: serverTimestamp()
  });
}

// Atribui rota e inicia o carregamento no pátio
async function iniciarCarregamento(viagemId, chaveRota, outraBaseTexto = "") {
  let tipoRota = "";
  let cidadesDestino = [];

  if (chaveRota === "OUTRA_BASE") {
    const cidades = String(outraBaseTexto || "")
      .split(",")
      .map((c) => c.trim())
      .filter(Boolean);

    if (cidades.length === 0) {
      alert("Digite o nome da base de destino antes de iniciar o carregamento.");
      return;
    }

    tipoRota = "OUTRAS_BASES";
    cidadesDestino = cidades;
  } else {
    const rota = ROTAS_PADRAO[chaveRota];
    if (!rota) return;
    tipoRota = rota.tipoRota;
    cidadesDestino = rota.cidadesDestino;
  }

  await updateDoc(doc(db, "viagens", viagemId), {
    tipoRota,
    cidadesDestino,
    status: "CARREGANDO",
    rotaAtribuidaEm: serverTimestamp(),
    atualizadoEm: serverTimestamp()
  });
}

// Marca o carregamento como finalizado
async function finalizarCarga(viagemId) {
  await updateDoc(doc(db, "viagens", viagemId), {
    status: "CARGA_FINALIZADA",
    cargaFinalizadaEm: serverTimestamp(),
    atualizadoEm: serverTimestamp()
  });
}

// Salva previsão de chegada (ETA) para uma base específica
async function salvarEtaParada(viagemId, cidade, dataHoraLocal, entregueAtual = false) {
  if (!cidade || !dataHoraLocal) return;
  const etaTimestamp = Timestamp.fromDate(new Date(dataHoraLocal));

  await updateDoc(doc(db, "viagens", viagemId), {
    [`previsoesParadas.${cidade}.eta`]: etaTimestamp,
    [`previsoesParadas.${cidade}.entregue`]: entregueAtual,
    atualizadoEm: serverTimestamp()
  });
}

// Remove duplicatas visuais na Seção 3 (mantém a mais recente por motorista/placa/status)
function deduplicarExecucao(lista) {
  const mapa = new Map();
  lista.forEach((v) => {
    const chave = `${v.motoristaUid || v.motoristaNome || ""}|${String(v.placa || "").toUpperCase()}|${v.status || ""}`;
    const atualMs = v.atualizadoEm?.toMillis?.() ?? v.cargaFinalizadaEm?.toMillis?.() ?? 0;
    const anterior = mapa.get(chave);
    if (!anterior || atualMs >= anterior.ms) {
      mapa.set(chave, { viagem: v, ms: atualMs });
    }
  });
  return Array.from(mapa.values()).map((item) => item.viagem);
}

// Renderiza Seção 1: Fila Oficial do Pátio
function renderizarFilaPatio(viagens) {
  if (viagens.length === 0) {
    tbodyFila.innerHTML = `<tr><td colspan="5" class="vazio">Nenhum caminhão aguardando no pátio.</td></tr>`;
    return;
  }

  tbodyFila.innerHTML = "";
  viagens.forEach((v, idx) => {
    const sugerida = sugerirRotaPorPosicao(idx);
    const desc = `${v.placa || "Sem placa"} — ${v.motoristaNome || "Motorista"}`;
    const tr = document.createElement("tr");

    tr.innerHTML = `
      <td><strong>${idx + 1}º</strong></td>
      <td>${desc}${badgeTerceiro(v)}</td>
      <td>${formatarDataHora(v.chegadaPatioSP)}</td>
      <td>
        <select id="rota-${v.id}">
          <option value="DIRETO_SINOP" ${sugerida.label === ROTAS_PADRAO.DIRETO_SINOP.label ? "selected" : ""}>Direto — Sinop</option>
          <option value="PRACAS_SUL_CENTRO" ${sugerida.label === ROTAS_PADRAO.PRACAS_SUL_CENTRO.label ? "selected" : ""}>Rondonópolis / Cuiabá / Nova Mutum</option>
          <option value="PRACAS_NORTE" ${sugerida.label === ROTAS_PADRAO.PRACAS_NORTE.label ? "selected" : ""}>Lucas do Rio Verde / Sorriso / Sinop</option>
          <option value="OUTRA_BASE">Outra base (digitar cidade)</option>
        </select>
        <input
          type="text"
          id="outra-base-${v.id}"
          placeholder="Ex: Alta Floresta, Sorriso"
          style="display:none; margin-top:6px; width:100%;"
        />
      </td>
      <td>
        <div style="display:flex; flex-direction:column; gap:6px;">
          <button type="button" data-acao="carregar" data-id="${v.id}">Iniciar carregamento</button>
          <button
            type="button"
            data-acao="cancelar"
            data-id="${v.id}"
            style="background:#fee2e2; color:#991b1b; border:1px solid #fecaca;"
          >
            Limpar / Desistir
          </button>
        </div>
      </td>
    `;

    const selectRota = tr.querySelector(`#rota-${v.id}`);
    const inputOutraBase = tr.querySelector(`#outra-base-${v.id}`);

    selectRota.addEventListener("change", () => {
      if (selectRota.value === "OUTRA_BASE") {
        inputOutraBase.style.display = "block";
        inputOutraBase.focus();
      } else {
        inputOutraBase.style.display = "none";
        inputOutraBase.value = "";
      }
    });

    tr.querySelector('[data-acao="carregar"]').addEventListener("click", () => {
      iniciarCarregamento(v.id, selectRota.value, inputOutraBase.value);
    });

    tr.querySelector('[data-acao="cancelar"]').addEventListener("click", () => {
      cancelarOuLimparViagem(v.id, desc, "Desistiu de carregar no pátio");
    });

    tbodyFila.appendChild(tr);
  });
}

// Renderiza Seção 2: Em Trânsito / Descarga / Cargas de Terceiro
function renderizarEmTransito(viagens) {
  if (viagens.length === 0) {
    tbodyTransito.innerHTML = `<tr><td colspan="6" class="vazio">Nenhum registro em trânsito no momento.</td></tr>`;
    return;
  }

  tbodyTransito.innerHTML = "";
  viagens.forEach((v) => {
    const desc = `${v.placa || "Sem placa"} — ${v.motoristaNome || "Motorista"}`;
    const produto = v.produto ? `${v.produto} • ` : "";
    const destino = v.destinoDescargaSP || v.terminalDescarga || "—";
    const previsaoTexto = v.previsaoLivreSP
      ? `<strong style="color:#0f4c81; white-space:nowrap;">${formatarDataHora(v.previsaoLivreSP)}</strong>`
      : `<span style="color:#6b7280; font-size:0.85em;">Não informada</span>`;

    const tr = document.createElement("tr");
    tr.innerHTML = `
      <td>${desc}${badgeTerceiro(v)}</td>
      <td><span class="badge">${labelStatus(v.status)}</span></td>
      <td>${previsaoTexto}</td>
      <td>${produto}${destino}</td>
      <td>${v.observacao || "—"}</td>
      <td>
        <button
          type="button"
          data-acao="cancelar-transito"
          data-id="${v.id}"
          style="background:#fee2e2; color:#991b1b; border:1px solid #fecaca; font-size:0.85em; padding:6px 10px;"
        >
          Limpar
        </button>
      </td>
    `;

    tr.querySelector('[data-acao="cancelar-transito"]').addEventListener("click", () => {
      const motivo = v.tipoCarga === "terceiro"
        ? "Carga de terceiro lançada por engano ou cancelada"
        : "Viagem removida/cancelada no painel";
      cancelarOuLimparViagem(v.id, desc, motivo);
    });

    tbodyTransito.appendChild(tr);
  });
}

// Renderiza Seção 3: Em Carregamento / Retorno para o MT
function renderizarEmExecucao(viagens) {
  if (viagens.length === 0) {
    tbodyExecucao.innerHTML = `<tr><td colspan="5" class="vazio">Nenhuma carga em andamento.</td></tr>`;
    return;
  }

  tbodyExecucao.innerHTML = "";
  viagens.forEach((v) => {
    const desc = `${v.placa || "Sem placa"} — ${v.motoristaNome || "Motorista"}`;
    const destinosArray = Array.isArray(v.cidadesDestino) ? v.cidadesDestino : [];
    const destinos = destinosArray.join(" / ") || (v.terminalDescarga || "—");
    const podeFinalizar = v.status === "CARREGANDO";

    const resumoEtas = destinosArray.map((cidade) => {
      const info = v.previsoesParadas?.[cidade];
      return `${cidade}: ${formatarDataHora(info?.eta)}${info?.entregue ? " (entregue)" : ""}`;
    }).join(" • ");

    const opcoesCidade = destinosArray.map((cidade) => `<option value="${cidade}">${cidade}</option>`).join("");

    const tr = document.createElement("tr");
    tr.innerHTML = `
      <td>${desc}${badgeTerceiro(v)}</td>
      <td>${destinos}</td>
      <td><span class="badge">${labelStatus(v.status)}</span></td>
      <td>${formatarDataHora(v.cargaFinalizadaEm)}</td>
      <td>
        ${destinosArray.length > 0 ? `
          <div class="eta-box">
            <select id="eta-cidade-${v.id}">${opcoesCidade}</select>
            <input type="datetime-local" id="eta-data-${v.id}" />
            <button type="button" class="btn-eta" data-acao="eta" data-id="${v.id}">Salvar ETA</button>
          </div>
          <div class="eta-resumo">${resumoEtas}</div>
        ` : ""}
        <div style="margin-top: 6px; display:flex; flex-direction:column; gap:6px;">
          ${podeFinalizar ? `
            <button type="button" class="btn-finalizar" data-acao="finalizar" data-id="${v.id}">Finalizar carga</button>
          ` : ""}
          <button
            type="button"
            data-acao="cancelar-execucao"
            data-id="${v.id}"
            style="background:#fee2e2; color:#991b1b; border:1px solid #fecaca; font-size:0.85em; padding:6px 10px;"
          >
            🗑️ Excluir / Limpar
          </button>
        </div>
      </td>
    `;

    const btnEta = tr.querySelector('button[data-acao="eta"]');
    if (btnEta) {
      btnEta.addEventListener("click", () => {
        const cidadeEscolhida = document.getElementById(`eta-cidade-${v.id}`).value;
        const dataEscolhida = document.getElementById(`eta-data-${v.id}`).value;
        const entregueAtual = Boolean(v.previsoesParadas?.[cidadeEscolhida]?.entregue);
        salvarEtaParada(v.id, cidadeEscolhida, dataEscolhida, entregueAtual);
      });
    }

    const btnFinalizar = tr.querySelector('button[data-acao="finalizar"]');
    if (btnFinalizar) {
      btnFinalizar.addEventListener("click", () => finalizarCarga(v.id));
    }

    const btnCancelar = tr.querySelector('button[data-acao="cancelar-execucao"]');
    if (btnCancelar) {
      btnCancelar.addEventListener("click", () => {
        cancelarOuLimparViagem(v.id, desc, "Registro de retorno removido/duplicado no painel");
      });
    }

    tbodyExecucao.appendChild(tr);
  });
}

// Escuta em tempo real apenas viagens ativas (exclui CONCLUIDA e CANCELADA)
function iniciarEscutaPainel() {
  const q = query(
    collection(db, "viagens"),
    where("status", "in", [
      "EM_VIAGEM_SP",
      "DESCARREGANDO_SP",
      "VAZIO_INDO_ST",
      "NO_PATIO_ST",
      "CARREGANDO",
      "CARGA_FINALIZADA",
      "EM_VIAGEM_MT",
      "Carga de terceiro — previsão informada"
    ])
  );

  onSnapshot(q, (snapshot) => {
    const todas = snapshot.docs.map((d) => ({ id: d.id, ...d.data() }));

    // Fila do pátio ordenada por chegada
    const noPatio = ordenarFilaOficial(todas.filter((v) => v.status === "NO_PATIO_ST"));

    // Em trânsito / descarga / terceiro ordenado pela previsão mais próxima
    const emTransito = todas
      .filter((v) => [
        "EM_VIAGEM_SP",
        "DESCARREGANDO_SP",
        "VAZIO_INDO_ST",
        "Carga de terceiro — previsão informada"
      ].includes(v.status))
      .sort((a, b) => {
        const tA = a.previsaoLivreSP?.toMillis?.() ?? (a.previsaoLivreSP ? new Date(a.previsaoLivreSP).getTime() : Number.MAX_SAFE_INTEGER);
        const tB = b.previsaoLivreSP?.toMillis?.() ?? (b.previsaoLivreSP ? new Date(b.previsaoLivreSP).getTime() : Number.MAX_SAFE_INTEGER);
        return tA - tB;
      });

    // Em carregamento / retorno para o MT (deduplicado visualmente)
    const emExecucaoBruto = todas.filter((v) => [
      "CARREGANDO",
      "CARGA_FINALIZADA",
      "EM_VIAGEM_MT"
    ].includes(v.status));
    const emExecucao = deduplicarExecucao(emExecucaoBruto);

    renderizarFilaPatio(noPatio);
    renderizarEmTransito(emTransito);
    renderizarEmExecucao(emExecucao);
  }, (erro) => {
    console.error("Erro no Painel de Carregamento:", erro);
    const aviso = erro.code === "permission-denied"
      ? "Sem permissão para ler viagens. Verifique o perfil no Firestore."
      : "Erro ao carregar viagens em tempo real. Veja o console (pode faltar índice).";
    tbodyFila.innerHTML = `<tr><td colspan="5" class="vazio" style="color: #b91c1c;">${aviso}</td></tr>`;
  });
}

configurarBotaoSair("btn-sair");
exigirPerfil(["carregamento"], () => iniciarEscutaPainel());
