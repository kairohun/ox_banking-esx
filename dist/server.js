var __create = Object.create;
var __defProp = Object.defineProperty;
var __getOwnPropDesc = Object.getOwnPropertyDescriptor;
var __getOwnPropNames = Object.getOwnPropertyNames;
var __getProtoOf = Object.getPrototypeOf;
var __hasOwnProp = Object.prototype.hasOwnProperty;
var __name = (target, value) => __defProp(target, "name", { value, configurable: true });
var __commonJS = (cb, mod) => function __require() {
  return mod || (0, cb[__getOwnPropNames(cb)[0]])((mod = { exports: {} }).exports, mod), mod.exports;
};
var __copyProps = (to, from, except, desc) => {
  if (from && typeof from === "object" || typeof from === "function") {
    for (let key of __getOwnPropNames(from))
      if (!__hasOwnProp.call(to, key) && key !== except)
        __defProp(to, key, { get: () => from[key], enumerable: !(desc = __getOwnPropDesc(from, key)) || desc.enumerable });
  }
  return to;
};
var __toESM = (mod, isNodeMode, target) => (target = mod != null ? __create(__getProtoOf(mod)) : {}, __copyProps(
  // If the importer is in node compatibility mode or this is not an ESM
  // file that has been converted to a CommonJS file using a Babel-
  // compatible transform (i.e. "__esModule" has not been set), then set
  // "default" to the CommonJS "module.exports" for node compatibility.
  isNodeMode || !mod || !mod.__esModule ? __defProp(target, "default", { value: mod, enumerable: true }) : target,
  mod
));

// node_modules/@overextended/oxmysql/MySQL.js
var require_MySQL = __commonJS({
  "node_modules/@overextended/oxmysql/MySQL.js"(exports2) {
    "use strict";
    Object.defineProperty(exports2, "__esModule", { value: true });
    exports2.oxmysql = void 0;
    var QueryStore = [];
    function assert(condition, message) {
      if (!condition)
        throw new TypeError(message);
    }
    __name(assert, "assert");
    var safeArgs = /* @__PURE__ */ __name((query, params, cb, transaction) => {
      if (typeof query === "number") {
        query = QueryStore[query];
        assert(typeof query === "string", "First argument received invalid query store reference");
      }
      if (transaction) {
        assert(typeof query === "object", `First argument expected object, recieved ${typeof query}`);
      } else {
        assert(typeof query === "string", `First argument expected string, received ${typeof query}`);
      }
      if (params) {
        const paramType = typeof params;
        assert(paramType === "object" || paramType === "function", `Second argument expected object or function, received ${paramType}`);
        if (!cb && paramType === "function") {
          cb = params;
          params = void 0;
        }
      }
      if (cb !== void 0)
        assert(typeof cb === "function", `Third argument expected function, received ${typeof cb}`);
      return [query, params, cb];
    }, "safeArgs");
    var exp = global.exports.oxmysql;
    var currentResourceName = GetCurrentResourceName();
    function execute(method, query, params) {
      return new Promise((resolve, reject) => {
        exp[method](query, params, (result, error) => {
          if (error)
            return reject(error);
          resolve(result);
        }, currentResourceName, true);
      });
    }
    __name(execute, "execute");
    exports2.oxmysql = {
      store(query) {
        assert(typeof query !== "string", `Query expects a string, received ${typeof query}`);
        return QueryStore.push(query);
      },
      ready(callback) {
        setImmediate(async () => {
          while (GetResourceState("oxmysql") !== "started")
            await new Promise((resolve) => setTimeout(resolve, 50, null));
          callback();
        });
      },
      async query(query, params, cb) {
        [query, params, cb] = safeArgs(query, params, cb);
        const result = await execute("query", query, params);
        return cb ? cb(result) : result;
      },
      async single(query, params, cb) {
        [query, params, cb] = safeArgs(query, params, cb);
        const result = await execute("single", query, params);
        return cb ? cb(result) : result;
      },
      async scalar(query, params, cb) {
        [query, params, cb] = safeArgs(query, params, cb);
        const result = await execute("scalar", query, params);
        return cb ? cb(result) : result;
      },
      async update(query, params, cb) {
        [query, params, cb] = safeArgs(query, params, cb);
        const result = await execute("update", query, params);
        return cb ? cb(result) : result;
      },
      async insert(query, params, cb) {
        [query, params, cb] = safeArgs(query, params, cb);
        const result = await execute("insert", query, params);
        return cb ? cb(result) : result;
      },
      async prepare(query, params, cb) {
        [query, params, cb] = safeArgs(query, params, cb);
        const result = await execute("prepare", query, params);
        return cb ? cb(result) : result;
      },
      async rawExecute(query, params, cb) {
        [query, params, cb] = safeArgs(query, params, cb);
        const result = await execute("rawExecute", query, params);
        return cb ? cb(result) : result;
      },
      async transaction(query, params, cb) {
        [query, params, cb] = safeArgs(query, params, cb, true);
        const result = await execute("transaction", query, params);
        return cb ? cb(result) : result;
      },
      isReady() {
        return exp.isReady();
      },
      async awaitConnection() {
        return await exp.awaitConnection();
      },
      async startTransaction(cb) {
        return exp.startTransaction(cb, currentResourceName);
      }
    };
  }
});

