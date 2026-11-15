const catalog = require('../config/catalog');

const legacyItemIds = ['demo-camera', 'demo-pocket', 'demo-tablet', 'demo-projector', 'demo-camping', 'demo-racket', 'demo-console', 'demo-pending-item'];
const staffRoles = ['admin', 'reviewer', 'review', 'handoff', 'operator', 'operations', 'finance', 'support', 'customerService'];

function createDemoSeed(now)
{
    return (
    {
        users:
        {
            demoBorrower:
            {
                id: 'demoBorrower',
                nickname: '普通求租演示账户',
                campus: '中山大学珠海校区',
                phoneMasked: '本地演示号码',
                phoneVerified: true,
                verificationStatus: 'approved',
                identityType: 'student',
                ageBand: 'adult',
                roles: [],
                simulatedIdentity: true,
                createdAt: now
            },
            demoPending:
            {
                id: 'demoPending',
                nickname: '待认证演示账户',
                campus: '中山大学珠海校区',
                phoneMasked: '本地演示号码',
                phoneVerified: false,
                verificationStatus: 'unverified',
                identityType: 'student',
                ageBand: 'adult',
                roles: [],
                simulatedIdentity: true,
                createdAt: now
            },
            [catalog.ownerUserId]: catalog.createOwnerProfile(now)
        },
        items: catalog.createCatalogItems(now),
        settings:
        {
            platform:
            {
                id: 'platform',
                campus: '中山大学珠海校区',
                acceptingOrders: true,
                couponsEnabled: false,
                serviceHours:
                {
                    start: '18:00',
                    end: '20:00',
                    slotMinutes: 15,
                    capacity: 2
                },
                announcements: ['校内取还，设备资料以实际交付清单为准'],
                banners: [],
                stationName: '珠海校区预约交接点',
                stationAddress: '实际交接场地待确认',
                minAdvanceHours: 24,
                bufferHours: 2,
                ownerConfirmServiceHours: 2,
                paymentTimeoutMinutes: 15,
                timezone: 'Asia/Shanghai'
            }
        },
        orders:
        {
        },
        messages:
        {
        },
        tickets:
        {
        },
        credentials:
        {
        },
        verifications:
        {
        },
        coupons:
        {
        },
        couponClaims:
        {
        },
        audit:
        {
        },
        outbox:
        {
        },
        slots:
        {
        },
        financeOperations:
        {
        },
        paymentIntents:
        {
        },
        catalogRevision: 'ownerCatalogV2'
    });
}

function migrateDemoState(stored, now)
{
    if (!stored || !stored.users || !stored.items)
    {
        return createDemoSeed(now);
    }
    const state = JSON.parse(JSON.stringify(stored));
    for (const id of legacyItemIds)
    {
        const item = state.items[id];
        if (item)
        {
            item.status = 'paused';
            item.retiredReason = 'sampleDataRemoved';
            item.retiredAt = item.retiredAt || now;
        }
    }
    for (const user of Object.values(state.users))
    {
        user.roles = Array.isArray(user.roles) ? user.roles.filter(function removeLocalStaffRole(role)
        {
            return !staffRoles.includes(role);
        }) : [];
    }
    if (!state.users[catalog.ownerUserId])
    {
        state.users[catalog.ownerUserId] = catalog.createOwnerProfile(now);
    }
    else
    {
        Object.assign(state.users[catalog.ownerUserId],
        {
            phoneMasked: '199****0000',
            phoneVerified: false,
            verificationStatus: 'unverified',
            ownerBindingPending: true,
            roles: []
        });
    }
    const configuredItems = catalog.createCatalogItems(now);
    for (const item of Object.values(configuredItems))
    {
        if (!state.items[item.id])
        {
            state.items[item.id] = item;
        }
        else if (state.items[item.id].ownerConfigured === true && state.items[item.id].ownerId === catalog.ownerUserId && state.items[item.id].pricingReady === false)
        {
            Object.assign(state.items[item.id],
            {
                dailyRentCents: item.dailyRentCents,
                weeklyRentCents: item.weeklyRentCents,
                weeklyPricingMode: item.weeklyPricingMode,
                depositCents: item.depositCents,
                pricingReady: item.pricingReady,
                status: item.status
            });
        }
    }
    const platform = state.settings && state.settings.platform;
    if (platform && Array.isArray(platform.banners))
    {
        platform.banners = platform.banners.filter(function removeSampleBanner(banner)
        {
            return banner.id !== 'demo-welcome';
        });
    }
    state.catalogRevision = 'ownerCatalogV2';
    return state;
}

module.exports =
{
    createDemoSeed,
    migrateDemoState
};
