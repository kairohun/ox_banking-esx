/**
 * ESX implementation of the account system that ox_banking used to get from ox_core.
 *
 * Account balances:
 *   - personal default account -> ESX "bank" account of the owner (by SSN)
 *   - group account            -> esx_addonaccount "society_<group>"
 *   - any other account        -> ox_banking_accounts.balance
 */
import { oxmysql } from '@overextended/oxmysql';
import { Config } from '@common/.';
import type { AccountPermissions, AccountRole } from '../common/typings';
import { Esx, EsxCharacter } from './esx';

export type AccountType = 'personal' | 'shared' | 'group' | 'inactive';

export interface DbAccount {
  id: number;
  label: string;
  owner: string | null;
  group: string | null;
  balance: number;
  isDefault: number | boolean;
  type: AccountType;
}

export interface Result {
  success: boolean;
  message?: string;
}

export const ACCOUNT_ROLES: AccountRole[] = ['viewer', 'contributor', 'manager', 'owner'];

const Roles = Config.Roles as Record<AccountRole, AccountPermissions>;
const GroupAccountRoles = Config.GroupAccountRoles as Record<string, Record<string, AccountRole>>;

export function isValidRole(role: unknown): role is AccountRole {
  return typeof role === 'string' && (ACCOUNT_ROLES as string[]).includes(role);
}

export function isValidAmount(amount: unknown): amount is number {
  return typeof amount === 'number' && Number.isInteger(amount) && amount > 0 && amount <= 2147483647;
}

export function roleHasPermission(role: AccountRole | null, permission: keyof AccountPermissions) {
  if (!role) return false;
  return !!Roles[role]?.[permission];
}

/**
 * Account role a job grade gets on its group account, from Config.GroupAccountRoles.
 * Keys can be a grade name (e.g. "boss") or a grade number (e.g. "3").
 */
export function getGroupRole(group: string, grade?: number, gradeName?: string): AccountRole | null {
  const roles = GroupAccountRoles[group] ?? GroupAccountRoles.default ?? {};
  const role = (gradeName && roles[gradeName]) || (grade !== undefined && roles[String(grade)]) || null;

  return isValidRole(role) ? role : null;
}

/** Rows of [gradeName or grade, role] for a group, used to resolve roles inside SQL. */
export function getGroupRoleEntries(group: string): [string, AccountRole][] {
  const roles = GroupAccountRoles[group] ?? GroupAccountRoles.default ?? {};
  return Object.entries(roles).filter(([, role]) => isValidRole(role)) as [string, AccountRole][];
}

/* -------------------------------------------------------------------------- */
/*                                   Schema                                   */
/* -------------------------------------------------------------------------- */

