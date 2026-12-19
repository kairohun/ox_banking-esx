import { onClientCallback } from '@overextended/ox_lib/server';
import { oxmysql } from '@overextended/oxmysql';
import type { DateRange } from 'react-day-picker';
import { Config } from '@common/.';
import type {
  AccessTableData,
  AccessTableUser,
  Account,
  AccountPermissions,
  AccountRole,
  DashboardData,
  Invoice,
  InvoicesFilters,
  LogsFilters,
  RawLogItem,
  Transaction,
} from '../common/typings';
import { Esx } from './esx';
import {
  ACCOUNT_ROLES,
  DbAccount,
  createAccount,
  createInvoice,
  createSchema,
  depositMoney,
  ensureDefaultAccount,
  getAccount,
  getBalance,
  getCharacterRole,
  getDefaultAccount,
  getGroupRole,
  getGroupRoleEntries,
  isValidRole,
  payInvoice,
  playerHasPermission,
  setCharacterRole,
  syncGroupAccounts,
  transferBalance,
  withdrawMoney,
} from './accounts';

/* -------------------------------------------------------------------------- */
/*                                   Startup                                  */
/* -------------------------------------------------------------------------- */

// The UI reads the role permissions from GlobalState (ox_core used to publish these).
GlobalState.accountRoles = ACCOUNT_ROLES;

for (const role of ACCOUNT_ROLES) {
  const permissions = (Config.Roles as Record<AccountRole, AccountPermissions>)[role];
  const numeric: Record<string, number> = {};

  for (const [key, value] of Object.entries(permissions)) numeric[key] = value ? 1 : 0;

  GlobalState[`accountRole.${role}`] = numeric;
}

const ready = (async () => {
  try {
    await createSchema();
    await syncGroupAccounts();
  } catch (e) {
    console.error('^1[ox_banking] failed to prepare the database^0', e);
  }
})();

on('ox_banking:characterLoaded', async (_playerId: number, ssn: string) => {
  await ready;
  await ensureDefaultAccount(ssn);
});

/** Character of the calling player, with their default account guaranteed to exist. */
async function getCharacter(playerId: number) {
  await ready;

  const character = await Esx.getCharacter(playerId);
  if (!character) return;

  await ensureDefaultAccount(character.ssn);

  return character;
}

const OWNER_NAME = "NULLIF(TRIM(CONCAT(COALESCE(%s.firstname, ''), ' ', COALESCE(%s.lastname, ''))), '')";
const ownerName = (alias: string) => OWNER_NAME.replace(/%s/g, alias);

/* -------------------------------------------------------------------------- */
/*                                  Accounts                                  */
/* -------------------------------------------------------------------------- */

onClientCallback('ox_banking:getAccounts', async (playerId): Promise<Account[]> => {
  const character = await getCharacter(playerId);
  if (!character) return;

  const rows = await oxmysql.rawExecute<(DbAccount & { role: AccountRole; ownerName: string })[]>(
    `
    SELECT
      account.*,
      access.role,
      COALESCE(${ownerName('u')}, j.label, account.group) AS ownerName
    FROM ox_banking_access access
    JOIN ox_banking_accounts account ON account.id = access.accountId
    LEFT JOIN users u ON u.ssn = account.owner
    LEFT JOIN jobs j ON j.name = account.group
    WHERE access.ssn = ? AND account.type != 'inactive' AND account.type != 'group'
    ORDER BY account.owner = ? DESC, account.isDefault DESC, account.id ASC
    `,
    [character.ssn, character.ssn]
  );

  if (character.job) {
    const groupRole = getGroupRole(character.job, character.grade, character.gradeName);

    if (groupRole) {
      const groupAccount = await oxmysql.single<DbAccount & { ownerName: string }>(
        `
        SELECT account.*, COALESCE(j.label, account.group) AS ownerName
        FROM ox_banking_accounts account
        LEFT JOIN jobs j ON j.name = account.group
        WHERE account.group = ? AND account.type = 'group'
        `,
        [character.job]
      );

      if (groupAccount) rows.push({ ...groupAccount, role: groupRole });
    }
  }

  const accounts: Account[] = [];

  for (const account of rows) {
    accounts.push({
      group: account.group,
      id: account.id,
      label: account.label,
      isDefault: account.owner === character.ssn ? !!account.isDefault : false,
      balance: await getBalance(account),
      type: account.type as Account['type'],
      owner: account.ownerName,
      role: account.role,
    });
  }

  return accounts;
});

