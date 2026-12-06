import { getCollections } from '../models/collections.js';

export async function findUserById(id: string) {
  const { users } = await getCollections();
  return users.findOne({ id });
}

export async function findUserByEmail(email: string) {
  const { users } = await getCollections();
  return users.findOne({ email: String(email).trim().toLowerCase() });
}

export async function listAllUsers() {
  const { users } = await getCollections();
  return users.find().sort({ createdAt: 1 }).toArray();
}
