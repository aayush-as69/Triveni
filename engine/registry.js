// The centrally trusted registry: who exists, who owns them, what they may do,
// and which public key speaks for them. Private keys never leave this object.
import { generateKeyPairSync, sign, createHash } from 'node:crypto';
import { canonical } from './messages.js';

export class Registry {
  #agents = new Map();
  #privateKeys = new Map();
  #unavailable = new Set();

  constructor(profiles) {
    for (const profile of profiles) {
      if (this.#agents.has(profile.id)) throw new Error(`Duplicate agent ID: ${profile.id}`);
      const { publicKey, privateKey } = generateKeyPairSync('ed25519');
      const der = publicKey.export({ type: 'spki', format: 'der' });
      const fingerprint = createHash('sha256').update(der).digest('hex').slice(0, 16);
      this.#agents.set(profile.id, Object.freeze({ ...profile, publicKey, fingerprint }));
      this.#privateKeys.set(profile.id, privateKey);
      if (profile.available === false) this.#unavailable.add(profile.id);
    }
  }

  get(id) {
    return this.#agents.get(id);
  }

  /** Signs with the caller's own key, whatever the message claims about its sender. */
  signAs(agentId, body) {
    const signature = sign(null, Buffer.from(canonical(body)), this.#privateKeys.get(agentId)).toString('base64');
    return { ...body, signature };
  }

  setAvailable(id, available) {
    if (!this.#agents.has(id)) throw new Error(`Unknown agent: ${id}`);
    if (available) this.#unavailable.delete(id);
    else this.#unavailable.add(id);
  }

  /** Public profile data, safe to export or show. */
  profiles() {
    return [...this.#agents.values()].map(({ id, name, hindi, owner, role, bio, skills, tools, fingerprint }) => ({
      id, name, hindi, owner, role, bio, skills, tools, fingerprint, available: !this.#unavailable.has(id),
    }));
  }
}
