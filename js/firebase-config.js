import { initializeApp } from "https://www.gstatic.com/firebasejs/10.12.0/firebase-app.js"; // Inicializador Firebase v10 via CDN
import { getFirestore } from "https://www.gstatic.com/firebasejs/10.12.0/firebase-firestore.js"; // Conector do Cloud Firestore
import { getAuth } from "https://www.gstatic.com/firebasejs/10.12.0/firebase-auth.js"; // Módulo de autenticação

const firebaseConfig = { // Credenciais reais do projeto st-solucao
  apiKey: "AIzaSyAQdv7ohi2JYTSty-0X87CAbf_Tze4gKXw", // Chave pública da API
  authDomain: "st-solucao.firebaseapp.com", // Domínio de autenticação
  projectId: "st-solucao", // ID do projeto no Firebase
  storageBucket: "st-solucao.firebasestorage.app", // Bucket de armazenamento
  messagingSenderId: "483504751604", // ID do remetente
  appId: "1:483504751604:web:ee2d9a8679c3562862efa1" // ID do aplicativo web
}; // Fim firebaseConfig

export const app = initializeApp(firebaseConfig); // Instância principal do Firebase
export const db = getFirestore(app); // Instância do Firestore usada nos painéis
export const auth = getAuth(app); // Instância do Auth usada no login e sessão