onClientCallback('ox_banking:createAccount', async (playerId, { name, shared }: { name: string; shared: boolean }) => {
  const character = await getCharacter(playerId);
  if (!character) return;

  return await createAccount(character.ssn, name, !!shared);
});

onClientCallback('ox_banking:deleteAccount', async (playerId, accountId: number) => {
  const account = await getAccount(accountId);

  if (!account || account.isDefault || account.type === 'group') return;
  if ((await getBalance(account)) !== 0) return;
  if (!account || !(await playerHasPermission(playerId, account, 'closeAccount'))) return;

  await oxmysql.update("UPDATE `ox_banking_accounts` SET `type` = 'inactive' WHERE `id` = ?", [account.id]);

  return { success: true };
});

interface UpdateBalance {
  accountId: number;
  amount: number;
}

interface TransferBalance {
  fromAccountId: number;
  target: string | number;
  transferType: 'account' | 'person';
  amount: number;
}

onClientCallback('ox_banking:depositMoney', async (playerId, { accountId, amount }: UpdateBalance) => {
  await ready;
  return await depositMoney(playerId, accountId, amount);
});

onClientCallback('ox_banking:withdrawMoney', async (playerId, { accountId, amount }: UpdateBalance) => {
  await ready;
  return await withdrawMoney(playerId, accountId, amount);
});

onClientCallback(
  'ox_banking:transferMoney',
  async (playerId, { fromAccountId, target, transferType, amount }: TransferBalance) => {
    await ready;

    const account = await getAccount(fromAccountId);
    const character = await playerHasPermission(playerId, account, 'withdraw');

    if (!account || !character) return { success: false, message: 'no_permission' };

    let targetAccount: DbAccount | null = null;

    if (transferType === 'account') {
      const targetId = typeof target === 'string' ? Number.parseInt(target) : target;
      targetAccount = Number.isInteger(targetId) ? await getAccount(targetId) : null;

      if (!targetAccount) return { success: false, message: 'account_id_not_exists' };
    } else {
      const ssn = String(target ?? '').trim();
      targetAccount = ssn ? await getDefaultAccount(ssn) : null;

      // characters that never opened the bank still get a default account
      if (!targetAccount && ssn && (await oxmysql.scalar('SELECT 1 FROM `users` WHERE `ssn` = ?', [ssn])))
        targetAccount = await ensureDefaultAccount(ssn);

      if (!targetAccount) return { success: false, message: 'state_id_not_exists' };
    }

    if (account.id === targetAccount.id) return { success: false, message: 'same_account_transfer' };

    return await transferBalance({
      from: account,
      to: targetAccount,
      amount,
      actorId: character.ssn,
    });
  }
);

