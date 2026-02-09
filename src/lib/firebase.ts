import { initializeApp } from 'firebase/app';
import { getAuth, createUserWithEmailAndPassword, signInWithEmailAndPassword, signOut, User } from 'firebase/auth';
import { getDatabase, ref, set, get, push, update, remove, onValue, query, orderByChild, equalTo, DatabaseReference, DataSnapshot } from 'firebase/database';
import { getStorage, ref as storageRef, uploadBytes, getDownloadURL, deleteObject } from 'firebase/storage';

// Firebase Configuration - Enterprise Attendance System
const firebaseConfig = {
  apiKey: "AIzaSyBeGp0fv5BEWSrmXs06DKr0ngecK8i4gAU",
  authDomain: "toproof-59f37.firebaseapp.com",
  databaseURL: "https://toproof-59f37-default-rtdb.firebaseio.com",
  projectId: "toproof-59f37",
  storageBucket: "toproof-59f37.firebasestorage.app",
  messagingSenderId: "1091522288480",
  appId: "1:1091522288480:web:8e3b430bf84ec5d5cc9c05",
  measurementId: "G-9WN166GQ9C"
};

// Initialize Firebase
const app = initializeApp(firebaseConfig);
export const auth = getAuth(app);
export const database = getDatabase(app);
export const storage = getStorage(app);

// Auth functions
export const registerUser = async (email: string, password: string) => {
  return createUserWithEmailAndPassword(auth, email, password);
};

export const loginUser = async (email: string, password: string) => {
  return signInWithEmailAndPassword(auth, email, password);
};

export const logoutUser = async () => {
  return signOut(auth);
};

// Database helper functions
export const dbRef = (path: string) => ref(database, path);

export const dbSet = async (path: string, data: any) => {
  return set(ref(database, path), data);
};

export const dbGet = async (path: string) => {
  const snapshot = await get(ref(database, path));
  return snapshot.exists() ? snapshot.val() : null;
};

export const dbPush = async (path: string, data: any) => {
  const newRef = push(ref(database, path));
  await set(newRef, data);
  return newRef.key;
};

export const dbUpdate = async (path: string, data: any) => {
  return update(ref(database, path), data);
};

export const dbRemove = async (path: string) => {
  return remove(ref(database, path));
};

export const dbListen = (path: string, callback: (data: any) => void) => {
  const unsubscribe = onValue(ref(database, path), (snapshot) => {
    callback(snapshot.exists() ? snapshot.val() : null);
  });
  return unsubscribe;
};

export const dbQuery = (path: string, child: string, value: any) => {
  return query(ref(database, path), orderByChild(child), equalTo(value));
};

// Storage helper functions
export const uploadFile = async (path: string, file: Blob | File) => {
  const fileRef = storageRef(storage, path);
  await uploadBytes(fileRef, file);
  return getDownloadURL(fileRef);
};

// Alias for storageUpload
export const storageUpload = uploadFile;

export const getFileURL = async (path: string) => {
  return getDownloadURL(storageRef(storage, path));
};

export const deleteFile = async (path: string) => {
  return deleteObject(storageRef(storage, path));
};

// Face embeddings collection path
export const FACE_EMBEDDINGS_PATH = 'face_embeddings';

// Store face embedding
export const storeFaceEmbedding = async (userId: string, embedding: number[], metadata?: any) => {
  return dbSet(`${FACE_EMBEDDINGS_PATH}/${userId}`, {
    embedding,
    metadata,
    updatedAt: Date.now()
  });
};

// Get face embedding
export const getFaceEmbedding = async (userId: string) => {
  return dbGet(`${FACE_EMBEDDINGS_PATH}/${userId}`);
};

// Get all face embeddings
export const getAllFaceEmbeddings = async () => {
  return dbGet(FACE_EMBEDDINGS_PATH);
};

export type { User, DatabaseReference, DataSnapshot };
