import { db } from "./firebase-config.js"; // Firestore
import {
  doc, collection, query, where, limit, onSnapshot, updateDoc, serverTimestamp, Timestamp
} from "https://www.gstatic.com/firebasejs/10.12.0/firebase-firestore.js"; // SDK Firestore
import { exigirPerfil, configurarBotaoSair } from "./sessao.js"; // Sessão

const params = new URLSearchParams(window.location.search); // Query string
const viagemIdManual = params.get("viagem"); // Fallback teste

const tituloCaminhao = document.getElementById("titulo-caminhao"); // Título
const statusTexto = document.getElementById("status-texto"); // Status
const rotaTexto = document.getElementById("rota-texto"); // Rota
const inputPrevisao = document.getElementById("input-previsao"); // ETA SP
const inputObs = document.getElementById("input-obs"); // Obs
const msgFeedback = document.getElementById("msg-feedback"); // Feedback

let viagemIdAtiva = viagemIdManual || null; // ID ativo
let jaTeveChegadaPatio = false; // Protege chegada oficial
let cancelarEscutaViagem = null; // Unsubscribe

function labelStatus(status) { // Traduz status
  const mapa = {
    EM_VIAGEM_SP: "Em viagem (MT → SP)",
    DESCARREGANDO_SP: "Descarregando em SP",
    VAZIO_INDO_ST: "Vazio — indo para a ST",
    NO_PATIO_ST: "No pátio da ST (Na fila)",
    CARREGANDO: "Carregando",
    CARGA_FINALIZADA: "Carga finalizada (Pronto p/ sair)",
    EM_VIAGEM_MT: "Em viagem (SP → MT)"
  }; // Fim mapa
  return mapa[status] || status; // Fallback
} // Fim labelStatus

function mostrarAviso(texto) { // Feedback rápido
  msgFeedback.textContent = texto; // Texto
  setTimeout(() => { msgFeedback.textContent = ""; }, 3000); // Limpa
} // Fim mostrarAviso

function aplicarSnapshotViagem(snap) { // Atualiza tela
  if (!snap.exists()) { // Sem doc
    tituloCaminhao.textContent = "Viagem não encontrada"; // Título
    statusTexto.textContent = "Sem viagem ativa vinculada"; // Status
    return; // Sai
  } // Fim if

  const v = snap.data(); // Dados
  jaTeveChegadaPatio = Boolean(v.chegadaPatioSP); // Flag fila
  tituloCaminhao.textContent = `${v.placa} — ${v.motoristaNome}`; // Cabeçalho
  statusTexto.textContent = labelStatus(v.status); // Status
  rotaTexto.textContent = Array.isArray(v.cidadesDestino) && v.cidadesDestino.length > 0
    ? `Destino: ${v.cidadesDestino.join(" / ")}`
    : "Destino: aguardando definição do carregamento"; // Rota
} // Fim aplicarSnapshotViagem

function assinarViagemPorId(id) { // Escuta por ID
  if (typeof cancelarEscutaViagem === "function") cancelarEscutaViagem(); // Limpa anterior
  viagemIdAtiva = id; // Define ID
  cancelarEscutaViagem = onSnapshot(doc(db, "viagens", id), aplicarSnapshotViagem); // Escuta
} // Fim assinarViagemPorId

function assinarViagemDoMotorista(uid) { // Escuta viagem ativa do UID
  if (typeof cancelarEscutaViagem === "function") cancelarEscutaViagem(); // Limpa anterior

  const q = query(
    collection(db, "viagens"),
    where("motoristaUid", "==", uid),
    where("status", "in", [
      "EM_VIAGEM_SP", "DESCARREGANDO_SP", "VAZIO_INDO_ST",
      "NO_PATIO_ST", "CARREGANDO", "CARGA_FINALIZADA", "EM_VIAGEM_MT"
    ]),
    limit(1)
  ); // Fim query

  cancelarEscutaViagem = onSnapshot(q, (snapshot) => { // Sucesso
    if (snapshot.empty) { // Sem viagem aberta
      viagemIdAtiva = null; // Limpa
      tituloCaminhao.textContent = "Sem viagem ativa"; // Título
      statusTexto.textContent = "Aguardando despacho do carregamento"; // Status
      rotaTexto.textContent = ""; // Limpa rota
      return; // Sai
    } // Fim if

    const docAtual = snapshot.docs[0]; // Doc ativo
    viagemIdAtiva = docAtual.id; // Salva ID
    aplicarSnapshotViagem(docAtual); // Renderiza
  }, (erro) => { // Erro
    console.error("Erro no App do Motorista:", erro); // Log
    tituloCaminhao.textContent = "Erro de acesso"; // Título
    statusTexto.textContent = erro.code === "permission-denied"
      ? "Sem permissão para ler sua viagem."
      : "Não foi possível carregar sua viagem agora."; // Mensagem
  }); // Fim onSnapshot
} // Fim assinarViagemDoMotorista

async function atualizarStatus(novoStatus) { // Atualiza marco
  if (!viagemIdAtiva) {
    mostrarAviso("Nenhuma viagem ativa para atualizar."); // Aviso
    return; // Sai
  } // Fim if

  const dados = { status: novoStatus, atualizadoEm: serverTimestamp() }; // Payload
  if (novoStatus === "NO_PATIO_ST" && !jaTeveChegadaPatio) dados.chegadaPatioSP = serverTimestamp(); // Fila
  if (novoStatus === "EM_VIAGEM_MT") dados.saidaSP = serverTimestamp(); // Saída SP

  await updateDoc(doc(db, "viagens", viagemIdAtiva), dados); // Grava
  mostrarAviso("Status atualizado!"); // Feedback
} // Fim atualizarStatus

async function salvarPrevisaoEObs() { // Salva ETA SP e obs
  if (!viagemIdAtiva) return; // Sem viagem
  const dados = { observacao: inputObs.value.trim(), atualizadoEm: serverTimestamp() }; // Payload
  if (inputPrevisao.value) dados.previsaoLivreSP = Timestamp.fromDate(new Date(inputPrevisao.value)); // Data
  await updateDoc(doc(db, "viagens", viagemIdAtiva), dados); // Grava
  mostrarAviso("Previsão e observação salvas!"); // Feedback
} // Fim salvarPrevisaoEObs

document.getElementById("btn-descarregando").addEventListener("click", () => atualizarStatus("DESCARREGANDO_SP")); // Botão 1
document.getElementById("btn-vazio").addEventListener("click", () => atualizarStatus("VAZIO_INDO_ST")); // Botão 2
document.getElementById("btn-patio").addEventListener("click", () => atualizarStatus("NO_PATIO_ST")); // Botão 3
document.getElementById("btn-sair-sp").addEventListener("click", () => atualizarStatus("EM_VIAGEM_MT")); // Botão 4
document.getElementById("btn-salvar-info").addEventListener("click", salvarPrevisaoEObs); // Salvar

configurarBotaoSair("btn-sair"); // Logout
exigirPerfil(["motorista"], ({ usuario }) => { // Protege tela
  if (viagemIdManual) assinarViagemPorId(viagemIdManual); // Modo teste
  else assinarViagemDoMotorista(usuario.uid); // Produção
}); // Fim exigirPerfil