onClientCallback('ox_banking:getDashboardData', async (playerId): Promise<DashboardData> => {
  const character = await getCharacter(playerId);
  if (!character) return;

  const account = await getDefaultAccount(character.ssn);
  if (!account) return;

  const overview = await oxmysql.rawExecute<{ day: string; income: number; expenses: number }[]>(
    `
    SELECT
      LOWER(DAYNAME(d.date)) as day,
      CAST(COALESCE(SUM(CASE WHEN at.toId = ? THEN at.amount ELSE 0 END), 0) AS UNSIGNED) as income,
      CAST(COALESCE(SUM(CASE WHEN at.fromId = ? THEN at.amount ELSE 0 END), 0) AS UNSIGNED) as expenses
    FROM (
      SELECT CURDATE() as date
      UNION ALL SELECT DATE_SUB(CURDATE(), INTERVAL 1 DAY)
      UNION ALL SELECT DATE_SUB(CURDATE(), INTERVAL 2 DAY)
      UNION ALL SELECT DATE_SUB(CURDATE(), INTERVAL 3 DAY)
      UNION ALL SELECT DATE_SUB(CURDATE(), INTERVAL 4 DAY)
      UNION ALL SELECT DATE_SUB(CURDATE(), INTERVAL 5 DAY)
      UNION ALL SELECT DATE_SUB(CURDATE(), INTERVAL 6 DAY)
    ) d
    LEFT JOIN ox_banking_transactions at ON d.date = DATE(at.date) AND (at.toId = ? OR at.fromId = ?)
    GROUP BY d.date
    ORDER BY d.date ASC
    `,
    [account.id, account.id, account.id, account.id]
  );

  const transactions = await oxmysql.rawExecute<Transaction[]>(
    `
    SELECT id, amount, UNIX_TIMESTAMP(date) as date, toId, fromId, message,
    CASE
      WHEN toId = ? THEN 'inbound'
      ELSE 'outbound'
    END AS 'type'
    FROM ox_banking_transactions
    WHERE toId = ? OR fromId = ?
    ORDER BY id DESC
    LIMIT 5
    `,
    [account.id, account.id, account.id]
  );

  const invoices = await oxmysql.rawExecute<Invoice[]>(
    `
    SELECT ai.id, ai.amount, UNIX_TIMESTAMP(ai.dueDate) as dueDate, UNIX_TIMESTAMP(ai.paidAt) as paidAt,
      CONCAT(a.label, ' - ', COALESCE(${ownerName('co')}, g.label, a.group, '')) AS label,
    CASE
      WHEN ai.payerId IS NOT NULL THEN 'paid'
      WHEN NOW() > ai.dueDate THEN 'overdue'
      ELSE 'unpaid'
    END AS status
    FROM ox_banking_invoices ai
    LEFT JOIN ox_banking_accounts a ON a.id = ai.fromAccount
    LEFT JOIN users co ON (a.owner IS NOT NULL AND co.ssn = a.owner)
    LEFT JOIN jobs g ON (a.owner IS NULL AND g.name = a.group)
    WHERE ai.toAccount = ?
    ORDER BY ai.id DESC
    LIMIT 5
    `,
    [account.id]
  );

  return {
    balance: await getBalance(account),
    overview,
    transactions,
    invoices,
  };
});

/* -------------------------------------------------------------------------- */
/*                               Account access                               */
/* -------------------------------------------------------------------------- */

onClientCallback(
  'ox_banking:getAccountUsers',
  async (
    playerId,
    { accountId, page, search }: { accountId: number; page: number; search?: string }
  ): Promise<AccessTableData> => {
    const account = await getAccount(accountId);
    if (!account || !(await playerHasPermission(playerId, account, 'manageUser'))) return;

    const wildcard = likeSearch(search);
    const offset = Math.max(0, Number(page) || 0) * 12;

    if (account.type === 'group') {
      const roleEntries = getGroupRoleEntries(account.group);

      if (roleEntries.length === 0) return { numberOfPages: 1, users: [] };

      const roleCase = `CASE ${roleEntries.map(() => 'WHEN g.name = ? OR u.job_grade = ? THEN ?').join(' ')} END`;
      const roleParams = roleEntries.flatMap(([grade, role]) => [grade, Number(grade), role]);

      const where = `u.job = ? ${wildcard ? `AND ${ownerName('u')} LIKE ?` : ''}`;
      const whereParams: any[] = [account.group];
      if (wildcard) whereParams.push(wildcard);

      const base = `
        FROM users u
        LEFT JOIN job_grades g ON g.job_name = u.job AND g.grade = u.job_grade
        WHERE ${where}
        HAVING role IS NOT NULL
      `;

      const count = await oxmysql.scalar<number>(
        `SELECT COUNT(*) FROM (SELECT ${roleCase} AS role ${base}) t`,
        [...roleParams, ...whereParams]
      );

      const users = await oxmysql.rawExecute<AccessTableUser[]>(
        `SELECT u.ssn AS stateId, ${ownerName('u')} AS name, ${roleCase} AS role ${base}
         ORDER BY u.job_grade DESC LIMIT 12 OFFSET ?`,
        [...roleParams, ...whereParams, offset]
      );

      return {
        numberOfPages: Math.ceil((count || 0) / 12) || 1,
        users: users || [],
      };
    }

    const searchStr = wildcard ? `AND ${ownerName('c')} LIKE ?` : '';
    const queryParams: any[] = [account.id];
    if (wildcard) queryParams.push(wildcard);

    const usersCount = await oxmysql.scalar<number>(
      `SELECT COUNT(*) FROM ox_banking_access a LEFT JOIN users c ON c.ssn = a.ssn WHERE a.accountId = ? ${searchStr}`,
      queryParams
    );

    const users = usersCount
      ? await oxmysql.rawExecute<AccessTableUser[]>(
          `
          SELECT a.ssn AS stateId, a.role, COALESCE(${ownerName('c')}, a.ssn) AS name
          FROM ox_banking_access a
          LEFT JOIN users c ON c.ssn = a.ssn
          WHERE a.accountId = ? ${searchStr}
          ORDER BY FIELD(a.role, 'owner', 'manager', 'contributor', 'viewer')
          LIMIT 12
          OFFSET ?
          `,
          [...queryParams, offset]
        )
      : [];

    return {
      numberOfPages: Math.ceil(usersCount / 12) || 1,
      users,
    };
  }
);

