import { db } from "./firebase-config.js"; // Firestore
import { collection, query, where, onSnapshot } from "https://www.gstatic.com/firebasejs/10.12.0/firebase-firestore.js"; // SDK Firestore
import { exigirPerfil, configurarBotaoSair } from "./sessao.js"; // Sessão

const selectBase = document.getElementById("select-base"); // Seletor cidade
const tituloBase = document.getElementById("titulo-base"); // Título
const listaViagens = document.getElementById("lista-viagens"); // Grade cartões

let cancelarEscuta = null; // Unsubscribe

function formatarDataHora(timestamp) { // Formata Timestamp
  if (!timestamp?.toDate) return "Aguardando"; // Padrão
  return timestamp.toDate().toLocaleString("pt-BR", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" }); // Formata
} // Fim formatarDataHora

function labelStatus(status) { // Traduz status
  const mapa = {
    CARREGANDO: "Carregando em SP",
    CARGA_FINALIZADA: "Carga finalizada",
    EM_VIAGEM_MT: "Em viagem (SP → MT)"
  }; // Fim mapa
  return mapa[status] || status; // Fallback
} // Fim labelStatus

function renderizarCartoes(viagens, cidadeBase) { // Renderiza cartões
  if (viagens.length === 0) {
    listaViagens.innerHTML = `<div class="vazio">Nenhuma carreta em carregamento ou viagem para ${cidadeBase}.</div>`; // Vazio
    return; // Sai
  } // Fim if

  listaViagens.innerHTML = viagens.map((v) => { // Monta HTML
    const parada = v.previsoesParadas?.[cidadeBase] || null; // Info cidade
    const etaTexto = formatarDataHora(parada?.eta); // ETA
    const statusEntrega = parada?.entregue ? "Entregue na base" : "Pendente"; // Baixa
    const rotaCompleta = (v.cidadesDestino || []).join(" → ") || "—"; // Rota

    return `
      <article class="card">
        <div class="card-topo">
          <strong>${v.placa} — ${v.motoristaNome}</strong>
          <span class="badge">${labelStatus(v.status)}</span>
        </div>
        <div class="linha"><strong>Rota:</strong> ${rotaCompleta}</div>
        <div class="linha"><strong>Carga finalizada em SP:</strong> ${formatarDataHora(v.cargaFinalizadaEm)}</div>
        <div class="linha"><strong>Saída de SP:</strong> ${formatarDataHora(v.saidaSP)}</div>
        <div class="linha"><strong>Previsão em ${cidadeBase}:</strong> ${etaTexto} (${statusEntrega})</div>
        ${v.observacao ? `<div class="obs"><strong>Obs.:</strong> ${v.observacao}</div>` : ""}
      </article>
    `; // Fim card
  }).join(""); // Junta
} // Fim renderizarCartoes

function assinarBase(cidadeBase) { // Escuta cidade
  if (typeof cancelarEscuta === "function") cancelarEscuta(); // Limpa anterior
  tituloBase.textContent = `Base — ${cidadeBase}`; // Título

  const q = query(
    collection(db, "viagens"),
    where("cidadesDestino", "array-contains", cidadeBase),
    where("status", "in", ["CARREGANDO", "CARGA_FINALIZADA", "EM_VIAGEM_MT"])
  ); // Fim query

  cancelarEscuta = onSnapshot(q, (snapshot) => { // Sucesso
    const viagens = snapshot.docs.map((d) => ({ id: d.id, ...d.data() })); // Mapeia
    renderizarCartoes(viagens, cidadeBase); // Atualiza
  }, (erro) => { // Erro
    console.error("Erro no painel da Base:", erro); // Log
    const aviso = erro.code === "permission-denied"
      ? `Sem permissão para visualizar a base ${cidadeBase}.`
      : "Erro ao carregar viagens da base. Verifique conexão ou índice no Firestore."; // Mensagem
    listaViagens.innerHTML = `<div class="vazio" style="color: #b91c1c;">${aviso}</div>`; // Exibe
  }); // Fim onSnapshot
} // Fim assinarBase

configurarBotaoSair("btn-sair"); // Logout
exigirPerfil(["base"], ({ perfilDoc }) => { // Protege tela
  const params = new URLSearchParams(window.location.search); // URL
  const baseInicial = params.get("cidade") || perfilDoc.baseCidade || "Sinop"; // Base inicial

  if (selectBase) {
    selectBase.value = baseInicial; // Sincroniza
    selectBase.addEventListener("change", (evento) => assinarBase(evento.target.value)); // Troca
  } // Fim if

  assinarBase(baseInicial); // Inicia escuta
}); // Fim exigirPerfil
