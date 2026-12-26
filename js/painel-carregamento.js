import { db } from "./firebase-config.js";
import {
  collection, query, where, onSnapshot, doc, updateDoc, serverTimestamp, Timestamp
} from "https://www.gstatic.com/firebasejs/10.12.0/firebase-firestore.js";
import { ROTAS_PADRAO, ordenarFilaOficial, sugerirRotaPorPosicao } from "./regras-fila.js";
import { exigirPerfil, configurarBotaoSair } from "./sessao.js";

const tbodyFila = document.getElementById("tabela-fila-patio");
const tbodyTransito = document.getElementById("tabela-em-transito");
const tbodyExecucao = document.getElementById("tabela-em-execucao");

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

function badgeTerceiro(viagem) {
  if (viagem.tipoCarga !== "terceiro") return "";
  return ` <span class="badge" style="background:#fef3c7;color:#92400e;">TERCEIRO</span>`;
}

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

async function finalizarCarga(viagemId) {
  await updateDoc(doc(db, "viagens", viagemId), {
    status: "CARGA_FINALIZADA",
    cargaFinalizadaEm: serverTimestamp(),
    atualizadoEm: serverTimestamp()
  });
}

async function salvarEtaParada(viagemId, cidade, dataHoraLocal, entregueAtual = false) {
  if (!cidade || !dataHoraLocal) return;
  const etaTimestamp = Timestamp.fromDate(new Date(dataHoraLocal));

  await updateDoc(doc(db, "viagens", viagemId), {
    [`previsoesParadas.${cidade}.eta`]: etaTimestamp,
    [`previsoesParadas.${cidade}.entregue`]: entregueAtual,
    atualizadoEm: serverTimestamp()
  });
}

function renderizarFilaPatio(viagens) {
  if (viagens.length === 0) {
    tbodyFila.innerHTML = `<tr><td colspan="5" class="vazio">Nenhum caminhão aguardando no pátio.</td></tr>`;
    return;
  }

  tbodyFila.innerHTML = "";
  viagens.forEach((v, idx) => {
    const sugerida = sugerirRotaPorPosicao(idx);
    const tr = document.createElement("tr");
    tr.innerHTML = `
      <td><strong>${idx + 1}º</strong></td>
      <td>${v.placa || "Sem placa"} — ${v.motoristaNome || "Motorista"}${badgeTerceiro(v)}</td>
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
      <td><button type="button" data-acao="carregar" data-id="${v.id}">Iniciar carregamento</button></td>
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

    tr.querySelector("button").addEventListener("click", () => {
      const rotaEscolhida = selectRota.value;
      const textoOutraBase = inputOutraBase.value;
      iniciarCarregamento(v.id, rotaEscolhida, textoOutraBase);
    });

    tbodyFila.appendChild(tr);
  });
}

function renderizarEmTransito(viagens) {
  if (viagens.length === 0) {
    tbodyTransito.innerHTML = `<tr><td colspan="5" class="vazio">Nenhum registro em trânsito no momento.</td></tr>`;
    return;
  }

  tbodyTransito.innerHTML = viagens.map((v) => {
    const produto = v.produto ? `${v.produto} • ` : "";
    const destino = v.destinoDescargaSP || v.terminalDescarga || "—";
    const previsaoTexto = v.previsaoLivreSP
      ? `<strong style="color:#0f4c81; white-space:nowrap;">${formatarDataHora(v.previsaoLivreSP)}</strong>`
      : `<span style="color:#6b7280; font-size:0.85em;">Não informada</span>`;

    return `
      <tr>
        <td>${v.placa || "Sem placa"} — ${v.motoristaNome || "Motorista"}${badgeTerceiro(v)}</td>
        <td><span class="badge">${labelStatus(v.status)}</span></td>
        <td>${previsaoTexto}</td>
        <td>${produto}${destino}</td>
        <td>${v.observacao || "—"}</td>
      </tr>
    `;
  }).join("");
}

function renderizarEmExecucao(viagens) {
  if (viagens.length === 0) {
    tbodyExecucao.innerHTML = `<tr><td colspan="5" class="vazio">Nenhuma carga em andamento.</td></tr>`;
    return;
  }

  tbodyExecucao.innerHTML = "";
  viagens.forEach((v) => {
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
      <td>${v.placa || "Sem placa"} — ${v.motoristaNome || "Motorista"}${badgeTerceiro(v)}</td>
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
        ${podeFinalizar ? `
          <div style="margin-top: 6px;">
            <button type="button" class="btn-finalizar" data-acao="finalizar" data-id="${v.id}">Finalizar carga</button>
          </div>
        ` : ""}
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

    tbodyExecucao.appendChild(tr);
  });
}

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

    const noPatio = ordenarFilaOficial(todas.filter((v) => v.status === "NO_PATIO_ST"));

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

    const emExecucao = todas.filter((v) => [
      "CARREGANDO",
      "CARGA_FINALIZADA",
      "EM_VIAGEM_MT"
    ].includes(v.status));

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