onClientCallback(
  'ox_banking:addUserToAccount',
  async (playerId, { accountId, stateId, role }: { accountId: number; stateId: string; role: AccountRole }) => {
    const account = await getAccount(accountId);
    if (!account || !(await playerHasPermission(playerId, account, 'addUser'))) return { success: false, message: 'no_permission' };

    stateId = String(stateId ?? '').trim();

    if (!isValidRole(role)) return { success: false, message: 'invalid_input' };
    if (await getCharacterRole(account, stateId)) return { success: false, message: 'invalid_input' };

    return await setCharacterRole(account, stateId, role);
  }
);

onClientCallback(
  'ox_banking:manageUser',
  async (
    playerId,
    { accountId, targetStateId, values }: { accountId: number; targetStateId: string; values: { role: AccountRole } }
  ) => {
    const account = await getAccount(accountId);
    if (!account || !(await playerHasPermission(playerId, account, 'manageUser'))) return false;

    return await setCharacterRole(account, targetStateId, values?.role);
  }
);

onClientCallback(
  'ox_banking:removeUser',
  async (playerId, { targetStateId, accountId }: { targetStateId: string; accountId: number }) => {
    const account = await getAccount(accountId);
    if (!account || !(await playerHasPermission(playerId, account, 'removeUser'))) return false;

    return await setCharacterRole(account, targetStateId, null);
  }
);

onClientCallback(
  'ox_banking:transferOwnership',
  async (
    playerId,
    { targetStateId, accountId }: { targetStateId: string; accountId: number }
  ): Promise<{ success: boolean; message?: string }> => {
    const account = await getAccount(accountId);
    const character = await playerHasPermission(playerId, account, 'transferOwnership');

    if (!account || !character) return { success: false, message: 'no_permission' };
    if (account.isDefault || account.type === 'group') return { success: false, message: 'invalid_input' };

    targetStateId = String(targetStateId ?? '').trim();

    if (!(await oxmysql.scalar('SELECT 1 FROM `users` WHERE `ssn` = ?', [targetStateId])))
      return { success: false, message: 'state_id_not_exists' };

    if (account.owner === targetStateId) return { success: false, message: 'invalid_input' };

    await oxmysql.rawExecute(
      "INSERT INTO `ox_banking_access` (`accountId`, `ssn`, `role`) VALUES (?, ?, 'owner') ON DUPLICATE KEY UPDATE `role` = 'owner'",
      [account.id, targetStateId]
    );

    await oxmysql.update('UPDATE `ox_banking_accounts` SET `owner` = ? WHERE `id` = ?', [targetStateId, account.id]);

    await oxmysql.rawExecute(
      "INSERT INTO `ox_banking_access` (`accountId`, `ssn`, `role`) VALUES (?, ?, 'manager') ON DUPLICATE KEY UPDATE `role` = 'manager'",
      [account.id, character.ssn]
    );

    return { success: true };
  }
);

onClientCallback(
  'ox_banking:renameAccount',
  async (playerId, { accountId, name }: { accountId: number; name: string }) => {
    const account = await getAccount(accountId);
    if (!account || !(await playerHasPermission(playerId, account, 'manageAccount'))) return;
    if (typeof name !== 'string' || !name.trim()) return;

    await oxmysql.update('UPDATE `ox_banking_accounts` SET `label` = ? WHERE `id` = ?', [
      name.trim().substring(0, 50),
      account.id,
    ]);

    return true;
  }
);