export async function createSchema() {
  await oxmysql.rawExecute(`
    CREATE TABLE IF NOT EXISTS \`ox_banking_accounts\` (
      \`id\` INT UNSIGNED NOT NULL AUTO_INCREMENT,
      \`label\` VARCHAR(50) NOT NULL,
      \`owner\` VARCHAR(11) NULL DEFAULT NULL,
      \`group\` VARCHAR(50) NULL DEFAULT NULL,
      \`balance\` BIGINT NOT NULL DEFAULT 0,
      \`isDefault\` TINYINT(1) NOT NULL DEFAULT 0,
      \`type\` ENUM('personal', 'shared', 'group', 'inactive') NOT NULL DEFAULT 'personal',
      PRIMARY KEY (\`id\`),
      KEY \`owner\` (\`owner\`),
      UNIQUE KEY \`group\` (\`group\`)
    ) AUTO_INCREMENT = 100000
  `);

  await oxmysql.rawExecute(`
    CREATE TABLE IF NOT EXISTS \`ox_banking_access\` (
      \`accountId\` INT UNSIGNED NOT NULL,
      \`ssn\` VARCHAR(11) NOT NULL,
      \`role\` ENUM('viewer', 'contributor', 'manager', 'owner') NOT NULL DEFAULT 'viewer',
      PRIMARY KEY (\`accountId\`, \`ssn\`),
      KEY \`ssn\` (\`ssn\`),
      CONSTRAINT \`ox_banking_access_account_fk\` FOREIGN KEY (\`accountId\`) REFERENCES \`ox_banking_accounts\` (\`id\`) ON UPDATE CASCADE ON DELETE CASCADE
    )
  `);

  await oxmysql.rawExecute(`
    CREATE TABLE IF NOT EXISTS \`ox_banking_transactions\` (
      \`id\` INT UNSIGNED NOT NULL AUTO_INCREMENT,
      \`actorId\` VARCHAR(11) NULL DEFAULT NULL,
      \`fromId\` INT UNSIGNED NULL DEFAULT NULL,
      \`toId\` INT UNSIGNED NULL DEFAULT NULL,
      \`amount\` INT UNSIGNED NOT NULL,
      \`message\` VARCHAR(255) NULL DEFAULT NULL,
      \`note\` VARCHAR(255) NULL DEFAULT NULL,
      \`fromBalance\` BIGINT NULL DEFAULT NULL,
      \`toBalance\` BIGINT NULL DEFAULT NULL,
      \`date\` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
      PRIMARY KEY (\`id\`),
      KEY \`fromId\` (\`fromId\`),
      KEY \`toId\` (\`toId\`)
    )
  `);

  await oxmysql.rawExecute(`
    CREATE TABLE IF NOT EXISTS \`ox_banking_invoices\` (
      \`id\` INT UNSIGNED NOT NULL AUTO_INCREMENT,
      \`actorId\` VARCHAR(11) NULL DEFAULT NULL,
      \`payerId\` VARCHAR(11) NULL DEFAULT NULL,
      \`fromAccount\` INT UNSIGNED NOT NULL,
      \`toAccount\` INT UNSIGNED NOT NULL,
      \`amount\` INT UNSIGNED NOT NULL,
      \`message\` VARCHAR(255) NULL DEFAULT NULL,
      \`sentAt\` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
      \`dueDate\` DATETIME NOT NULL,
      \`paidAt\` DATETIME NULL DEFAULT NULL,
      PRIMARY KEY (\`id\`),
      KEY \`fromAccount\` (\`fromAccount\`),
      KEY \`toAccount\` (\`toAccount\`)
    )
  `);
}

/** Creates a group account for every ESX job that has a society account. */
export async function syncGroupAccounts() {
  const jobs = await Esx.getSocietyJobs();

  for (const job of jobs) {
    await oxmysql.rawExecute(
      "INSERT INTO `ox_banking_accounts` (`label`, `group`, `type`) VALUES (?, ?, 'group') ON DUPLICATE KEY UPDATE `label` = VALUES(`label`)",
      [job.label || job.name, job.name]
    );
  }
}

/* -------------------------------------------------------------------------- */
/*                                  Accounts                                  */
/* -------------------------------------------------------------------------- */

export async function getAccount(accountId: number): Promise<DbAccount | null> {
  if (!Number.isInteger(accountId)) return null;

  const row = await oxmysql.single<DbAccount>('SELECT * FROM `ox_banking_accounts` WHERE `id` = ?', [accountId]);

  return row && row.type !== 'inactive' ? row : null;
}

export async function getDefaultAccount(ssn: string): Promise<DbAccount | null> {
  return (
    (await oxmysql.single<DbAccount>(
      "SELECT * FROM `ox_banking_accounts` WHERE `owner` = ? AND `isDefault` = 1 AND `type` != 'inactive' LIMIT 1",
      [ssn]
    )) || null
  );
}

export async function characterExists(ssn: string) {
  if (typeof ssn !== 'string' || !ssn) return false;
  return !!(await oxmysql.scalar('SELECT 1 FROM `users` WHERE `ssn` = ? LIMIT 1', [ssn]));
}

