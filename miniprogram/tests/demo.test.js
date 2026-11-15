const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const
{
    createRequire
} = require('node:module');
const api = require('../miniprogram/services/api');
const seed = require('../miniprogram/services/demoSeed');
const legacy = require('./fixtures/legacyDemoSeed');

function loadStoredDemo(storage)
{
    const filename = path.resolve(__dirname, '../miniprogram/services/demo.js');
    const context =
    {
        module:
        {
            exports:
            {
            }
        },
        require: createRequire(filename),
        wx:
        {
            getStorageSync(key)
            {
                return storage[key];
            },
            setStorageSync(key, value)
            {
                storage[key] = JSON.parse(JSON.stringify(value));
            }
        }
    };
    new vm.Script(fs.readFileSync(filename, 'utf8'),
    {
        filename
    }).runInNewContext(context);
    return context.module.exports;
}

test('默认种子仅上架已确认的两台设备及押金，不虚构主人账户验证', function verifyConfiguredCatalog()
{
    const state = seed.createDemoSeed(1000);
    assert.deepEqual(Object.keys(state.items).sort(), ['owner-canon-m50ii', 'owner-pocket4']);
    const pocket = state.items['owner-pocket4'];
    const canon = state.items['owner-canon-m50ii'];
    assert.equal(pocket.dailyRentCents, 4000);
    assert.equal(pocket.weeklyRentCents, 20000);
    assert.equal(pocket.depositCents, 4000);
    assert.equal(canon.dailyRentCents, 3000);
    assert.equal(canon.weeklyRentCents, 15000);
    assert.equal(canon.depositCents, 3000);
    assert.match(canon.accessories, /15-45/);
    assert.match(canon.accessories, /28-90/);
    for (const item of Object.values(state.items))
    {
        assert.equal(item.ownerId, 'platformOwner');
        assert.equal(item.status, 'approved');
        assert.equal(item.pricingReady, true);
        assert.equal(item.weeklyPricingMode, 'bestPrice');
        assert.match(item.images[0], /-placeholder\.png$/);
    }
    assert.equal(state.users.platformOwner.phoneVerified, false);
    assert.equal(state.users.platformOwner.verificationStatus, 'unverified');
    assert.deepEqual(state.users.platformOwner.roles, []);
    assert.equal(state.users.platformOwner.phoneMasked, '199****0000');
    assert.equal(Object.hasOwn(state.users, 'demoAdmin'), false);
    assert.equal(Object.hasOwn(state.users, 'demoOwner'), false);
});

test('本地演示不可切换为设备主人或管理员，重置后不会恢复虚构商品', async function verifyDemoAccess()
{
    await api.resetDemo();
    assert.deepEqual(api.getDemoRoles().map(function roleId(role)
    {
        return role.id;
    }), ['guest', 'pending', 'borrower']);
    const session = await api.call('getSession');
    assert.equal(session.user, null);
    assert.equal(session.demo, true);
    assert.equal(session.capabilities.paymentConfigured, false);
    const catalog = await api.call('getCatalog');
    assert.equal(catalog.items.length, 2);
    for (const item of catalog.items)
    {
        assert.equal(Object.hasOwn(item, 'dailyRentCents'), false);
        assert.equal(Object.hasOwn(item, 'weeklyRentCents'), false);
        assert.equal(Object.hasOwn(item, 'depositCents'), false);
        assert.equal(Object.hasOwn(item, 'ownerId'), false);
    }
    await assert.rejects(api.setDemoRole('admin'), /有效的演示身份/);
    await assert.rejects(api.setDemoRole('owner'), /有效的演示身份/);
    await assert.rejects(api.call('adminOverview'));
    await api.call('login',
    {
        nickname: '普通体验用户'
    });
    assert.notEqual((await api.call('getSession')).user.verificationStatus, 'approved');
    await assert.rejects(api.call('adminOverview'));
    await api.setDemoRole('borrower');
    await assert.rejects(api.call('adminOverview'));
    await assert.rejects(api.call('getItem',
    {
        itemId: 'demo-camera'
    }));
    await api.resetDemo();
    assert.equal((await api.call('getCatalog')).items.length, 2);
});

