import { getStore } from '@netlify/blobs';
import { creer } from '../../src/app.mjs';
import { blobs } from '../../src/store.mjs';

export default async () => {
  console.log('rappels', await (await creer({ db: blobs(getStore({ name: 'fidelite', consistency: 'strong' })), env: process.env })).rappels());
};
export const config = { schedule: '0 9 * * *' };   // tous les jours, 10h ou 11h à Paris