export async function ensureDefaultAccount(ssn: string): Promise<DbAccount | null> {
  if (!ssn) return null;

  const existing = await getDefaultAccount(ssn);
  if (existing) return existing;

  const id = await oxmysql.insert(
    "INSERT INTO `ox_banking_accounts` (`label`, `owner`, `isDefault`, `type`) VALUES (?, ?, 1, 'personal')",
    [Config.DefaultAccountLabel || 'Personal', ssn]
  );

  if (!id) return null;

  await oxmysql.rawExecute(
    "INSERT IGNORE INTO `ox_banking_access` (`accountId`, `ssn`, `role`) VALUES (?, ?, 'owner')",
    [id, ssn]
  );

  return getAccount(id);
}

export async function createAccount(ssn: string, label: string, shared: boolean): Promise<number | null> {
  if (typeof label !== 'string' || !label.trim()) return null;

  const id = await oxmysql.insert('INSERT INTO `ox_banking_accounts` (`label`, `owner`, `type`) VALUES (?, ?, ?)', [
    label.trim().substring(0, 50),
    ssn,
    shared ? 'shared' : 'personal',
  ]);

  if (!id) return null;

  await oxmysql.rawExecute(
    "INSERT INTO `ox_banking_access` (`accountId`, `ssn`, `role`) VALUES (?, ?, 'owner')",
    [id, ssn]
  );

  return id;
}

export async function getBalance(account: DbAccount): Promise<number> {
  if (account.type === 'group' && account.group) return (await Esx.getSociety(account.group)) ?? 0;
  if (account.isDefault && account.owner) return (await Esx.getBank(account.owner)) ?? 0;

  return (
    (await oxmysql.scalar<number>('SELECT `balance` FROM `ox_banking_accounts` WHERE `id` = ?', [account.id])) ?? 0
  );
}

async function addBalance(account: DbAccount, amount: number, reason: string): Promise<boolean> {
  if (account.type === 'group' && account.group) return Esx.addSociety(account.group, amount);
  if (account.isDefault && account.owner) return Esx.addBank(account.owner, amount, reason);

  const affected = await oxmysql.update('UPDATE `ox_banking_accounts` SET `balance` = `balance` + ? WHERE `id` = ?', [
    amount,
    account.id,
  ]);

  return affected === 1;
}

async function removeBalance(account: DbAccount, amount: number, reason: string): Promise<boolean> {
  if (account.type === 'group' && account.group) return Esx.removeSociety(account.group, amount);
  if (account.isDefault && account.owner) return Esx.removeBank(account.owner, amount, reason);

  const affected = await oxmysql.update(
    'UPDATE `ox_banking_accounts` SET `balance` = `balance` - ? WHERE `id` = ? AND `balance` >= ?',
    [amount, account.id, amount]
  );

  return affected === 1;
}

async function logTransaction(data: {
  actorId?: string | null;
  from?: DbAccount | null;
  to?: DbAccount | null;
  amount: number;
  message?: string;
  note?: string;
}) {
  const fromBalance = data.from ? await getBalance(data.from) : null;
  const toBalance = data.to ? await getBalance(data.to) : null;

  await oxmysql.insert(
    'INSERT INTO `ox_banking_transactions` (`actorId`, `fromId`, `toId`, `amount`, `message`, `note`, `fromBalance`, `toBalance`) VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
    [
      data.actorId ?? null,
      data.from?.id ?? null,
      data.to?.id ?? null,
      data.amount,
      data.message ?? null,
      data.note ?? null,
      fromBalance,
      toBalance,
    ]
  );
}

/* -------------------------------------------------------------------------- */
/*                                Permissions                                 */
/* -------------------------------------------------------------------------- */

