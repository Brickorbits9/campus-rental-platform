const test = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const
{
    createService
} = require('../cloudfunctions/platform/service');
const
{
    createMemoryRepository
} = require('../miniprogram/services/memoryRepository');

const ownerPhoneNumber = '19900000000';
const appId = 'wx-owner-test';

function ownerContext(overrides =
{
})
{
    return Object.assign(
    {
        trustedIdentity: true,
        appid: appId,
        openid: 'owner-openid',
        userId: 'u_hash',
        verifiedPhone: ownerPhoneNumber
    }, overrides);
}

function createOwnerFixture(overrides =
{
})
{
    let sequence = 0;
    const repository = createMemoryRepository(
    {
        users:
        {
        },
        settings:
        {
        },
        items:
        {
        }
    });
    const service = createService(
    {
        repository,
        clock: () => Date.parse('2026-10-22T09:00:00Z'),
        createId: prefix => prefix + '_' + (++sequence),
        security:
        {
            hash: value => crypto.createHash('sha256').update(String(value)).digest('hex'),
            randomToken: () => crypto.randomBytes(16).toString('hex')
        },
        ownerAccess: Object.assign(
        {
            enabled: true,
            ownerPhoneNumber,
            appId,
            ownerOpenid: ''
        }, overrides)
    });
    return (
    {
        repository,
        service,
        call(action, payload =
        {
        }, context =
        {
        })
        {
            return service.call(action, payload, context);
        }
    });
}

async function expectAdminDenied(fixture, context, payload =
{
})
{
    const access = await fixture.call('getAdminAccess', payload, context);
    assert.equal(access.allowed, false);
    await assert.rejects(fixture.call('adminOverview', payload, context), error => Boolean(error && error.code));
    return access;
}

async function attemptLogin(fixture, context, payload =
{
})
{
    try
    {
        return await fixture.call('login', payload, context);
    }
    catch (error)
    {
        assert.ok(error.code);
        return null;
    }
}

test('负责人首次登录仅由可信手机号与小程序身份绑定为唯一规范账号', async () =>
{
    const fixture = createOwnerFixture();
    const context = ownerContext();
    const loggedIn = await fixture.call('login',
    {
        nickname: '设备负责人'
    }, context);
    assert.equal(loggedIn.user.id, 'platformOwner');
    assert.equal(loggedIn.user.ownerAdministrator, true);
    assert.ok(loggedIn.user.roles.includes('admin'));
    const binding = await fixture.repository.get('settings', 'primaryOwnerBinding');
    assert.ok(binding);
    const access = await fixture.call('getAdminAccess',
    {
    }, context);
    assert.equal(access.allowed, true);
    assert.equal(access.configured, true);
    assert.equal(access.ownerPhoneMasked, '199****0000');
    assert.equal(typeof access.reason, 'string');
    const overview = await fixture.call('adminOverview',
    {
    }, context);
    assert.ok(overview.counts);
    const sessionContext = ownerContext();
    delete sessionContext.verifiedPhone;
    const session = await fixture.call('getSession',
    {
    }, sessionContext);
    assert.equal(session.user.id, 'platformOwner');
    assert.equal(session.user.ownerAdministrator, true);
    const repeated = await fixture.call('login',
    {
        nickname: '设备负责人'
    }, context);
    assert.equal(repeated.user.id, 'platformOwner');
});

test('其他手机号、非可信身份、演示身份和错误AppID不能首次认领后台', async () =>
{
    const cases = [
        ownerContext(
        {
            verifiedPhone: '19900000001'
        }),
        ownerContext(
        {
            trustedIdentity: false
        }),
        ownerContext(
        {
            trustedIdentity: undefined
        }),
        ownerContext(
        {
            demo: true
        }),
        ownerContext(
        {
            appid: 'wx-another-app'
        }),
        ownerContext(
        {
            openid: ''
        })
    ];
    for (const context of cases)
    {
        const fixture = createOwnerFixture();
        await attemptLogin(fixture, context,
        {
            phone: ownerPhoneNumber,
            ownerPhoneNumber,
            roles: ['admin', 'reviewer', 'operator', 'support', 'finance'],
            ownerAdministrator: true,
            userId: 'platformOwner'
        });
        await expectAdminDenied(fixture, context);
        assert.equal(await fixture.repository.get('settings', 'primaryOwnerBinding'), null);
    }
});

test('客户端填写负责人号码或管理员角色不能替代服务端手机号核验', async () =>
{
    const fixture = createOwnerFixture();
    const context = ownerContext();
    delete context.verifiedPhone;
    await attemptLogin(fixture, context,
    {
        phone: ownerPhoneNumber,
        verifiedPhone: ownerPhoneNumber,
        ownerPhoneNumber,
        roles: ['admin'],
        ownerAdministrator: true
    });
    await expectAdminDenied(fixture, context,
    {
        phone: ownerPhoneNumber,
        roles: ['admin']
    });
    assert.equal(await fixture.repository.get('settings', 'primaryOwnerBinding'), null);
});

