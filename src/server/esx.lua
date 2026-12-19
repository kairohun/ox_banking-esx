--[[
    ESX bridge for ox_banking.

    Everything that touches ESX money lives here, in Lua, so the TypeScript side only
    calls the exports below (exports.ox_banking:esx_*).

    Money model:
      - personal default account  -> the character's ESX "bank" account
      - cash                      -> the character's ESX "money" account
      - group accounts            -> esx_addonaccount shared account "society_<job>"
      - every other account       -> ox_banking_accounts.balance (handled in TypeScript)

    Characters are identified by their ESX SSN (users.ssn), which replaces ox_core's stateId.
]]

local ESX = exports.es_extended:getSharedObject()

---@type table<string, number> ssn -> player source
local onlineBySsn = {}
---@type table<number, string> player source -> ssn
local ssnBySource = {}

local function trackPlayer(source, ssn)
    if not source or not ssn then return end
    source = tonumber(source)
    onlineBySsn[ssn] = source
    ssnBySource[source] = ssn
end

local function untrackPlayer(source)
    source = tonumber(source)
    local ssn = ssnBySource[source]

    if ssn then
        onlineBySsn[ssn] = nil
        ssnBySource[source] = nil
    end
end

local function callPlayer(source, method, ...)
    return exports.es_extended:RunStaticPlayerMethod(source, method, ...)
end

AddEventHandler('esx:playerLoaded', function(playerId, xPlayer)
    local ssn = xPlayer and xPlayer.ssn

    if not ssn then
        ssn = callPlayer(playerId, 'getSSN')
    end

    trackPlayer(playerId, ssn)
    TriggerEvent('ox_banking:characterLoaded', tonumber(playerId), ssn)
end)

AddEventHandler('esx:playerDropped', untrackPlayer)
AddEventHandler('esx:playerLogout', untrackPlayer)

CreateThread(function()
    for _, playerId in ipairs(GetPlayers()) do
        playerId = tonumber(playerId)

        if ESX.IsPlayerLoaded(playerId) then
            local ssn = callPlayer(playerId, 'getSSN')
            trackPlayer(playerId, ssn)
            TriggerEvent('ox_banking:characterLoaded', playerId, ssn)
        end
    end
end)

local function sourceFromSsn(ssn)
    local source = onlineBySsn[ssn]

    if source and ESX.IsPlayerLoaded(source) then return source end

    return nil
end

local function validAmount(amount)
    return type(amount) == 'number' and amount == amount and amount > 0 and amount % 1 == 0 and amount <= 2147483647
end

---Basic character data for a player, or nil when they have no loaded character.
exports('esx_getCharacter', function(source)
    source = tonumber(source)
    if not source or not ESX.IsPlayerLoaded(source) then return end

    local ssn = ssnBySource[source] or callPlayer(source, 'getSSN')
    if not ssn then return end

    trackPlayer(source, ssn)

    local job = callPlayer(source, 'getJob') or {}

    return {
        source = source,
        ssn = ssn,
        identifier = callPlayer(source, 'getIdentifier'),
        name = callPlayer(source, 'getName'),
        job = job.name,
        grade = job.grade,
        gradeName = job.grade_name,
    }
end)

exports('esx_getSourceFromSsn', sourceFromSsn)

------------------------------------------------------------------------
-- Cash (ESX "money" account)
------------------------------------------------------------------------

exports('esx_getCash', function(source)
    local account = callPlayer(source, 'getAccount', 'money')
    return account and account.money or 0
end)

exports('esx_removeCash', function(source, amount)
    if not validAmount(amount) then return false end

    local account = callPlayer(source, 'getAccount', 'money')
    if not account or account.money < amount then return false end

    return callPlayer(source, 'removeAccountMoney', 'money', amount, 'ox_banking deposit') == true
end)

exports('esx_addCash', function(source, amount)
    if not validAmount(amount) then return false end

    return callPlayer(source, 'addAccountMoney', 'money', amount, 'ox_banking withdraw') == true
end)

------------------------------------------------------------------------
-- Bank (ESX "bank" account), works for online and offline characters
------------------------------------------------------------------------

---@return number? balance nil when the character does not exist
local function getBank(ssn)
    local source = sourceFromSsn(ssn)

    if source then
        local account = callPlayer(source, 'getAccount', 'bank')
        return account and account.money or 0
    end

    local balance = MySQL.scalar.await(
        "SELECT CAST(COALESCE(JSON_VALUE(`accounts`, '$.bank'), 0) AS DECIMAL(20,0)) FROM `users` WHERE `ssn` = ?",
        { ssn }
    )

    return balance and tonumber(balance) or nil
end

exports('esx_getBank', getBank)

exports('esx_addBank', function(ssn, amount, reason)
    if not validAmount(amount) then return false end

    local source = sourceFromSsn(ssn)

    if source then
        return callPlayer(source, 'addAccountMoney', 'bank', amount, reason or 'ox_banking') == true
    end

    local affected = MySQL.update.await(
        "UPDATE `users` SET `accounts` = JSON_SET(COALESCE(`accounts`, '{}'), '$.bank', CAST(COALESCE(JSON_VALUE(`accounts`, '$.bank'), 0) AS DECIMAL(20,0)) + ?) WHERE `ssn` = ?",
        { amount, ssn }
    )

    return affected == 1
end)

exports('esx_removeBank', function(ssn, amount, reason)
    if not validAmount(amount) then return false end

    local source = sourceFromSsn(ssn)

    if source then
        local account = callPlayer(source, 'getAccount', 'bank')
        if not account or account.money < amount then return false end

        return callPlayer(source, 'removeAccountMoney', 'bank', amount, reason or 'ox_banking') == true
    end

    local affected = MySQL.update.await(
        "UPDATE `users` SET `accounts` = JSON_SET(`accounts`, '$.bank', CAST(JSON_VALUE(`accounts`, '$.bank') AS DECIMAL(20,0)) - ?) WHERE `ssn` = ? AND CAST(COALESCE(JSON_VALUE(`accounts`, '$.bank'), 0) AS DECIMAL(20,0)) >= ?",
        { amount, ssn, amount }
    )

    return affected == 1
end)

------------------------------------------------------------------------
-- Society accounts (esx_addonaccount shared accounts)
------------------------------------------------------------------------

local function getSociety(group)
    if GetResourceState('esx_addonaccount') ~= 'started' then return end

    local p = promise.new()

    TriggerEvent('esx_addonaccount:getSharedAccount', ('society_%s'):format(group), function(account)
        p:resolve(account or false)
    end)

    return Citizen.Await(p) or nil
end

exports('esx_getSociety', function(group)
    local account = getSociety(group)
    return account and account.money or nil
end)

exports('esx_addSociety', function(group, amount)
    if not validAmount(amount) then return false end

    local account = getSociety(group)
    if not account then return false end

    return account.addMoney(amount) == true
end)

exports('esx_removeSociety', function(group, amount)
    if not validAmount(amount) then return false end

    local account = getSociety(group)
    if not account or account.money < amount then return false end

    return account.removeMoney(amount) == true
end)

---Lists the jobs that have an ESX society account: { name, label }[]
exports('esx_getSocietyJobs', function()
    return MySQL.query.await([[
        SELECT j.name, j.label
        FROM `addon_account` a
        JOIN `jobs` j ON a.name = CONCAT('society_', j.name)
        WHERE a.shared = 1
    ]]) or {}
end)