test('旧缓存撤下虚构设备并撤销管理员，保留历史订单和自行发布的设备', function verifyLegacyMigration()
{
    const state = legacy.createDemoSeed(1000);
    state.orders.existingOrder =
    {
        id: 'existingOrder',
        itemId: 'demo-camera',
        itemTitle: '原订单设备快照',
        quote:
        {
            rentCents: 10000,
            depositCents: 5000
        },
        status: 'completed'
    };
    state.items.userCreatedItem =
    {
        id: 'userCreatedItem',
        title: '自行发布的设备',
        ownerId: 'demoBorrower',
        status: 'pending'
    };
    const orderBefore = JSON.parse(JSON.stringify(state.orders));
    const migrated = seed.migrateDemoState(state, 2000);
    for (const id of Object.keys(state.items).filter(function isLegacyItem(id)
        {
            return id.startsWith('demo-');
        }))
    {
        assert.equal(migrated.items[id].status, 'paused');
        assert.equal(migrated.items[id].retiredAt, 2000);
    }
    assert.equal(state.items['demo-camera'].status, 'approved');
    assert.deepEqual(migrated.orders, orderBefore);
    assert.deepEqual(migrated.items.userCreatedItem, state.items.userCreatedItem);
    assert.deepEqual(migrated.users.demoAdmin.roles, []);
    assert.equal(migrated.users.platformOwner.phoneVerified, false);
    assert.equal(migrated.items['owner-pocket4'].status, 'approved');
    assert.equal(migrated.settings.platform.banners.length, 0);
    assert.deepEqual(seed.migrateDemoState(migrated, 3000), migrated);
});

test('初始化在原存储键迁移旧数据，旧管理员身份回退访客并写回缓存', async function verifyPersistentMigration()
{
    const storage =
    {
        zhuhaiRentalDemoV1: legacy.createDemoSeed(1000),
        zhuhaiRentalDemoRole: 'admin'
    };
    const demo = loadStoredDemo(storage);
    const snapshot = demo.snapshot();
    assert.equal(snapshot.items['demo-camera'].status, 'paused');
    assert.equal(storage.zhuhaiRentalDemoV1.items['demo-camera'].status, 'paused');
    assert.equal(storage.zhuhaiRentalDemoRole, 'guest');
    assert.deepEqual(storage.zhuhaiRentalDemoV1.users.demoAdmin.roles, []);
    assert.equal((await demo.call('getSession')).user, null);
});

test('已录入的待定押金草稿在确认配置后上架，保留设备和档期资料', function completeConfiguredDraft()
{
    const state = seed.createDemoSeed(1000);
    const item = state.items['owner-pocket4'];
    delete item.depositCents;
    item.status = 'draft';
    item.pricingReady = false;
    item.condition = '主人补充的设备状况';
    item.unavailable = ['2026-11-01'];
    const migrated = seed.migrateDemoState(state, 2000);
    assert.equal(migrated.items['owner-pocket4'].status, 'approved');
    assert.equal(migrated.items['owner-pocket4'].pricingReady, true);
    assert.equal(migrated.items['owner-pocket4'].depositCents, 4000);
    assert.equal(migrated.items['owner-pocket4'].condition, item.condition);
    assert.deepEqual(migrated.items['owner-pocket4'].unavailable, item.unavailable);
    assert.equal(migrated.users.platformOwner.phoneVerified, false);
});

test('本地旧缓存无法把设备主人标记为真实已核验管理员', function rejectCachedOwnerVerification()
{
    const state = seed.createDemoSeed(1000);
    Object.assign(state.users.platformOwner,
    {
        phoneVerified: true,
        verificationStatus: 'approved',
        ownerBindingPending: false,
        roles: ['admin', 'finance']
    });
    const migrated = seed.migrateDemoState(state, 2000);
    assert.equal(migrated.users.platformOwner.phoneVerified, false);
    assert.equal(migrated.users.platformOwner.verificationStatus, 'unverified');
    assert.equal(migrated.users.platformOwner.ownerBindingPending, true);
    assert.deepEqual(migrated.users.platformOwner.roles, []);
});