test('旧管理员角色和伪造负责人用户ID不能取得后台权限', async () =>
{
    const fixture = createOwnerFixture();
    await fixture.repository.set('users', 'legacyAdmin',
    {
        phone: ownerPhoneNumber,
        phoneVerified: true,
        verificationStatus: 'approved',
        openid: 'legacy-openid',
        ownerAdministrator: true,
        roles: ['admin', 'reviewer', 'operator', 'support', 'finance']
    });
    await expectAdminDenied(fixture,
    {
        userId: 'legacyAdmin',
        demo: true
    });
    await expectAdminDenied(fixture, ownerContext(
    {
        userId: 'legacyAdmin',
        openid: 'legacy-openid',
        verifiedPhone: undefined
    }));
    await fixture.call('login',
    {
    }, ownerContext());
    for (const context of [
        {
            userId: 'platformOwner'
        },
        {
            userId: 'platformOwner',
            demo: true
        }, ownerContext(
        {
            demo: true
        }), ownerContext(
        {
            userId: 'platformOwner',
            openid: 'attacker-openid',
            verifiedPhone: undefined
        }), ownerContext(
        {
            userId: 'platformOwner',
            trustedIdentity: false
        })])
    {
        await expectAdminDenied(fixture, context);
    }
});

test('同一手机号不能让第二个微信身份覆盖已绑定的负责人', async () =>
{
    const fixture = createOwnerFixture();
    await fixture.call('login',
    {
    }, ownerContext());
    const another = ownerContext(
    {
        openid: 'another-owner-openid',
        userId: 'u_another'
    });
    await assert.rejects(fixture.call('login',
    {
    }, another), error => error.code === 'OWNER_ALREADY_BOUND');
    await expectAdminDenied(fixture, another);
    assert.equal((await fixture.call('getAdminAccess',
    {
    }, ownerContext())).allowed, true);
});

test('并发首次认领只允许一个微信身份成功绑定', async () =>
{
    const fixture = createOwnerFixture();
    const contexts = [ownerContext(
    {
        openid: 'concurrent-owner-a',
        userId: 'u_concurrent_a'
    }), ownerContext(
    {
        openid: 'concurrent-owner-b',
        userId: 'u_concurrent_b'
    })];
    const results = await Promise.allSettled(contexts.map(context => fixture.call('login',
    {
    }, context)));
    assert.equal(results.filter(result => result.status === 'fulfilled').length, 1);
    const rejected = results.find(result => result.status === 'rejected');
    assert.equal(rejected.reason.code, 'OWNER_ALREADY_BOUND');
    for (let index = 0; index < contexts.length; index += 1)
    {
        const access = await fixture.call('getAdminAccess',
        {
        }, contexts[index]);
        assert.equal(access.allowed, results[index].status === 'fulfilled');
    }
    assert.equal((await fixture.repository.list('users',
    {
    })).filter(user => user.ownerAdministrator === true).length, 1);
});

test('负责人可信换号后立即失去后台且会话不能自行恢复权限', async () =>
{
    const fixture = createOwnerFixture();
    await fixture.call('login',
    {
    }, ownerContext());
    const changedPhone = ownerContext(
    {
        verifiedPhone: '19900000001'
    });
    await attemptLogin(fixture, changedPhone);
    await expectAdminDenied(fixture, changedPhone);
    const sessionContext = ownerContext();
    delete sessionContext.verifiedPhone;
    await expectAdminDenied(fixture, sessionContext);
});

test('负责人绑定停用或规范账号停用后不能通过重新登录恢复', async () =>
{
    for (const disabledTarget of ['binding', 'account'])
    {
        const fixture = createOwnerFixture();
        await fixture.call('login',
        {
        }, ownerContext());
        const collection = disabledTarget === 'binding' ? 'settings' : 'users';
        const id = disabledTarget === 'binding' ? 'primaryOwnerBinding' : 'platformOwner';
        const record = await fixture.repository.get(collection, id);
        record.disabled = true;
        await fixture.repository.set(collection, id, record);
        await attemptLogin(fixture, ownerContext());
        await expectAdminDenied(fixture, ownerContext());
        assert.equal((await fixture.repository.get(collection, id)).disabled, true);
    }
});

test('后台权限状态只显示掩码且不暴露手机号和微信身份', async () =>
{
    const fixture = createOwnerFixture();
    const before = await fixture.call('getAdminAccess',
    {
    },
    {
    });
    assert.equal(before.allowed, false);
    assert.equal(before.configured, true);
    assert.equal(before.ownerPhoneMasked, '199****0000');
    await fixture.call('login',
    {
    }, ownerContext());
    const after = await fixture.call('getAdminAccess',
    {
    }, ownerContext());
    for (const response of [before, after])
    {
        const serialized = JSON.stringify(response);
        assert.equal(serialized.includes(ownerPhoneNumber), false);
        assert.equal(serialized.includes('owner-openid'), false);
        assert.equal(serialized.includes('u_hash'), false);
        assert.equal(typeof response.reason, 'string');
    }
});

