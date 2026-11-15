const test = require('node:test');
const assert = require('node:assert/strict');
const inventory = require('../cloudfunctions/platform/domain/inventory');
const
{
    createMemoryRepository
} = require('../miniprogram/services/memoryRepository');
const legacy = require('./fixtures/legacyDemoSeed');

test('显式初始化只创建主人的两台已确认设备和未核验账户占位', async function initializeConfiguredInventory()
{
    const repository = createMemoryRepository(
    {
    });
    const result = await inventory.initializeOwnerCatalog(repository, 1000);
    assert.deepEqual(result,
    {
        createdUsers: 1,
        createdItems: 2,
        pausedItems: 0
    });
    const items = await repository.list('items');
    assert.equal(items.length, 2);
    for (const item of items)
    {
        assert.equal(item.ownerId, 'platformOwner');
        assert.equal(item.status, 'approved');
        assert.equal(item.weeklyPricingMode, 'bestPrice');
    }
    assert.equal((await repository.get('items', 'owner-pocket4')).depositCents, 4000);
    assert.equal((await repository.get('items', 'owner-canon-m50ii')).depositCents, 3000);
    const owner = await repository.get('users', inventory.ownerUserId);
    assert.equal(owner.phoneVerified, false);
    assert.equal(owner.verificationStatus, 'unverified');
    assert.equal(owner.ownerBindingPending, true);
    assert.deepEqual(owner.roles, []);
});

test('重复及并发初始化幂等，不重复创建或更新时间', async function initializeOnlyOnce()
{
    const repository = createMemoryRepository(
    {
    });
    const firstResults = await Promise.all([
        inventory.initializeOwnerCatalog(repository, 1000),
        inventory.initializeOwnerCatalog(repository, 2000)
    ]);
    assert.equal(firstResults.reduce(function countCreated(total, result)
    {
        return total + result.createdItems;
    }, 0), 2);
    assert.equal(firstResults.reduce(function countUsers(total, result)
    {
        return total + result.createdUsers;
    }, 0), 1);
    const snapshot = repository.snapshot();
    assert.deepEqual(await inventory.initializeOwnerCatalog(repository, 3000),
    {
        createdUsers: 0,
        createdItems: 0,
        pausedItems: 0
    });
    assert.deepEqual(repository.snapshot(), snapshot);
});

test('已有真实设备的管理员暂停、价格、成色和档期不会被同步覆盖', async function preserveOwnerChanges()
{
    const items = inventory.createCatalogItems(1000);
    const pocket = items['owner-pocket4'];
    Object.assign(pocket,
    {
        status: 'paused',
        dailyRentCents: 4100,
        weeklyRentCents: 20500,
        depositCents: 1000,
        condition: '主人已经核对的设备状态',
        existingDamage: '已记录的边角磨损',
        unavailable: ['2026-11-01'],
        occupancies: [
        {
            orderId: 'historicalOrder',
            startAt: 5000,
            endAt: 9000
        }]
    });
    const owner = Object.assign(inventory.createOwnerProfile(1000),
    {
        phoneVerified: true,
        verificationStatus: 'approved',
        ownerBindingPending: false,
        openid: 'verified-owner-openid',
        roles: ['admin']
    });
    const order =
    {
        id: 'historicalOrder',
        ownerId: inventory.ownerUserId,
        itemId: pocket.id,
        status: 'completed',
        quote:
        {
            rentCents: 10000,
            depositCents: 4000
        }
    };
    const repository = createMemoryRepository(
    {
        users:
        {
            [owner.id]: owner
        },
        items,
        orders:
        {
            [order.id]: order
        }
    });
    const before = repository.snapshot();
    assert.deepEqual(await inventory.initializeOwnerCatalog(repository, 4000),
    {
        createdUsers: 0,
        createdItems: 0,
        pausedItems: 0
    });
    assert.deepEqual(repository.snapshot(), before);
});

test('仅下架明确的八条虚构设备，保留历史订单和其他用户设备', async function retireOnlyLegacySamples()
{
    const state = legacy.createDemoSeed(1000);
    state.items.otherOwnerItem =
    {
        id: 'otherOwnerItem',
        ownerId: 'anotherUser',
        status: 'approved',
        title: '用户自行发布的设备'
    };
    state.orders.originalOrder =
    {
        id: 'originalOrder',
        itemId: 'demo-camera',
        itemTitle: '订单中的设备名称快照',
        status: 'completed',
        quote:
        {
            rentCents: 10000,
            depositCents: 5000
        }
    };
    const repository = createMemoryRepository(state);
    const result = await inventory.initializeOwnerCatalog(repository, 2000);
    assert.equal(result.createdUsers, 1);
    assert.equal(result.createdItems, 2);
    assert.equal(result.pausedItems, 8);
    const snapshot = repository.snapshot();
    assert.deepEqual(snapshot.orders, state.orders);
    assert.deepEqual(snapshot.items.otherOwnerItem, state.items.otherOwnerItem);
    for (const id of Object.keys(state.items).filter(function isLegacyItem(id)
        {
            return id.startsWith('demo-');
        }))
    {
        assert.equal(snapshot.items[id].status, 'paused');
        assert.equal(snapshot.items[id].retiredAt, 2000);
    }
    await inventory.initializeOwnerCatalog(repository, 3000);
    assert.deepEqual(repository.snapshot(), snapshot);
});

test('保留其他账户的设备归属，标识冲突时不接管或部分初始化', async function rejectOwnershipCollision()
{
    const state =
    {
        items:
        {
            'owner-pocket4':
            {
                id: 'owner-pocket4',
                ownerId: 'anotherUser',
                status: 'approved'
            }
        }
    };
    const repository = createMemoryRepository(state);
    await assert.rejects(inventory.initializeOwnerCatalog(repository, 2000), function isOwnershipConflict(error)
    {
        return error.code === 'OWNER_CATALOG_CONFLICT';
    });
    assert.deepEqual(repository.snapshot(), state);
});