export async function getCharacterRole(account: DbAccount, ssn: string, character?: EsxCharacter) {
  if (account.type === 'group') {
    if (character && character.ssn === ssn) {
      return character.job === account.group
        ? getGroupRole(account.group, character.grade, character.gradeName)
        : null;
    }

    const row = await oxmysql.single<{ job: string; grade: number; gradeName: string }>(
      'SELECT u.job, u.job_grade AS grade, g.name AS gradeName FROM `users` u LEFT JOIN `job_grades` g ON g.job_name = u.job AND g.grade = u.job_grade WHERE u.ssn = ?',
      [ssn]
    );

    return row && row.job === account.group ? getGroupRole(account.group, row.grade, row.gradeName) : null;
  }

  if (account.owner === ssn) return 'owner' as AccountRole;

  const role = await oxmysql.scalar<AccountRole>(
    'SELECT `role` FROM `ox_banking_access` WHERE `accountId` = ? AND `ssn` = ?',
    [account.id, ssn]
  );

  return isValidRole(role) ? role : null;
}

export async function playerHasPermission(
  playerId: number,
  account: DbAccount | null,
  permission: keyof AccountPermissions
): Promise<EsxCharacter | false> {
  if (!account) return false;

  const character = await Esx.getCharacter(playerId);
  if (!character) return false;

  const role = await getCharacterRole(account, character.ssn, character);

  return roleHasPermission(role, permission) ? character : false;
}

export async function setCharacterRole(account: DbAccount, ssn: string, role: AccountRole | null): Promise<Result> {
  if (account.type === 'group' || account.type === 'inactive') return { success: false, message: 'invalid_input' };
  if (account.owner === ssn) return { success: false, message: 'invalid_input' };
  if (!(await characterExists(ssn))) return { success: false, message: 'state_id_not_exists' };

  if (!role) {
    await oxmysql.rawExecute('DELETE FROM `ox_banking_access` WHERE `accountId` = ? AND `ssn` = ?', [account.id, ssn]);
    return { success: true };
  }

  if (!isValidRole(role) || role === 'owner') return { success: false, message: 'invalid_input' };

  await oxmysql.rawExecute(
    'INSERT INTO `ox_banking_access` (`accountId`, `ssn`, `role`) VALUES (?, ?, ?) ON DUPLICATE KEY UPDATE `role` = VALUES(`role`)',
    [account.id, ssn, role]
  );

  return { success: true };
}

/* -------------------------------------------------------------------------- */
/*                                Money moves                                 */
/* -------------------------------------------------------------------------- */

export async function depositMoney(playerId: number, accountId: number, amount: number): Promise<Result> {
  if (!isValidAmount(amount)) return { success: false, message: 'amount_greater_than_zero' };

  const account = await getAccount(accountId);
  const character = await playerHasPermission(playerId, account, 'deposit');

  if (!account || !character) return { success: false, message: 'no_permission' };
  if ((await Esx.getCash(playerId)) < amount) return { success: false, message: 'amount_greater_than_cash' };
  if (!(await Esx.removeCash(playerId, amount))) return { success: false, message: 'amount_greater_than_cash' };

  if (!(await addBalance(account, amount, 'ox_banking deposit'))) {
    await Esx.addCash(playerId, amount);
    return { success: false, message: 'something_went_wrong' };
  }

  await logTransaction({ actorId: character.ssn, to: account, amount, message: 'Deposit' });

  return { success: true };
}

export async function withdrawMoney(playerId: number, accountId: number, amount: number): Promise<Result> {
  if (!isValidAmount(amount)) return { success: false, message: 'amount_greater_than_zero' };

  const account = await getAccount(accountId);
  const character = await playerHasPermission(playerId, account, 'withdraw');

  if (!account || !character) return { success: false, message: 'no_permission' };
  if (!(await removeBalance(account, amount, 'ox_banking withdraw')))
    return { success: false, message: 'insufficient_funds' };

  if (!(await Esx.addCash(playerId, amount))) {
    await addBalance(account, amount, 'ox_banking refund');
    return { success: false, message: 'something_went_wrong' };
  }

  await logTransaction({ actorId: character.ssn, from: account, amount, message: 'Withdraw' });

  return { success: true };
}