test('未配置正式AppID时后台状态保持关闭', async () =>
{
    const fixture = createOwnerFixture(
    {
        appId: ''
    });
    const access = await fixture.call('getAdminAccess',
    {
    }, ownerContext());
    assert.equal(access.allowed, false);
    assert.equal(access.configured, false);
    await attemptLogin(fixture, ownerContext());
    await expectAdminDenied(fixture, ownerContext());
    assert.equal(await fixture.repository.get('settings', 'primaryOwnerBinding'), null);
});

test('负责人可暂停并恢复自己已经审核通过的设备', async () =>
{
    const fixture = createOwnerFixture();
    const context = ownerContext();
    await fixture.call('login',
    {
    }, context);
    const paused = await fixture.call('setItemStatus',
    {
        itemId: 'owner-pocket4',
        status: 'paused'
    }, context);
    assert.equal(paused.item.status, 'paused');
    const restored = await fixture.call('setItemStatus',
    {
        itemId: 'owner-pocket4',
        status: 'approved'
    }, context);
    assert.equal(restored.item.status, 'approved');
    assert.equal((await fixture.repository.get('items', 'owner-pocket4')).status, 'approved');
});

test('普通用户与未审核、被退回或编辑后的设备不能绕过审核直接恢复上架', async () =>
{
    const fixture = createOwnerFixture();
    const context = ownerContext();
    await fixture.call('login',
    {
    }, context);
    const original = await fixture.repository.get('items', 'owner-pocket4');
    const unreviewed = Object.assign(
    {
    }, original,
    {
        id: 'owner-unreviewed',
        status: 'draft'
    });
    delete unreviewed.ownerConfigured;
    delete unreviewed.approvedAt;
    delete unreviewed.reviewedAt;
    await fixture.repository.set('items', unreviewed.id, unreviewed);
    await fixture.call('setItemStatus',
    {
        itemId: unreviewed.id,
        status: 'paused'
    }, context);
    await assert.rejects(fixture.call('setItemStatus',
    {
        itemId: unreviewed.id,
        status: 'approved'
    }, context), error => error.code === 'INVALID_STATUS');
    const rejected = Object.assign(
    {
    }, unreviewed,
    {
        id: 'owner-rejected',
        status: 'pending'
    });
    await fixture.repository.set('items', rejected.id, rejected);
    await fixture.call('adminReviewItem',
    {
        itemId: rejected.id,
        approved: false,
        reason: '补充镜头资料后重新审核'
    }, context);
    await fixture.call('setItemStatus',
    {
        itemId: rejected.id,
        status: 'paused'
    }, context);
    await assert.rejects(fixture.call('setItemStatus',
    {
        itemId: rejected.id,
        status: 'approved'
    }, context), error => error.code === 'INVALID_STATUS');
    const edited = Object.assign(
    {
    }, original,
    {
        id: 'owner-edited-after-approval',
        ownerConfigured: false,
        approvedAt: Date.parse('2026-10-21T09:00:00Z'),
        reviewedAt: Date.parse('2026-10-21T09:00:00Z'),
        images: ['cloud://test-env/public/platformOwner/item/real-photo.png']
    });
    await fixture.repository.set('items', edited.id, edited);
    await fixture.call('saveItem',
    {
        item: Object.assign(
        {
        }, edited,
        {
            title: '修改后的设备资料'
        }),
        submit: true
    }, context);
    await fixture.call('setItemStatus',
    {
        itemId: edited.id,
        status: 'paused'
    }, context);
    await assert.rejects(fixture.call('setItemStatus',
    {
        itemId: edited.id,
        status: 'approved'
    }, context), error => error.code === 'INVALID_STATUS');
    await fixture.repository.set('users', 'normal-user',
    {
        phone: '19900000001',
        phoneVerified: true,
        verificationStatus: 'approved',
        openid: 'normal-openid',
        roles: []
    });
    const ordinaryItem = Object.assign(
    {
    }, original,
    {
        id: 'ordinary-approved-item',
        ownerId: 'normal-user',
        approvedAt: Date.parse('2026-10-21T09:00:00Z'),
        status: 'paused'
    });
    await fixture.repository.set('items', ordinaryItem.id, ordinaryItem);
    await assert.rejects(fixture.call('setItemStatus',
    {
        itemId: ordinaryItem.id,
        status: 'approved'
    }, ownerContext(
    {
        userId: 'normal-user',
        openid: 'normal-openid',
        verifiedPhone: '19900000001'
    })), error => error.code === 'INVALID_STATUS');
});