// node_modules/@overextended/ox_lib/shared/resource/cache/index.js
var cacheEvents = {};
var cache = new Proxy({
  resource: GetCurrentResourceName(),
  game: GetGameName()
}, {
  get(target, key) {
    const result = key ? target[key] : target;
    if (result !== void 0)
      return result;
    cacheEvents[key] = [];
    AddEventHandler(`ox_lib:cache:${key}`, (value) => {
      const oldValue = target[key];
      const events = cacheEvents[key];
      events.forEach((cb) => cb(value, oldValue));
      target[key] = value;
    });
    target[key] = exports.ox_lib.cache(key) || false;
    return target[key];
  }
});

// node_modules/@overextended/ox_lib/server/resource/callback/index.js
var pendingCallbacks = {};
var callbackTimeout = GetConvarInt("ox:callbackTimeout", 3e5);
onNet(`__ox_cb_${cache.resource}`, (key, ...args) => {
  const resolve = pendingCallbacks[key];
  if (!resolve)
    return;
  delete pendingCallbacks[key];
  resolve(...args);
});
function onClientCallback(eventName, cb) {
  exports.ox_lib.setValidCallback(eventName, true);
  onNet(`__ox_cb_${eventName}`, async (resource, key, ...args) => {
    const src = source;
    let response;
    try {
      response = await cb(src, ...args);
    } catch (e) {
      console.error(`an error occurred while handling callback event ${eventName}`);
      console.log(`^3${e.stack}^0`);
    }
    emitNet(`__ox_cb_${resource}`, src, key, response);
  });
}
__name(onClientCallback, "onClientCallback");

// src/server/index.ts
var import_oxmysql2 = __toESM(require_MySQL(), 1);

// src/common/index.ts
function LoadFile(path) {
  return LoadResourceFile(cache.resource, path);
}
__name(LoadFile, "LoadFile");
function LoadJsonFile(path) {
  return JSON.parse(LoadFile(path));
}
__name(LoadJsonFile, "LoadJsonFile");
var Config = LoadJsonFile("data/config.json");

// src/server/esx.ts
var resourceName = GetCurrentResourceName();
var bridge = /* @__PURE__ */ __name(() => exports[resourceName], "bridge");
var Esx = {
  async getCharacter(source2) {
    return await bridge().esx_getCharacter(source2) || void 0;
  },
  async getSourceFromSsn(ssn) {
    return await bridge().esx_getSourceFromSsn(ssn) || void 0;
  },
  async getCash(source2) {
    return await bridge().esx_getCash(source2) || 0;
  },
  async removeCash(source2, amount) {
    return !!await bridge().esx_removeCash(source2, amount);
  },
  async addCash(source2, amount) {
    return !!await bridge().esx_addCash(source2, amount);
  },
  async getBank(ssn) {
    const balance = await bridge().esx_getBank(ssn);
    return typeof balance === "number" ? balance : null;
  },
  async addBank(ssn, amount, reason) {
    return !!await bridge().esx_addBank(ssn, amount, reason);
  },
  async removeBank(ssn, amount, reason) {
    return !!await bridge().esx_removeBank(ssn, amount, reason);
  },
  async getSociety(group) {
    const balance = await bridge().esx_getSociety(group);
    return typeof balance === "number" ? balance : null;
  },
  async addSociety(group, amount) {
    return !!await bridge().esx_addSociety(group, amount);
  },
  async removeSociety(group, amount) {
    return !!await bridge().esx_removeSociety(group, amount);
  },
  async getSocietyJobs() {
    return await bridge().esx_getSocietyJobs() || [];
  }
};

