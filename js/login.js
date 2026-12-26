import { auth, db } from "./firebase-config.js"; // Mesmo diretório /js/ (import em minúsculo)
import {
  signInWithEmailAndPassword,
  sendPasswordResetEmail,
  onAuthStateChanged
} from "https://www.gstatic.com/firebasejs/10.12.0/firebase-auth.js"; // SDK Auth
import { doc, getDoc } from "https://www.gstatic.com/firebasejs/10.12.0/firebase-firestore.js"; // SDK Firestore

const formLogin = document.getElementById("form-login"); // Formulário de login
const inputEmail = document.getElementById("input-email"); // Campo e-mail
const inputSenha = document.getElementById("input-senha"); // Campo senha
const btnToggleSenha = document.getElementById("btn-toggle-senha"); // Botão olhinho
const btnEsqueciSenha = document.getElementById("btn-esqueci-senha"); // Botão recuperar senha
const btnEntrar = document.getElementById("btn-entrar"); // Botão Entrar
const msgErro = document.getElementById("msg-erro"); // Área de feedback

let redirecionando = false; // Evita redirecionamento duplicado

function mostrarMensagem(texto, cor = "#b91c1c") { // Exibe aviso ou confirmação
  if (!msgErro) return;
  msgErro.style.color = cor;
  msgErro.textContent = texto;
}

// Alterna entre senha oculta (•••) e visível (texto)
if (btnToggleSenha && inputSenha) {
  btnToggleSenha.addEventListener("click", () => {
    const estaOculta = inputSenha.type === "password";
    inputSenha.type = estaOculta ? "text" : "password";
    btnToggleSenha.textContent = estaOculta ? "🙈" : "👁️";
    btnToggleSenha.setAttribute("aria-label", estaOculta ? "Ocultar senha" : "Mostrar senha");
  });
}

async function redirecionarPorPerfil(uid) { // Roteia conforme /usuarios/{uid}
  if (redirecionando) return;
  redirecionando = true;

  try {
    const snap = await getDoc(doc(db, "usuarios", uid)); // Lê documento do perfil
    if (!snap.exists()) {
      redirecionando = false;
      mostrarMensagem("Perfil não encontrado. Fale com o responsável pelo sistema.");
      btnEntrar.disabled = false;
      btnEntrar.textContent = "Entrar";
      return;
    }

    const dados = snap.data();
    const perfil = String(dados.perfil || "").trim().toLowerCase();

    if (perfil === "carregamento") {
      window.location.replace("./painel-carregamento.html");
    } else if (perfil === "motorista") {
      window.location.replace("./motorista.html");
    } else if (perfil === "base") {
      const cidade = encodeURIComponent(dados.baseCidade || "Sinop");
      window.location.replace(`./base.html?cidade=${cidade}`);
    } else {
      redirecionando = false;
      mostrarMensagem("Perfil de acesso inválido.");
      btnEntrar.disabled = false;
      btnEntrar.textContent = "Entrar";
    }
  } catch (erro) {
    redirecionando = false;
    console.error("Erro ao ler perfil:", erro);
    mostrarMensagem("Erro ao verificar perfil. Tente novamente.");
    btnEntrar.disabled = false;
    btnEntrar.textContent = "Entrar";
  }
}

onAuthStateChanged(auth, (usuario) => { // Sessão já ativa no navegador
  if (usuario) {
    btnEntrar.disabled = true;
    btnEntrar.textContent = "Abrindo painel...";
    redirecionarPorPerfil(usuario.uid);
  }
});

formLogin?.addEventListener("submit", async (evento) => { // Envio do login
  evento.preventDefault();
  mostrarMensagem("", "#374151");
  btnEntrar.disabled = true;
  btnEntrar.textContent = "Entrando...";

  try {
    const credencial = await signInWithEmailAndPassword(
      auth,
      inputEmail.value.trim(),
      inputSenha.value
    );
    await redirecionarPorPerfil(credencial.user.uid);
  } catch (erro) {
    console.error("Erro de login:", erro);
    mostrarMensagem("E-mail ou senha incorretos.");
    btnEntrar.disabled = false;
    btnEntrar.textContent = "Entrar";
  }
});

btnEsqueciSenha?.addEventListener("click", async () => { // Envia link para cadastrar nova senha
  const email = inputEmail?.value.trim();
  if (!email) {
    mostrarMensagem("Digite seu e-mail acima para receber o link de nova senha.");
    return;
  }

  btnEsqueciSenha.disabled = true;
  try {
    await sendPasswordResetEmail(auth, email);
    mostrarMensagem("Link enviado! Verifique sua caixa de entrada (e o spam).", "#15803d");
  } catch (erro) {
    console.error("Erro ao enviar reset de senha:", erro);
    mostrarMensagem("Não foi possível enviar o link: " + erro.message);
  } finally {
    btnEsqueciSenha.disabled = false;
  }
});
