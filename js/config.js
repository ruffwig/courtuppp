/* ════════════════════════════════════════════════════════
   CourtUp — configuration
   Tout ce qui est propre à ton projet est ici.
   ════════════════════════════════════════════════════════ */
window.CU_CONFIG = {
  firebase: {
    apiKey: "AIzaSyBLsQaK-LuoowogBkQu5R7QYRCPBY-3KDU",
    authDomain: "court-social.firebaseapp.com",
    projectId: "court-social",
    storageBucket: "court-social.firebasestorage.app",
    messagingSenderId: "830747830699",
    appId: "1:830747830699:web:54a0063c4a7ef2a71d8aee"
  },
  // Comptes administrateurs (en plus des documents de la collection « admins »).
  // Ces adresses doivent aussi figurer dans firestore.rules.
  adminEmails: ["ruffwig@gmail.com", "t.degrenier80@gmail.com"],
  // Position par défaut de la carte (Montpellier)
  defaultCenter: [43.6108, 3.8767],
  // Rayon (mètres) pour considérer qu'un joueur est « sur le terrain »
  courtRadius: 120,
  // Rayon (mètres) pour compter automatiquement un joueur connecté « sur le terrain » (fiche terrain, compteurs)
  presenceRadius: 1000,
  // modes de connexion activés dans Firebase (Authentication → Sign-in method) : ajoute 'google' / 'apple' une fois activés
  authProviders: ['google'],
  supportEmail: "courtupsocial@gmail.com",
  // Emails CourtUp (validation, mot de passe oublié) envoyés depuis courtupsocial@gmail.com avec le design CourtUp.
  // Colle ici l'adresse de l'application web Apps Script (voir outils/mailer/LISEZ-MOI.md). Vide = emails Firebase classiques.
  mailerUrl: "https://script.google.com/macros/s/AKfycbwRJWAA1hlPQD0CbnYPcRzbnGWuNhwWFd4gt069BwezhfKStwvwattS_u7oVm8CjYCoyg/exec",
  // Appels : serveurs TURN (facultatif). Sans TURN, les appels marchent sur la plupart
  // des réseaux (wifi, 4G/5G) ; certains réseaux d'entreprise ou d'école les bloquent.
  // Exemple : [{ urls: "turn:turn.exemple.com:3478", username: "…", credential: "…" }]
  turnServers: []
};