export async function transferBalance(data: {
  from: DbAccount;
  to: DbAccount;
  amount: number;
  actorId?: string | null;
  message?: string;
  note?: string;
}): Promise<Result> {
  const { from, to, amount } = data;

  if (!isValidAmount(amount)) return { success: false, message: 'amount_greater_than_zero' };
  if (from.id === to.id) return { success: false, message: 'same_account_transfer' };
  if (!(await removeBalance(from, amount, 'ox_banking transfer'))) return { success: false, message: 'insufficient_funds' };

  if (!(await addBalance(to, amount, 'ox_banking transfer'))) {
    await addBalance(from, amount, 'ox_banking refund');
    return { success: false, message: 'something_went_wrong' };
  }

  await logTransaction({
    actorId: data.actorId,
    from,
    to,
    amount,
    message: data.message ?? 'Transfer',
    note: data.note,
  });

  return { success: true };
}

/* -------------------------------------------------------------------------- */
/*                                  Invoices                                  */
/* -------------------------------------------------------------------------- */

export async function createInvoice(data: {
  actorId?: string | null;
  fromAccount: number;
  toAccount: number;
  amount: number;
  message?: string;
  dueDate: string | number | Date;
}): Promise<Result & { invoiceId?: number }> {
  if (!isValidAmount(data.amount)) return { success: false, message: 'invalid_input' };

  const from = await getAccount(data.fromAccount);
  const to = await getAccount(data.toAccount);

  if (!from || !to) return { success: false, message: 'account_id_not_exists' };
  if (from.id === to.id) return { success: false, message: 'invalid_input' };

  const dueDate = new Date(data.dueDate);
  if (Number.isNaN(dueDate.getTime())) return { success: false, message: 'invalid_input' };

  const invoiceId = await oxmysql.insert(
    'INSERT INTO `ox_banking_invoices` (`actorId`, `fromAccount`, `toAccount`, `amount`, `message`, `dueDate`) VALUES (?, ?, ?, ?, ?, ?)',
    [data.actorId ?? null, from.id, to.id, data.amount, data.message ?? null, dueDate]
  );

  return invoiceId ? { success: true, invoiceId } : { success: false, message: 'something_went_wrong' };
}

export async function payInvoice(playerId: number, invoiceId: number): Promise<Result> {
  const invoice = await oxmysql.single<{
    id: number;
    fromAccount: number;
    toAccount: number;
    amount: number;
    paidAt: string | null;
  }>('SELECT `id`, `fromAccount`, `toAccount`, `amount`, `paidAt` FROM `ox_banking_invoices` WHERE `id` = ?', [
    invoiceId,
  ]);

  if (!invoice || invoice.paidAt) return { success: false, message: 'invalid_input' };

  const payer = await getAccount(invoice.toAccount);
  const receiver = await getAccount(invoice.fromAccount);

  if (!payer || !receiver) return { success: false, message: 'account_id_not_exists' };

  const character = await playerHasPermission(playerId, payer, 'payInvoice');
  if (!character) return { success: false, message: 'no_permission' };

  // Mark as paid first so the same invoice cannot be paid twice at the same time.
  const claimed = await oxmysql.update(
    'UPDATE `ox_banking_invoices` SET `payerId` = ?, `paidAt` = NOW() WHERE `id` = ? AND `paidAt` IS NULL',
    [character.ssn, invoice.id]
  );

  if (claimed !== 1) return { success: false, message: 'invalid_input' };

  const result = await transferBalance({
    from: payer,
    to: receiver,
    amount: invoice.amount,
    actorId: character.ssn,
    message: `Invoice #${invoice.id}`,
  });

  if (!result.success) {
    await oxmysql.update('UPDATE `ox_banking_invoices` SET `payerId` = NULL, `paidAt` = NULL WHERE `id` = ?', [
      invoice.id,
    ]);
  }

  return result;
}
