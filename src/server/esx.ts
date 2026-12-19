/**
 * Thin typed wrapper around the Lua ESX bridge (src/server/esx.lua).
 * Lua exports that wait on the database return a promise to JS, so every call is awaited.
 */

export interface EsxCharacter {
  source: number;
  ssn: string;
  identifier: string;
  name: string;
  job?: string;
  grade?: number;
  gradeName?: string;
}

const resourceName = GetCurrentResourceName();
const bridge = () => exports[resourceName];

export const Esx = {
  async getCharacter(source: number): Promise<EsxCharacter | undefined> {
    return (await bridge().esx_getCharacter(source)) || undefined;
  },

  async getSourceFromSsn(ssn: string): Promise<number | undefined> {
    return (await bridge().esx_getSourceFromSsn(ssn)) || undefined;
  },

  async getCash(source: number): Promise<number> {
    return (await bridge().esx_getCash(source)) || 0;
  },

  async removeCash(source: number, amount: number): Promise<boolean> {
    return !!(await bridge().esx_removeCash(source, amount));
  },

  async addCash(source: number, amount: number): Promise<boolean> {
    return !!(await bridge().esx_addCash(source, amount));
  },

  async getBank(ssn: string): Promise<number | null> {
    const balance = await bridge().esx_getBank(ssn);
    return typeof balance === 'number' ? balance : null;
  },

  async addBank(ssn: string, amount: number, reason?: string): Promise<boolean> {
    return !!(await bridge().esx_addBank(ssn, amount, reason));
  },

  async removeBank(ssn: string, amount: number, reason?: string): Promise<boolean> {
    return !!(await bridge().esx_removeBank(ssn, amount, reason));
  },

  async getSociety(group: string): Promise<number | null> {
    const balance = await bridge().esx_getSociety(group);
    return typeof balance === 'number' ? balance : null;
  },

  async addSociety(group: string, amount: number): Promise<boolean> {
    return !!(await bridge().esx_addSociety(group, amount));
  },

  async removeSociety(group: string, amount: number): Promise<boolean> {
    return !!(await bridge().esx_removeSociety(group, amount));
  },

  async getSocietyJobs(): Promise<{ name: string; label: string }[]> {
    return (await bridge().esx_getSocietyJobs()) || [];
  },
};
