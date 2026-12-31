import { getStore } from '@netlify/blobs';
import { creer } from '../../src/app.mjs';
import { blobs } from '../../src/store.mjs';

export default async req => (await creer({ db: blobs(getStore({ name: 'fidelite', consistency: 'strong' })), env: process.env })).fetch(req);
export const config = { path: '/api/*' };