onClientCallback('ox_banking:convertAccountToShared', async (playerId, { accountId }: { accountId: number }) => {
  const character = await getCharacter(playerId);
  if (!character) return;

  const account = await getAccount(accountId);

  // The default account is the ESX bank account and stays personal.
  if (!account || account.isDefault || account.type !== 'personal' || account.owner !== character.ssn) return;

  await oxmysql.update("UPDATE `ox_banking_accounts` SET `type` = 'shared' WHERE `id` = ?", [account.id]);

  return { success: true };
});

/* -------------------------------------------------------------------------- */
/*                                    Logs                                    */
/* -------------------------------------------------------------------------- */

onClientCallback(
  'ox_banking:getLogs',
  async (playerId, { accountId, filters }: { accountId: number; filters: LogsFilters }) => {
    const account = await getAccount(accountId);
    if (!account || !(await playerHasPermission(playerId, account, 'viewHistory'))) return;

    accountId = account.id;

    const search = likeSearch(filters.search);

    let dateSearchString = '';
    const queryParams: any[] = [accountId, accountId, accountId, accountId, accountId, accountId, accountId, accountId];

    let typeQueryString = ``;
    let queryWhere = `WHERE (at.fromId = ? OR at.toId = ?)`;

    if (search) {
      queryWhere += ` AND (${ownerName('c')} LIKE ? OR at.message LIKE ?) `;
      queryParams.push(search, search);
    }

    if (filters.type && filters.type !== 'combined') {
      typeQueryString += filters.type === 'outbound' ? 'AND (at.fromId = ?)' : 'AND (at.toId = ?)';
      queryParams.push(accountId);
    }

    if (filters.date) {
      const date = getFormattedDates(filters.date);

      dateSearchString = `AND (DATE(at.date) BETWEEN ? AND ?)`;
      queryParams.push(date.from, date.to);
    }

    queryWhere += `${typeQueryString} ${dateSearchString}`;

    const joins = `
      LEFT JOIN users c ON c.ssn = at.actorId
      LEFT JOIN ox_banking_accounts ta ON ta.id = at.toId
      LEFT JOIN ox_banking_accounts fa ON fa.id = at.fromId
      LEFT JOIN users ct ON (ta.owner IS NOT NULL AND at.fromId = ? AND ct.ssn = ta.owner)
      LEFT JOIN users cf ON (fa.owner IS NOT NULL AND at.toId = ? AND cf.ssn = fa.owner)
      LEFT JOIN jobs ogt ON (ta.owner IS NULL AND at.fromId = ? AND ogt.name = ta.group)
      LEFT JOIN jobs ogf ON (fa.owner IS NULL AND at.toId = ? AND ogf.name = fa.group)
    `;

    const countQueryParams = [...queryParams].slice(2, queryParams.length);

    queryParams.push(Math.max(0, Number(filters.page) || 0) * 6);

    const queryData = await oxmysql
      .rawExecute<RawLogItem[]>(
        `
          SELECT
            at.id,
            at.fromId,
            at.toId,
            at.message,
            at.amount,
            CONCAT(fa.id, ' - ', COALESCE(${ownerName('cf')}, ogf.label, fa.label)) AS fromAccountLabel,
            CONCAT(ta.id, ' - ', COALESCE(${ownerName('ct')}, ogt.label, ta.label)) AS toAccountLabel,
            UNIX_TIMESTAMP(at.date) AS date,
            ${ownerName('c')} AS name,
            CASE
              WHEN at.toId = ? THEN 'inbound'
              ELSE 'outbound'
            END AS 'type',
            CASE
              WHEN at.toId = ? THEN at.toBalance
              ELSE at.fromBalance
            END AS newBalance
          FROM ox_banking_transactions at
          ${joins}
          ${queryWhere}
          ORDER BY at.id DESC
          LIMIT 6
          OFFSET ?
        `,
        queryParams
      )
      .catch((e) => console.log(e));

    const totalLogsCount = await oxmysql
      .scalar<number>(
        `
          SELECT COUNT(*)
          FROM ox_banking_transactions at
          ${joins}
          ${queryWhere}
        `,
        countQueryParams
      )
      .catch((e) => console.log(e));

    return {
      numberOfPages: Math.ceil((totalLogsCount || 0) / 6),
      logs: queryData || [],
    };
  }
);