// src/server/accounts.ts
var import_oxmysql = __toESM(require_MySQL(), 1);
var ACCOUNT_ROLES = ["viewer", "contributor", "manager", "owner"];
var Roles = Config.Roles;
var GroupAccountRoles = Config.GroupAccountRoles;
function isValidRole(role) {
  return typeof role === "string" && ACCOUNT_ROLES.includes(role);
}
__name(isValidRole, "isValidRole");
function isValidAmount(amount) {
  return typeof amount === "number" && Number.isInteger(amount) && amount > 0 && amount <= 2147483647;
}
__name(isValidAmount, "isValidAmount");
function roleHasPermission(role, permission) {
  var _a;
  if (!role) return false;
  return !!((_a = Roles[role]) == null ? void 0 : _a[permission]);
}
__name(roleHasPermission, "roleHasPermission");
function getGroupRole(group, grade, gradeName) {
  const roles = GroupAccountRoles[group] ?? GroupAccountRoles.default ?? {};
  const role = gradeName && roles[gradeName] || grade !== void 0 && roles[String(grade)] || null;
  return isValidRole(role) ? role : null;
}
__name(getGroupRole, "getGroupRole");
function getGroupRoleEntries(group) {
  const roles = GroupAccountRoles[group] ?? GroupAccountRoles.default ?? {};
  return Object.entries(roles).filter(([, role]) => isValidRole(role));
}
__name(getGroupRoleEntries, "getGroupRoleEntries");
async function createSchema() {
  await import_oxmysql.oxmysql.rawExecute(`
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
  await import_oxmysql.oxmysql.rawExecute(`
    CREATE TABLE IF NOT EXISTS \`ox_banking_access\` (
      \`accountId\` INT UNSIGNED NOT NULL,
      \`ssn\` VARCHAR(11) NOT NULL,
      \`role\` ENUM('viewer', 'contributor', 'manager', 'owner') NOT NULL DEFAULT 'viewer',
      PRIMARY KEY (\`accountId\`, \`ssn\`),
      KEY \`ssn\` (\`ssn\`),
      CONSTRAINT \`ox_banking_access_account_fk\` FOREIGN KEY (\`accountId\`) REFERENCES \`ox_banking_accounts\` (\`id\`) ON UPDATE CASCADE ON DELETE CASCADE
    )
  `);
  await import_oxmysql.oxmysql.rawExecute(`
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
  await import_oxmysql.oxmysql.rawExecute(`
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
__name(createSchema, "createSchema");
async function syncGroupAccounts() {
  const jobs = await Esx.getSocietyJobs();
  for (const job of jobs) {
    await import_oxmysql.oxmysql.rawExecute(
      "INSERT INTO `ox_banking_accounts` (`label`, `group`, `type`) VALUES (?, ?, 'group') ON DUPLICATE KEY UPDATE `label` = VALUES(`label`)",
      [job.label || job.name, job.name]
    );
  }
}
__name(syncGroupAccounts, "syncGroupAccounts");
async function getAccount(accountId) {
  if (!Number.isInteger(accountId)) return null;
  const row = await import_oxmysql.oxmysql.single("SELECT * FROM `ox_banking_accounts` WHERE `id` = ?", [accountId]);
  return row && row.type !== "inactive" ? row : null;
}
__name(getAccount, "getAccount");
async function getDefaultAccount(ssn) {
  return await import_oxmysql.oxmysql.single(
    "SELECT * FROM `ox_banking_accounts` WHERE `owner` = ? AND `isDefault` = 1 AND `type` != 'inactive' LIMIT 1",
    [ssn]
  ) || null;
}
__name(getDefaultAccount, "getDefaultAccount");
async function characterExists(ssn) {
  if (typeof ssn !== "string" || !ssn) return false;
  return !!await import_oxmysql.oxmysql.scalar("SELECT 1 FROM `users` WHERE `ssn` = ? LIMIT 1", [ssn]);
}
__name(characterExists, "characterExists");
async function ensureDefaultAccount(ssn) {
  if (!ssn) return null;
  const existing = await getDefaultAccount(ssn);
  if (existing) return existing;
  const id = await import_oxmysql.oxmysql.insert(
    "INSERT INTO `ox_banking_accounts` (`label`, `owner`, `isDefault`, `type`) VALUES (?, ?, 1, 'personal')",
    [Config.DefaultAccountLabel || "Personal", ssn]
  );
  if (!id) return null;
  await import_oxmysql.oxmysql.rawExecute(
    "INSERT IGNORE INTO `ox_banking_access` (`accountId`, `ssn`, `role`) VALUES (?, ?, 'owner')",
    [id, ssn]
  );
  return getAccount(id);
}
__name(ensureDefaultAccount, "ensureDefaultAccount");
async function createAccount(ssn, label, shared) {
  if (typeof label !== "string" || !label.trim()) return null;
  const id = await import_oxmysql.oxmysql.insert("INSERT INTO `ox_banking_accounts` (`label`, `owner`, `type`) VALUES (?, ?, ?)", [
    label.trim().substring(0, 50),
    ssn,
    shared ? "shared" : "personal"
  ]);
  if (!id) return null;
  await import_oxmysql.oxmysql.rawExecute(
    "INSERT INTO `ox_banking_access` (`accountId`, `ssn`, `role`) VALUES (?, ?, 'owner')",
    [id, ssn]
  );
  return id;
}
__name(createAccount, "createAccount");
async function getBalance(account) {
  if (account.type === "group" && account.group) return await Esx.getSociety(account.group) ?? 0;
  if (account.isDefault && account.owner) return await Esx.getBank(account.owner) ?? 0;
  return await import_oxmysql.oxmysql.scalar("SELECT `balance` FROM `ox_banking_accounts` WHERE `id` = ?", [account.id]) ?? 0;
}
__name(getBalance, "getBalance");
async function addBalance(account, amount, reason) {
  if (account.type === "group" && account.group) return Esx.addSociety(account.group, amount);
  if (account.isDefault && account.owner) return Esx.addBank(account.owner, amount, reason);
  const affected = await import_oxmysql.oxmysql.update("UPDATE `ox_banking_accounts` SET `balance` = `balance` + ? WHERE `id` = ?", [
    amount,
    account.id
  ]);
  return affected === 1;
}
__name(addBalance, "addBalance");
async function removeBalance(account, amount, reason) {
  if (account.type === "group" && account.group) return Esx.removeSociety(account.group, amount);
  if (account.isDefault && account.owner) return Esx.removeBank(account.owner, amount, reason);
  const affected = await import_oxmysql.oxmysql.update(
    "UPDATE `ox_banking_accounts` SET `balance` = `balance` - ? WHERE `id` = ? AND `balance` >= ?",
    [amount, account.id, amount]
  );
  return affected === 1;
}
__name(removeBalance, "removeBalance");
async function logTransaction(data) {
  var _a, _b;
  const fromBalance = data.from ? await getBalance(data.from) : null;
  const toBalance = data.to ? await getBalance(data.to) : null;
  await import_oxmysql.oxmysql.insert(
    "INSERT INTO `ox_banking_transactions` (`actorId`, `fromId`, `toId`, `amount`, `message`, `note`, `fromBalance`, `toBalance`) VALUES (?, ?, ?, ?, ?, ?, ?, ?)",
    [
      data.actorId ?? null,
      ((_a = data.from) == null ? void 0 : _a.id) ?? null,
      ((_b = data.to) == null ? void 0 : _b.id) ?? null,
      data.amount,
      data.message ?? null,
      data.note ?? null,
      fromBalance,
      toBalance
    ]
  );
}
__name(logTransaction, "logTransaction");
async function getCharacterRole(account, ssn, character) {
  if (account.type === "group") {
    if (character && character.ssn === ssn) {
      return character.job === account.group ? getGroupRole(account.group, character.grade, character.gradeName) : null;
    }
    const row = await import_oxmysql.oxmysql.single(
      "SELECT u.job, u.job_grade AS grade, g.name AS gradeName FROM `users` u LEFT JOIN `job_grades` g ON g.job_name = u.job AND g.grade = u.job_grade WHERE u.ssn = ?",
      [ssn]
    );
    return row && row.job === account.group ? getGroupRole(account.group, row.grade, row.gradeName) : null;
  }
  if (account.owner === ssn) return "owner";
  const role = await import_oxmysql.oxmysql.scalar(
    "SELECT `role` FROM `ox_banking_access` WHERE `accountId` = ? AND `ssn` = ?",
    [account.id, ssn]
  );
  return isValidRole(role) ? role : null;
}
__name(getCharacterRole, "getCharacterRole");
async function playerHasPermission(playerId, account, permission) {
  if (!account) return false;
  const character = await Esx.getCharacter(playerId);
  if (!character) return false;
  const role = await getCharacterRole(account, character.ssn, character);
  return roleHasPermission(role, permission) ? character : false;
}
__name(playerHasPermission, "playerHasPermission");
async function setCharacterRole(account, ssn, role) {
  if (account.type === "group" || account.type === "inactive") return { success: false, message: "invalid_input" };
  if (account.owner === ssn) return { success: false, message: "invalid_input" };
  if (!await characterExists(ssn)) return { success: false, message: "state_id_not_exists" };
  if (!role) {
    await import_oxmysql.oxmysql.rawExecute("DELETE FROM `ox_banking_access` WHERE `accountId` = ? AND `ssn` = ?", [account.id, ssn]);
    return { success: true };
  }
  if (!isValidRole(role) || role === "owner") return { success: false, message: "invalid_input" };
  await import_oxmysql.oxmysql.rawExecute(
    "INSERT INTO `ox_banking_access` (`accountId`, `ssn`, `role`) VALUES (?, ?, ?) ON DUPLICATE KEY UPDATE `role` = VALUES(`role`)",
    [account.id, ssn, role]
  );
  return { success: true };
}
__name(setCharacterRole, "setCharacterRole");
async function depositMoney(playerId, accountId, amount) {
  if (!isValidAmount(amount)) return { success: false, message: "amount_greater_than_zero" };
  const account = await getAccount(accountId);
  const character = await playerHasPermission(playerId, account, "deposit");
  if (!account || !character) return { success: false, message: "no_permission" };
  if (await Esx.getCash(playerId) < amount) return { success: false, message: "amount_greater_than_cash" };
  if (!await Esx.removeCash(playerId, amount)) return { success: false, message: "amount_greater_than_cash" };
  if (!await addBalance(account, amount, "ox_banking deposit")) {
    await Esx.addCash(playerId, amount);
    return { success: false, message: "something_went_wrong" };
  }
  await logTransaction({ actorId: character.ssn, to: account, amount, message: "Deposit" });
  return { success: true };
}
__name(depositMoney, "depositMoney");
async function withdrawMoney(playerId, accountId, amount) {
  if (!isValidAmount(amount)) return { success: false, message: "amount_greater_than_zero" };
  const account = await getAccount(accountId);
  const character = await playerHasPermission(playerId, account, "withdraw");
  if (!account || !character) return { success: false, message: "no_permission" };
  if (!await removeBalance(account, amount, "ox_banking withdraw"))
    return { success: false, message: "insufficient_funds" };
  if (!await Esx.addCash(playerId, amount)) {
    await addBalance(account, amount, "ox_banking refund");
    return { success: false, message: "something_went_wrong" };
  }
  await logTransaction({ actorId: character.ssn, from: account, amount, message: "Withdraw" });
  return { success: true };
}
__name(withdrawMoney, "withdrawMoney");
async function transferBalance(data) {
  const { from, to, amount } = data;
  if (!isValidAmount(amount)) return { success: false, message: "amount_greater_than_zero" };
  if (from.id === to.id) return { success: false, message: "same_account_transfer" };
  if (!await removeBalance(from, amount, "ox_banking transfer")) return { success: false, message: "insufficient_funds" };
  if (!await addBalance(to, amount, "ox_banking transfer")) {
    await addBalance(from, amount, "ox_banking refund");
    return { success: false, message: "something_went_wrong" };
  }
  await logTransaction({
    actorId: data.actorId,
    from,
    to,
    amount,
    message: data.message ?? "Transfer",
    note: data.note
  });
  return { success: true };
}
__name(transferBalance, "transferBalance");
async function createInvoice(data) {
  if (!isValidAmount(data.amount)) return { success: false, message: "invalid_input" };
  const from = await getAccount(data.fromAccount);
  const to = await getAccount(data.toAccount);
  if (!from || !to) return { success: false, message: "account_id_not_exists" };
  if (from.id === to.id) return { success: false, message: "invalid_input" };
  const dueDate = new Date(data.dueDate);
  if (Number.isNaN(dueDate.getTime())) return { success: false, message: "invalid_input" };
  const invoiceId = await import_oxmysql.oxmysql.insert(
    "INSERT INTO `ox_banking_invoices` (`actorId`, `fromAccount`, `toAccount`, `amount`, `message`, `dueDate`) VALUES (?, ?, ?, ?, ?, ?)",
    [data.actorId ?? null, from.id, to.id, data.amount, data.message ?? null, dueDate]
  );
  return invoiceId ? { success: true, invoiceId } : { success: false, message: "something_went_wrong" };
}
__name(createInvoice, "createInvoice");
async function payInvoice(playerId, invoiceId) {
  const invoice = await import_oxmysql.oxmysql.single("SELECT `id`, `fromAccount`, `toAccount`, `amount`, `paidAt` FROM `ox_banking_invoices` WHERE `id` = ?", [
    invoiceId
  ]);
  if (!invoice || invoice.paidAt) return { success: false, message: "invalid_input" };
  const payer = await getAccount(invoice.toAccount);
  const receiver = await getAccount(invoice.fromAccount);
  if (!payer || !receiver) return { success: false, message: "account_id_not_exists" };
  const character = await playerHasPermission(playerId, payer, "payInvoice");
  if (!character) return { success: false, message: "no_permission" };
  const claimed = await import_oxmysql.oxmysql.update(
    "UPDATE `ox_banking_invoices` SET `payerId` = ?, `paidAt` = NOW() WHERE `id` = ? AND `paidAt` IS NULL",
    [character.ssn, invoice.id]
  );
  if (claimed !== 1) return { success: false, message: "invalid_input" };
  const result = await transferBalance({
    from: payer,
    to: receiver,
    amount: invoice.amount,
    actorId: character.ssn,
    message: `Invoice #${invoice.id}`
  });
  if (!result.success) {
    await import_oxmysql.oxmysql.update("UPDATE `ox_banking_invoices` SET `payerId` = NULL, `paidAt` = NULL WHERE `id` = ?", [
      invoice.id
    ]);
  }
  return result;
}
__name(payInvoice, "payInvoice");

// src/server/index.ts
GlobalState.accountRoles = ACCOUNT_ROLES;
for (const role of ACCOUNT_ROLES) {
  const permissions = Config.Roles[role];
  const numeric = {};
  for (const [key, value] of Object.entries(permissions)) numeric[key] = value ? 1 : 0;
  GlobalState[`accountRole.${role}`] = numeric;
}
var ready = (async () => {
  try {
    await createSchema();
    await syncGroupAccounts();
  } catch (e) {
    console.error("^1[ox_banking] failed to prepare the database^0", e);
  }
})();
on("ox_banking:characterLoaded", async (_playerId, ssn) => {
  await ready;
  await ensureDefaultAccount(ssn);
});
async function getCharacter(playerId) {
  await ready;
  const character = await Esx.getCharacter(playerId);
  if (!character) return;
  await ensureDefaultAccount(character.ssn);
  return character;
}
__name(getCharacter, "getCharacter");
var OWNER_NAME = "NULLIF(TRIM(CONCAT(COALESCE(%s.firstname, ''), ' ', COALESCE(%s.lastname, ''))), '')";
var ownerName = /* @__PURE__ */ __name((alias) => OWNER_NAME.replace(/%s/g, alias), "ownerName");
onClientCallback("ox_banking:getAccounts", async (playerId) => {
  const character = await getCharacter(playerId);
  if (!character) return;
  const rows = await import_oxmysql2.oxmysql.rawExecute(
    `
    SELECT
      account.*,
      access.role,
      COALESCE(${ownerName("u")}, j.label, account.group) AS ownerName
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
      const groupAccount = await import_oxmysql2.oxmysql.single(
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
  const accounts = [];
  for (const account of rows) {
    accounts.push({
      group: account.group,
      id: account.id,
      label: account.label,
      isDefault: account.owner === character.ssn ? !!account.isDefault : false,
      balance: await getBalance(account),
      type: account.type,
      owner: account.ownerName,
      role: account.role
    });
  }
  return accounts;
});
onClientCallback("ox_banking:createAccount", async (playerId, { name, shared }) => {
  const character = await getCharacter(playerId);
  if (!character) return;
  return await createAccount(character.ssn, name, !!shared);
});
onClientCallback("ox_banking:deleteAccount", async (playerId, accountId) => {
  const account = await getAccount(accountId);
  if (!account || account.isDefault || account.type === "group") return;
  if (await getBalance(account) !== 0) return;
  if (!account || !await playerHasPermission(playerId, account, "closeAccount")) return;
  await import_oxmysql2.oxmysql.update("UPDATE `ox_banking_accounts` SET `type` = 'inactive' WHERE `id` = ?", [account.id]);
  return { success: true };
});
onClientCallback("ox_banking:depositMoney", async (playerId, { accountId, amount }) => {
  await ready;
  return await depositMoney(playerId, accountId, amount);
});
onClientCallback("ox_banking:withdrawMoney", async (playerId, { accountId, amount }) => {
  await ready;
  return await withdrawMoney(playerId, accountId, amount);
});
onClientCallback(
  "ox_banking:transferMoney",
  async (playerId, { fromAccountId, target, transferType, amount }) => {
    await ready;
    const account = await getAccount(fromAccountId);
    const character = await playerHasPermission(playerId, account, "withdraw");
    if (!account || !character) return { success: false, message: "no_permission" };
    let targetAccount = null;
    if (transferType === "account") {
      const targetId = typeof target === "string" ? Number.parseInt(target) : target;
      targetAccount = Number.isInteger(targetId) ? await getAccount(targetId) : null;
      if (!targetAccount) return { success: false, message: "account_id_not_exists" };
    } else {
      const ssn = String(target ?? "").trim();
      targetAccount = ssn ? await getDefaultAccount(ssn) : null;
      if (!targetAccount && ssn && await import_oxmysql2.oxmysql.scalar("SELECT 1 FROM `users` WHERE `ssn` = ?", [ssn]))
        targetAccount = await ensureDefaultAccount(ssn);
      if (!targetAccount) return { success: false, message: "state_id_not_exists" };
    }
    if (account.id === targetAccount.id) return { success: false, message: "same_account_transfer" };
    return await transferBalance({
      from: account,
      to: targetAccount,
      amount,
      actorId: character.ssn
    });
  }
);
onClientCallback("ox_banking:getDashboardData", async (playerId) => {
  const character = await getCharacter(playerId);
  if (!character) return;
  const account = await getDefaultAccount(character.ssn);
  if (!account) return;
  const overview = await import_oxmysql2.oxmysql.rawExecute(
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
  const transactions = await import_oxmysql2.oxmysql.rawExecute(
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
  const invoices = await import_oxmysql2.oxmysql.rawExecute(
    `
    SELECT ai.id, ai.amount, UNIX_TIMESTAMP(ai.dueDate) as dueDate, UNIX_TIMESTAMP(ai.paidAt) as paidAt,
      CONCAT(a.label, ' - ', COALESCE(${ownerName("co")}, g.label, a.group, '')) AS label,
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
    invoices
  };
});
onClientCallback(
  "ox_banking:getAccountUsers",
  async (playerId, { accountId, page, search }) => {
    const account = await getAccount(accountId);
    if (!account || !await playerHasPermission(playerId, account, "manageUser")) return;
    const wildcard = likeSearch(search);
    const offset = Math.max(0, Number(page) || 0) * 12;
    if (account.type === "group") {
      const roleEntries = getGroupRoleEntries(account.group);
      if (roleEntries.length === 0) return { numberOfPages: 1, users: [] };
      const roleCase = `CASE ${roleEntries.map(() => "WHEN g.name = ? OR u.job_grade = ? THEN ?").join(" ")} END`;
      const roleParams = roleEntries.flatMap(([grade, role]) => [grade, Number(grade), role]);
      const where = `u.job = ? ${wildcard ? `AND ${ownerName("u")} LIKE ?` : ""}`;
      const whereParams = [account.group];
      if (wildcard) whereParams.push(wildcard);
      const base = `
        FROM users u
        LEFT JOIN job_grades g ON g.job_name = u.job AND g.grade = u.job_grade
        WHERE ${where}
        HAVING role IS NOT NULL
      `;
      const count = await import_oxmysql2.oxmysql.scalar(
        `SELECT COUNT(*) FROM (SELECT ${roleCase} AS role ${base}) t`,
        [...roleParams, ...whereParams]
      );
      const users2 = await import_oxmysql2.oxmysql.rawExecute(
        `SELECT u.ssn AS stateId, ${ownerName("u")} AS name, ${roleCase} AS role ${base}
         ORDER BY u.job_grade DESC LIMIT 12 OFFSET ?`,
        [...roleParams, ...whereParams, offset]
      );
      return {
        numberOfPages: Math.ceil((count || 0) / 12) || 1,
        users: users2 || []
      };
    }
    const searchStr = wildcard ? `AND ${ownerName("c")} LIKE ?` : "";
    const queryParams = [account.id];
    if (wildcard) queryParams.push(wildcard);
    const usersCount = await import_oxmysql2.oxmysql.scalar(
      `SELECT COUNT(*) FROM ox_banking_access a LEFT JOIN users c ON c.ssn = a.ssn WHERE a.accountId = ? ${searchStr}`,
      queryParams
    );
    const users = usersCount ? await import_oxmysql2.oxmysql.rawExecute(
      `
          SELECT a.ssn AS stateId, a.role, COALESCE(${ownerName("c")}, a.ssn) AS name
          FROM ox_banking_access a
          LEFT JOIN users c ON c.ssn = a.ssn
          WHERE a.accountId = ? ${searchStr}
          ORDER BY FIELD(a.role, 'owner', 'manager', 'contributor', 'viewer')
          LIMIT 12
          OFFSET ?
          `,
      [...queryParams, offset]
    ) : [];
    return {
      numberOfPages: Math.ceil(usersCount / 12) || 1,
      users
    };
  }
);
onClientCallback(
  "ox_banking:addUserToAccount",
  async (playerId, { accountId, stateId, role }) => {
    const account = await getAccount(accountId);
    if (!account || !await playerHasPermission(playerId, account, "addUser")) return { success: false, message: "no_permission" };
    stateId = String(stateId ?? "").trim();
    if (!isValidRole(role)) return { success: false, message: "invalid_input" };
    if (await getCharacterRole(account, stateId)) return { success: false, message: "invalid_input" };
    return await setCharacterRole(account, stateId, role);
  }
);
onClientCallback(
  "ox_banking:manageUser",
  async (playerId, { accountId, targetStateId, values }) => {
    const account = await getAccount(accountId);
    if (!account || !await playerHasPermission(playerId, account, "manageUser")) return false;
    return await setCharacterRole(account, targetStateId, values == null ? void 0 : values.role);
  }
);
onClientCallback(
  "ox_banking:removeUser",
  async (playerId, { targetStateId, accountId }) => {
    const account = await getAccount(accountId);
    if (!account || !await playerHasPermission(playerId, account, "removeUser")) return false;
    return await setCharacterRole(account, targetStateId, null);
  }
);
onClientCallback(
  "ox_banking:transferOwnership",
  async (playerId, { targetStateId, accountId }) => {
    const account = await getAccount(accountId);
    const character = await playerHasPermission(playerId, account, "transferOwnership");
    if (!account || !character) return { success: false, message: "no_permission" };
    if (account.isDefault || account.type === "group") return { success: false, message: "invalid_input" };
    targetStateId = String(targetStateId ?? "").trim();
    if (!await import_oxmysql2.oxmysql.scalar("SELECT 1 FROM `users` WHERE `ssn` = ?", [targetStateId]))
      return { success: false, message: "state_id_not_exists" };
    if (account.owner === targetStateId) return { success: false, message: "invalid_input" };
    await import_oxmysql2.oxmysql.rawExecute(
      "INSERT INTO `ox_banking_access` (`accountId`, `ssn`, `role`) VALUES (?, ?, 'owner') ON DUPLICATE KEY UPDATE `role` = 'owner'",
      [account.id, targetStateId]
    );
    await import_oxmysql2.oxmysql.update("UPDATE `ox_banking_accounts` SET `owner` = ? WHERE `id` = ?", [targetStateId, account.id]);
    await import_oxmysql2.oxmysql.rawExecute(
      "INSERT INTO `ox_banking_access` (`accountId`, `ssn`, `role`) VALUES (?, ?, 'manager') ON DUPLICATE KEY UPDATE `role` = 'manager'",
      [account.id, character.ssn]
    );
    return { success: true };
  }
);
onClientCallback(
  "ox_banking:renameAccount",
  async (playerId, { accountId, name }) => {
    const account = await getAccount(accountId);
    if (!account || !await playerHasPermission(playerId, account, "manageAccount")) return;
    if (typeof name !== "string" || !name.trim()) return;
    await import_oxmysql2.oxmysql.update("UPDATE `ox_banking_accounts` SET `label` = ? WHERE `id` = ?", [
      name.trim().substring(0, 50),
      account.id
    ]);
    return true;
  }
);
onClientCallback("ox_banking:convertAccountToShared", async (playerId, { accountId }) => {
  const character = await getCharacter(playerId);
  if (!character) return;
  const account = await getAccount(accountId);
  if (!account || account.isDefault || account.type !== "personal" || account.owner !== character.ssn) return;
  await import_oxmysql2.oxmysql.update("UPDATE `ox_banking_accounts` SET `type` = 'shared' WHERE `id` = ?", [account.id]);
  return { success: true };
});
onClientCallback(
  "ox_banking:getLogs",
  async (playerId, { accountId, filters }) => {
    const account = await getAccount(accountId);
    if (!account || !await playerHasPermission(playerId, account, "viewHistory")) return;
    accountId = account.id;
    const search = likeSearch(filters.search);
    let dateSearchString = "";
    const queryParams = [accountId, accountId, accountId, accountId, accountId, accountId, accountId, accountId];
    let typeQueryString = ``;
    let queryWhere = `WHERE (at.fromId = ? OR at.toId = ?)`;
    if (search) {
      queryWhere += ` AND (${ownerName("c")} LIKE ? OR at.message LIKE ?) `;
      queryParams.push(search, search);
    }
    if (filters.type && filters.type !== "combined") {
      typeQueryString += filters.type === "outbound" ? "AND (at.fromId = ?)" : "AND (at.toId = ?)";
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
    const queryData = await import_oxmysql2.oxmysql.rawExecute(
      `
          SELECT
            at.id,
            at.fromId,
            at.toId,
            at.message,
            at.amount,
            CONCAT(fa.id, ' - ', COALESCE(${ownerName("cf")}, ogf.label, fa.label)) AS fromAccountLabel,
            CONCAT(ta.id, ' - ', COALESCE(${ownerName("ct")}, ogt.label, ta.label)) AS toAccountLabel,
            UNIX_TIMESTAMP(at.date) AS date,
            ${ownerName("c")} AS name,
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
    ).catch((e) => console.log(e));
    const totalLogsCount = await import_oxmysql2.oxmysql.scalar(
      `
          SELECT COUNT(*)
          FROM ox_banking_transactions at
          ${joins}
          ${queryWhere}
        `,
      countQueryParams
    ).catch((e) => console.log(e));
    return {
      numberOfPages: Math.ceil((totalLogsCount || 0) / 6),
      logs: queryData || []
    };
  }
);
onClientCallback(
  "ox_banking:getInvoices",
  async (playerId, { accountId, filters }) => {
    const account = await getAccount(accountId);
    if (!account || !await playerHasPermission(playerId, account, "payInvoice")) return;
    accountId = account.id;
    const search = likeSearch(filters.search);
    const queryParams = [];
    let dateSearchString = "";
    let columnSearchString = "";
    let typeSearchString = "";
    let query = "";
    let queryJoins = "";
    switch (filters.type) {
      case "unpaid":
        typeSearchString = "(ai.toAccount = ? AND ai.paidAt IS NULL)";
        queryParams.push(accountId);
        if (search) {
          columnSearchString = "AND (a.label LIKE ? OR ai.message LIKE ?)";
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
            ${ownerName("c")} as sentBy,
            CONCAT(a.id, ' - ', COALESCE(${ownerName("co")}, g.label, a.label)) AS label,
            ai.amount,
            ai.message,
            UNIX_TIMESTAMP(ai.sentAt) AS sentAt,
            UNIX_TIMESTAMP(ai.dueDate) as dueDate,
            'unpaid' AS type
          FROM ox_banking_invoices ai
          ${queryJoins}
        `;
        break;
      case "paid":
        typeSearchString = "(ai.toAccount = ? AND ai.paidAt IS NOT NULL)";
        queryParams.push(accountId);
        if (search) {
          columnSearchString = `AND (${ownerName("c")} LIKE ? OR ai.message LIKE ? OR a.label LIKE ?)`;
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
            ${ownerName("c")} as paidBy,
            ${ownerName("ca")} as sentBy,
            CONCAT(a.id, ' - ', COALESCE(${ownerName("co")}, g.label, a.label)) AS label,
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
      case "sent":
      default:
        typeSearchString = "(ai.fromAccount = ?)";
        queryParams.push(accountId);
        if (search) {
          columnSearchString = `AND (${ownerName("c")} LIKE ? OR ai.message LIKE ? OR a.label LIKE ?)`;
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
            ${ownerName("c")} as sentBy,
            CONCAT(a.id, ' - ', COALESCE(${ownerName("co")}, g.label, a.label)) AS label,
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
      const dateCol = filters.type === "unpaid" ? "ai.dueDate" : filters.type === "paid" ? "ai.paidAt" : "ai.sentAt";
      dateSearchString = `AND (DATE(${dateCol}) BETWEEN ? AND ?)`;
      queryParams.push(date.from, date.to);
    }
    const whereStatement = `WHERE ${typeSearchString} ${columnSearchString} ${dateSearchString}`;
    const result = await import_oxmysql2.oxmysql.rawExecute(`${query} ${whereStatement} ORDER BY ai.id DESC LIMIT 6 OFFSET ?`, [
      ...queryParams,
      Math.max(0, Number(filters.page) || 0) * 6
    ]).catch((e) => console.log(e));
    const totalInvoices = await import_oxmysql2.oxmysql.scalar(`SELECT COUNT(*) FROM ox_banking_invoices ai ${queryJoins} ${whereStatement}`, queryParams).catch((e) => console.log(e));
    return {
      invoices: result || [],
      numberOfPages: Math.ceil((totalInvoices || 0) / 6)
    };
  }
);
onClientCallback("ox_banking:payInvoice", async (playerId, data) => {
  await ready;
  return await payInvoice(playerId, data == null ? void 0 : data.invoiceId);
});
onClientCallback("ox_banking:getCash", async (playerId) => {
  return await Esx.getCash(playerId);
});
exports("GetCharacterAccountId", async (target) => {
  var _a, _b;
  await ready;
  const ssn = typeof target === "number" ? (_a = await Esx.getCharacter(target)) == null ? void 0 : _a.ssn : target;
  if (!ssn) return null;
  return ((_b = await ensureDefaultAccount(ssn)) == null ? void 0 : _b.id) ?? null;
});
exports("GetGroupAccountId", async (group) => {
  await ready;
  return await import_oxmysql2.oxmysql.scalar("SELECT `id` FROM `ox_banking_accounts` WHERE `group` = ? AND `type` = 'group'", [group]) ?? null;
});
exports("GetAccountBalance", async (accountId) => {
  await ready;
  const account = await getAccount(accountId);
  return account ? await getBalance(account) : null;
});
exports(
  "CreateInvoice",
  async (data) => {
    await ready;
    return await createInvoice(data);
  }
);
function getFormattedDates(date) {
  const rawDates = {
    from: new Date(date.from),
    to: new Date(date.to ?? date.from)
  };
  const pad = /* @__PURE__ */ __name((n) => String(n).padStart(2, "0"), "pad");
  const format = /* @__PURE__ */ __name((d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`, "format");
  return {
    from: format(rawDates.from),
    to: format(rawDates.to)
  };
}
__name(getFormattedDates, "getFormattedDates");
function likeSearch(search) {
  if (typeof search !== "string") return null;
  const cleaned = search.trim().replace(/[%_\\]/g, "");
  return cleaned ? `%${cleaned}%` : null;
}
__name(likeSearch, "likeSearch");
