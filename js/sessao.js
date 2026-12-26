import { auth, db } from "./firebase-config.js";
import { onAuthStateChanged, signOut } from "https://www.gstatic.com/firebasejs/10.12.0/firebase-auth.js";
import { doc, getDoc } from "https://www.gstatic.com/firebasejs/10.12.0/firebase-firestore.js";

export function exigirPerfil(perfisPermitidos, onAutorizado) {
  const permitidos = (perfisPermitidos || []).map((p) => String(p).trim().toLowerCase());

  return onAuthStateChanged(auth, async (usuario) => {
    const aviso = document.getElementById("aviso-sessao");

    if (!usuario) {
      window.location.replace("./index.html");
      return;
    }

    try {
      const snap = await getDoc(doc(db, "usuarios", usuario.uid));

      if (!snap.exists()) {
        if (aviso) {
          aviso.style.color = "#b91c1c";
          aviso.textContent = `Usuário sem cadastro em /usuarios (${usuario.uid}).`;
        }
        return;
      }

      const perfilDoc = snap.data() || {};
      const perfil = String(perfilDoc.perfil || "").trim().toLowerCase();

      if (!permitidos.includes(perfil)) {
        if (aviso) {
          aviso.style.color = "#b91c1c";
          aviso.textContent = `Perfil "${perfilDoc.perfil || "vazio"}" não autorizado para esta tela.`;
        }
        return;
      }

      onAutorizado({ usuario, perfilDoc });
    } catch (erro) {
      console.error("Erro ao validar perfil:", erro);
      if (aviso) {
        aviso.style.color = "#b91c1c";
        aviso.textContent = `Erro Firestore (${erro.code || "sessao"}): ${erro.message}`;
      }
    }
  });
}

export function configurarBotaoSair(idBotao = "btn-sair", antesDeSair = null) {
  const botao = document.getElementById(idBotao);
  if (!botao) return;

  botao.addEventListener("click", async () => {
    botao.disabled = true;
    try {
      if (typeof antesDeSair === "function") antesDeSair();
      await signOut(auth);
    } catch (erro) {
      console.error("Erro ao sair:", erro);
    } finally {
      window.location.replace("./index.html");
    }
  });
}
