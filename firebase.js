// This file configures and initializes Firebase, including functions to interact with Firestore.

const firebaseConfig = {
  // Your Firebase configuration here
};

firebase.initializeApp(firebaseConfig);
const db = firebase.firestore();

// Function to publish user presence
function publishPresence(userId) {
  db.collection("players").doc(userId).set({
    lastSeen: firebase.firestore.FieldValue.serverTimestamp(),
    online: true
  }, { merge: true });
}

// Function to set user offline
function goOffline(userId) {
  db.collection("players").doc(userId).update({
    online: false,
    lastSeen: firebase.firestore.FieldValue.serverTimestamp()
  });
}

// Function to load conversations from Firestore
function loadConversations(userId, callback) {
  db.collection("conversations")
    .where("members", "array-contains", userId)
    .onSnapshot(snapshot => {
      const conversations = snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() }));
      callback(conversations);
    });
}