/* -------------------------------------------------------------------------- */
/*                                  Invoices                                  */
/* -------------------------------------------------------------------------- */

onClientCallback(
  'ox_banking:getInvoices',
  async (playerId, { accountId, filters }: { accountId: number; filters: InvoicesFilters }) => {
    const account = await getAccount(accountId);
    if (!account || !(await playerHasPermission(playerId, account, 'payInvoice'))) return;

    accountId = account.id;

    const search = likeSearch(filters.search);
    const queryParams: any[] = [];

    let dateSearchString = '';
    let columnSearchString = '';
    let typeSearchString = '';
    let query = '';
    let queryJoins = '';

    switch (filters.type) {
      case 'unpaid':
        typeSearchString = '(ai.toAccount = ? AND ai.paidAt IS NULL)';
        queryParams.push(accountId);

        if (search) {
          columnSearchString = 'AND (a.label LIKE ? OR ai.message LIKE ?)';
          queryParams.push(search, search);
        }

        queryJoins = `
          LEFT JOIN ox_banking_accounts a ON ai.fromAccount = a.id
          LEFT JOIN users c ON ai.actorId = c.ssn
          LEFT JOIN users co ON (a.owner IS NOT NULL AND co.ssn = a.owner)
          LEFT JOIN jobs g ON (a.owner IS NULL AND g.name = a.group)
        `;

        query = `
          SELECT
            ai.id,
            ${ownerName('c')} as sentBy,
            CONCAT(a.id, ' - ', COALESCE(${ownerName('co')}, g.label, a.label)) AS label,
            ai.amount,
            ai.message,
            UNIX_TIMESTAMP(ai.sentAt) AS sentAt,
            UNIX_TIMESTAMP(ai.dueDate) as dueDate,
            'unpaid' AS type
          FROM ox_banking_invoices ai
          ${queryJoins}
        `;
        break;

      case 'paid':
        typeSearchString = '(ai.toAccount = ? AND ai.paidAt IS NOT NULL)';
        queryParams.push(accountId);

        if (search) {
          columnSearchString = `AND (${ownerName('c')} LIKE ? OR ai.message LIKE ? OR a.label LIKE ?)`;
          queryParams.push(search, search, search);
        }

        queryJoins = `
          LEFT JOIN ox_banking_accounts a ON ai.fromAccount = a.id
          LEFT JOIN users c ON ai.payerId = c.ssn
          LEFT JOIN users ca ON ai.actorId = ca.ssn
          LEFT JOIN users co ON (a.owner IS NOT NULL AND co.ssn = a.owner)
          LEFT JOIN jobs g ON (a.owner IS NULL AND g.name = a.group)
        `;

        query = `
          SELECT
            ai.id,
            ${ownerName('c')} as paidBy,
            ${ownerName('ca')} as sentBy,
            CONCAT(a.id, ' - ', COALESCE(${ownerName('co')}, g.label, a.label)) AS label,
            ai.amount,
            ai.message,
            UNIX_TIMESTAMP(ai.sentAt) AS sentAt,
            UNIX_TIMESTAMP(ai.dueDate) AS dueDate,
            UNIX_TIMESTAMP(ai.paidAt) AS paidAt,
            'paid' AS type
          FROM ox_banking_invoices ai
          ${queryJoins}
        `;
        break;

      case 'sent':
      default:
        typeSearchString = '(ai.fromAccount = ?)';
        queryParams.push(accountId);

        if (search) {
          columnSearchString = `AND (${ownerName('c')} LIKE ? OR ai.message LIKE ? OR a.label LIKE ?)`;
          queryParams.push(search, search, search);
        }

        queryJoins = `
          LEFT JOIN ox_banking_accounts a ON ai.toAccount = a.id
          LEFT JOIN users c ON ai.actorId = c.ssn
          LEFT JOIN users co ON (a.owner IS NOT NULL AND co.ssn = a.owner)
          LEFT JOIN jobs g ON (a.owner IS NULL AND g.name = a.group)
        `;

        query = `
          SELECT
            ai.id,
            ${ownerName('c')} as sentBy,
            CONCAT(a.id, ' - ', COALESCE(${ownerName('co')}, g.label, a.label)) AS label,
            ai.amount,
            ai.message,
            UNIX_TIMESTAMP(ai.sentAt) AS sentAt,
            UNIX_TIMESTAMP(ai.dueDate) AS dueDate,
            CASE
              WHEN ai.payerId IS NOT NULL THEN 'paid'
              WHEN NOW() > ai.dueDate THEN 'overdue'
              ELSE 'sent'
            END AS status,
            'sent' AS type
          FROM ox_banking_invoices ai
          ${queryJoins}
        `;
        break;
    }

    if (filters.date) {
      const date = getFormattedDates(filters.date);
      const dateCol = filters.type === 'unpaid' ? 'ai.dueDate' : filters.type === 'paid' ? 'ai.paidAt' : 'ai.sentAt';

      dateSearchString = `AND (DATE(${dateCol}) BETWEEN ? AND ?)`;
      queryParams.push(date.from, date.to);
    }

    const whereStatement = `WHERE ${typeSearchString} ${columnSearchString} ${dateSearchString}`;

    const result = await oxmysql
      .rawExecute(`${query} ${whereStatement} ORDER BY ai.id DESC LIMIT 6 OFFSET ?`, [
        ...queryParams,
        Math.max(0, Number(filters.page) || 0) * 6,
      ])
      .catch((e) => console.log(e));

    const totalInvoices = await oxmysql
      .scalar<number>(`SELECT COUNT(*) FROM ox_banking_invoices ai ${queryJoins} ${whereStatement}`, queryParams)
      .catch((e) => console.log(e));

    return {
      invoices: result || [],
      numberOfPages: Math.ceil((totalInvoices || 0) / 6),
    };
  }
);

