const
{
    ensure
} = require('./errors');

const ownerUserId = 'platformOwner';
const weeklyPricingMode = 'bestPrice';
const legacyItemIds = ['demo-camera', 'demo-pocket', 'demo-tablet', 'demo-projector', 'demo-camping', 'demo-racket', 'demo-console', 'demo-pending-item'];

function createCatalogItems(now)
{
    const definitions = [
    {
        id: 'owner-pocket4',
        title: '大疆 Pocket 4 全能版',
        model: '大疆 Pocket 4 全能版',
        description: '单台设备，按日或按周租赁。',
        dailyRentCents: 4000,
        weeklyRentCents: 20000,
        depositCents: 4000,
        accessories: '全能版套装配件，以实际交付清单为准。',
        image: '/assets/products/pocket4-placeholder.png'
    },
    {
        id: 'owner-canon-m50ii',
        title: '佳能 M50 二代双镜头套装',
        model: '佳能 M50 二代',
        description: '含15-45镜头与28-90长焦镜头，整套出租。',
        dailyRentCents: 3000,
        weeklyRentCents: 15000,
        depositCents: 3000,
        accessories: '佳能 M50 二代机身、15-45镜头、28-90长焦镜头。',
        image: '/assets/products/canon-m50ii-placeholder.png'
    }];
    const items =
    {
    };
    definitions.forEach(function createItem(definition, index)
    {
        items[definition.id] =
        {
            id: definition.id,
            title: definition.title,
            category: '影像数码',
            description: definition.description,
            model: definition.model,
            dailyRentCents: definition.dailyRentCents,
            weeklyRentCents: definition.weeklyRentCents,
            depositCents: definition.depositCents,
            weeklyPricingMode,
            ownerId: ownerUserId,
            accessories: definition.accessories,
            condition: '待补充设备实拍与成色说明。',
            existingDamage: '待交付时核验并记录。',
            images: [definition.image],
            imagePending: true,
            pricingReady: true,
            status: 'approved',
            unavailable: [],
            occupancies: [],
            createdAt: now - index,
            sourceConfirmed: true,
            ownerConfigured: true
        };
    });
    return items;
}

function createOwnerProfile(now)
{
    return (
    {
        id: ownerUserId,
        nickname: '设备提供者',
        campus: '中山大学珠海校区',
        phoneMasked: '199****0000',
        phoneVerified: false,
        verificationStatus: 'unverified',
        roles: [],
        ownerBindingPending: true,
        createdAt: now
    });
}

async function initializeOwnerCatalog(repository, now)
{
    ensure(repository && typeof repository.get === 'function' && typeof repository.set === 'function', 'INVALID_REPOSITORY', '设备目录暂时无法初始化');
    ensure(Number.isSafeInteger(now) && now >= 0, 'INVALID_TIME', '初始化时间无效');
    async function initializeRecords(transaction)
    {
        const result =
        {
            createdUsers: 0,
            createdItems: 0,
            pausedItems: 0
        };
        const configuredItems = createCatalogItems(now);
        const existingItems =
        {
        };
        for (const item of Object.values(configuredItems))
        {
            existingItems[item.id] = await transaction.get('items', item.id);
            ensure(!existingItems[item.id] || existingItems[item.id].ownerId === ownerUserId, 'OWNER_CATALOG_CONFLICT', '设备标识已被其他账户占用，请核对设备归属');
        }
        if (!await transaction.get('users', ownerUserId))
        {
            await transaction.set('users', ownerUserId, createOwnerProfile(now));
            result.createdUsers += 1;
        }
        for (const item of Object.values(configuredItems))
        {
            if (!existingItems[item.id])
            {
                await transaction.set('items', item.id, item);
                result.createdItems += 1;
            }
        }
        for (const id of legacyItemIds)
        {
            const item = await transaction.get('items', id);
            if (item && item.status !== 'paused')
            {
                await transaction.set('items', id, Object.assign(
                {
                }, item,
                {
                    status: 'paused',
                    retiredReason: 'sampleDataRemoved',
                    retiredAt: now
                }));
                result.pausedItems += 1;
            }
        }
        return result;
    }
    return typeof repository.transaction === 'function' ? repository.transaction(initializeRecords) : initializeRecords(repository);
}

module.exports =
{
    ownerUserId,
    weeklyPricingMode,
    createCatalogItems,
    createOwnerProfile,
    initializeOwnerCatalog
};
