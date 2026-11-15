const seed = require('./demoSeed');
const memory = require('./memoryRepository');

const storageKey = 'zhuhaiRentalDemoV1';
const roleKey = 'zhuhaiRentalDemoRole';
const offsetKey = 'zhuhaiRentalDemoClockOffset';
const roles = [
{
    id: 'guest',
    label: '访客浏览'
},
{
    id: 'pending',
    label: '待认证用户'
},
{
    id: 'borrower',
    label: '求租者'
}];
const usersByRole =
{
    guest: null,
    pending: 'demoPending',
    borrower: 'demoBorrower'
};

let repository;
let service;
let role = 'guest';
let offset = 0;
let sequence = 0;
let storageWarning = false;

function readStorage(key)
{
    try
    {
        return typeof wx !== 'undefined' ? wx.getStorageSync(key) : undefined;
    }
    catch (error)
    {
        return undefined;
    }
}

function saveStorage(key, value)
{
    try
    {
        if (typeof wx !== 'undefined')
        {
            wx.setStorageSync(key, value);
        }
    }
    catch (error)
    {
        if (!storageWarning && typeof wx !== 'undefined' && wx.showToast)
        {
            storageWarning = true;
            wx.showToast(
            {
                title: '本地空间不足，本次演示未能完整保存',
                icon: 'none'
            });
        }
    }
}

function now()
{
    return Date.now() + offset;
}

function createId(prefix)
{
    sequence += 1;
    return 'demo_' + prefix + '_' + now().toString(36) + '_' + sequence.toString(36);
}

function demoHash(value)
{
    let result = 2166136261;
    const text = String(value);
    for (let index = 0; index < text.length; index += 1)
    {
        result ^= text.charCodeAt(index);
        result = Math.imul(result, 16777619);
    }
    return 'demo_hash_' + (result >>> 0).toString(16);
}

function initialize()
{
    if (service)
    {
        return;
    }
    const storedRole = readStorage(roleKey);
    role = Object.prototype.hasOwnProperty.call(usersByRole, storedRole) ? storedRole : 'guest';
    offset = Number(readStorage(offsetKey)) || 0;
    const stored = readStorage(storageKey);
    const initialState = seed.migrateDemoState(stored, now());
    saveStorage(storageKey, initialState);
    saveStorage(roleKey, role);
    repository = memory.createMemoryRepository(initialState, function persist(nextState)
    {
        saveStorage(storageKey, nextState);
    });
    const createService = require('./platform/service').createService;
    service = createService(
    {
        repository: repository,
        clock: now,
        createId: createId,
        security:
        {
            hash: demoHash,
            randomToken()
            {
                return 'DEMO-' + String(Math.floor(Math.random() * 900000) + 100000);
            }
        },
        payment:
        {
            async createPayment(input)
            {
                return (
                {
                    status: 'paid',
                    transactionId: 'demo_payment_' + input.idempotencyKey,
                    amountCents: input.order.quote.payableCents,
                    simulated: true
                });
            },
            async refund(input)
            {
                return (
                {
                    status: 'succeeded',
                    transactionId: 'demo_refund_' + input.idempotencyKey,
                    amountCents: input.amountCents,
                    simulated: true
                });
            },
            async settle(input)
            {
                return (
                {
                    status: 'succeeded',
                    transactionId: 'demo_settlement_' + input.idempotencyKey,
                    amountCents: input.amountCents,
                    simulated: true
                });
            }
        },
        notifier:
        {
            async send()
            {
                return (
                {
                    status: 'notConfigured',
                    simulated: true,
                    message: '仅保留本地站内消息，未发送外部通知'
                });
            }
        },
        ownerAccess:
        {
            enabled: true,
            ownerPhoneNumber: '',
            appId: ''
        },
        capabilities:
        {
            paymentConfigured: false,
            subscriptionConfigured: false,
            serviceAccountConfigured: false,
            smsConfigured: false,
            demoPayments: true,
            identityConfigured: false
        }
    });
}

function getContext()
{
    return (
    {
        userId: usersByRole[role],
        demo: true,
        verifiedPhone: role === 'guest' ? undefined : 'DEMO-PHONE',
        openid: 'demo_' + role
    });
}

async function call(action, payload)
{
    initialize();
    if (action === 'logout')
    {
        return setRole('guest');
    }
    if (action === 'login' && role === 'guest')
    {
        role = 'pending';
        saveStorage(roleKey, role);
    }
    if (action !== 'runMaintenance')
    {
        await service.call('runMaintenance',
        {
        },
        {
            demo: true,
            internal: true
        });
    }
    const result = await service.call(action, payload ||
    {
    }, getContext());
    if (action === 'getSession' && result.user)
    {
        result.user.demoRole = role;
        result.user.phoneMasked = '本地演示号码';
    }
    return result;
}

async function setRole(nextRole)
{
    initialize();
    if (!Object.prototype.hasOwnProperty.call(usersByRole, nextRole))
    {
        throw new Error('请选择有效的演示身份');
    }
    role = nextRole;
    saveStorage(roleKey, role);
    return call('getSession',
    {
    });
}

function getRoles()
{
    return roles.map(function copyRole(entry)
    {
        return Object.assign(
        {
        }, entry);
    });
}

async function reset()
{
    role = 'guest';
    offset = 0;
    sequence = 0;
    repository = null;
    service = null;
    saveStorage(storageKey, seed.createDemoSeed(Date.now()));
    saveStorage(roleKey, 'guest');
    saveStorage(offsetKey, 0);
    return call('getSession',
    {
    });
}

async function advanceTime(hours)
{
    initialize();
    if (!Number.isFinite(hours) || hours < 0 || hours > 168)
    {
        throw new Error('演示时间仅可前进0至168小时');
    }
    offset += hours * 3600000;
    saveStorage(offsetKey, offset);
    return call('getSession',
    {
    });
}

function snapshot()
{
    initialize();
    return repository.snapshot();
}

function getCurrentTime()
{
    initialize();
    return now();
}

module.exports =
{
    call: call,
    setRole: setRole,
    getRoles: getRoles,
    reset: reset,
    advanceTime: advanceTime,
    now: getCurrentTime,
    snapshot: snapshot
};