onClientCallback('ox_banking:payInvoice', async (playerId, data: { invoiceId: number }) => {
  await ready;
  return await payInvoice(playerId, data?.invoiceId);
});

/* -------------------------------------------------------------------------- */
/*                                   Client                                   */
/* -------------------------------------------------------------------------- */

onClientCallback('ox_banking:getCash', async (playerId) => {
  return await Esx.getCash(playerId);
});

/* -------------------------------------------------------------------------- */
/*                         Exports for other resources                        */
/* -------------------------------------------------------------------------- */

/** Default account id of a player (server id) or character (SSN). */
exports('GetCharacterAccountId', async (target: number | string) => {
  await ready;

  const ssn = typeof target === 'number' ? (await Esx.getCharacter(target))?.ssn : target;
  if (!ssn) return null;

  return (await ensureDefaultAccount(ssn))?.id ?? null;
});

/** Account id of a job's group (society) account. */
exports('GetGroupAccountId', async (group: string) => {
  await ready;
  return (await oxmysql.scalar<number>("SELECT `id` FROM `ox_banking_accounts` WHERE `group` = ? AND `type` = 'group'", [group])) ?? null;
});

exports('GetAccountBalance', async (accountId: number) => {
  await ready;

  const account = await getAccount(accountId);
  return account ? await getBalance(account) : null;
});

/**
 * Sends an invoice. `toAccount` pays `fromAccount` once the invoice is paid in the bank.
 * dueDate: anything `new Date()` accepts.
 */
exports(
  'CreateInvoice',
  async (data: { fromAccount: number; toAccount: number; amount: number; message?: string; dueDate: string; actorId?: string }) => {
    await ready;
    return await createInvoice(data);
  }
);

/* -------------------------------------------------------------------------- */
/*                                   Helpers                                  */
/* -------------------------------------------------------------------------- */

function getFormattedDates(date: DateRange) {
  const rawDates = {
    from: new Date(date.from),
    to: new Date(date.to ?? date.from),
  };

  const pad = (n: number) => String(n).padStart(2, '0');
  const format = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;

  return {
    from: format(rawDates.from),
    to: format(rawDates.to),
  };
}

/** Builds a LIKE pattern from user input, or null when there is nothing to search for. */
function likeSearch(search?: string) {
  if (typeof search !== 'string') return null;

  const cleaned = search.trim().replace(/[%_\\]/g, '');

  return cleaned ? `%${cleaned}%` : null;
}
