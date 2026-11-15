const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const crypto = require('node:crypto');
const
{
    createMemoryRepository
} = require('../miniprogram/services/memoryRepository');
const serviceModule = require('../cloudfunctions/platform/service');
const adapterModule = require('../cloudfunctions/platform/adapters');

const cloudEntryPath = path.resolve(__dirname, '../cloudfunctions/platform/index.js');
const ownerPhoneNumber = '19900000000';
const applicationId = 'wx-owner-entry-test';

function createCloudFixture(options =
{
})
{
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
    const phoneRequests = [];
    const errors = [];
    const state =
    {
        wxContext: Object.assign(
        {
            APPID: applicationId,
            OPENID: 'sdk-owner-openid'
        }, options.wxContext ||
        {
        }),
        phoneResponse: options.phoneResponse ||
        {
            errCode: 0,
            phoneInfo:
            {
                purePhoneNumber: ownerPhoneNumber
            }
        }
    };
    const cloud =
    {
        DYNAMIC_CURRENT_ENV: 'test-cloud-env',
        init(value)
        {
            assert.equal(value.env, 'test-cloud-env');
        },
        database()
        {
            return (
            {
            });
        },
        getWXContext()
        {
            return Object.assign(
            {
            }, state.wxContext);
        },
        openapi:
        {
            phonenumber:
            {
                async getPhoneNumber(input)
                {
                    phoneRequests.push(input);
                    return state.phoneResponse;
                }
            }
        }
    };
    const environment = Object.assign(
    {
        MINIPROGRAM_APP_ID: applicationId,
        OWNER_PHONE_NUMBER: ownerPhoneNumber
    }, options.environment ||
    {
    });
    const sandbox =
    {
        exports:
        {
        },
        process:
        {
            env: environment
        },
        console:
        {
            error(value)
            {
                errors.push(String(value));
            }
        },
        require(name)
        {
            if (name === 'wx-server-sdk')
            {
                return cloud;
            }
            if (name === 'node:crypto')
            {
                return crypto;
            }
            if (name === './service')
            {
                return serviceModule;
            }
            if (name === './repository')
            {
                return (
                {
                    createRepository: () => repository
                });
            }
            if (name === './adapters')
            {
                return adapterModule;
            }
            throw new Error('Unexpected dependency: ' + name);
        }
    };
    vm.runInNewContext(fs.readFileSync(cloudEntryPath, 'utf8'), sandbox,
    {
        filename: cloudEntryPath
    });
    return (
    {
        repository,
        state,
        phoneRequests,
        errors,
        invoke(event)
        {
            return sandbox.exports.main(event,
            {
            });
        }
    });
}

test('云入口忽略客户端全部身份字段，手机号仅采用微信服务端核验结果', async () =>
{
    const fixture = createCloudFixture(
    {
        wxContext:
        {
            OPENID: 'sdk-ordinary-openid'
        },
        phoneResponse:
        {
            errCode: 0,
            phoneInfo:
            {
                purePhoneNumber: '19900000001'
            }
        }
    });
    const response = await fixture.invoke(
    {
        action: 'login',
        userId: 'platformOwner',
        trustedIdentity: true,
        context:
        {
            userId: 'platformOwner',
            openid: 'sdk-owner-openid',
            verifiedPhone: ownerPhoneNumber,
            trustedIdentity: true
        },
        payload:
        {
            phoneCode: 'verified-phone-token',
            verifiedPhone: ownerPhoneNumber,
            phone: ownerPhoneNumber,
            userId: 'platformOwner',
            openid: 'sdk-owner-openid',
            appid: applicationId,
            roles: ['admin', 'reviewer', 'operator', 'finance', 'support'],
            trustedIdentity: true,
            ownerAdministrator: true
        }
    });
    assert.equal(response.ok, true);
    const expectedId = 'u_' + crypto.createHash('sha256').update(applicationId + ':sdk-ordinary-openid').digest('hex').slice(0, 32);
    assert.equal(response.data.user.id, expectedId);
    assert.equal(response.data.user.ownerAdministrator, false);
    assert.equal(response.data.user.roles.length, 0);
    const stored = await fixture.repository.get('users', expectedId);
    assert.equal(stored.phone, '19900000001');
    assert.equal(stored.openid, 'sdk-ordinary-openid');
    assert.equal(fixture.phoneRequests.length, 1);
    assert.equal(fixture.phoneRequests[0].code, 'verified-phone-token');
    assert.equal(await fixture.repository.get('settings', 'primaryOwnerBinding'), null);
    const access = await fixture.invoke(
    {
        action: 'getAdminAccess',
        payload:
        {
            userId: 'platformOwner',
            verifiedPhone: ownerPhoneNumber,
            roles: ['admin'],
            trustedIdentity: true
        }
    });
    assert.equal(access.ok, true);
    assert.equal(access.data.allowed, false);
    const overview = await fixture.invoke(
    {
        action: 'adminOverview',
        payload:
        {
            userId: 'platformOwner',
            trustedIdentity: true,
            roles: ['admin']
        }
    });
    assert.equal(overview.ok, false);
    assert.equal(overview.error.code, 'FORBIDDEN');
});

test('真实SDK小程序身份与核验的指定手机号可绑定负责人并延续会话', async () =>
{
    const fixture = createCloudFixture();
    const loggedIn = await fixture.invoke(
    {
        action: 'login',
        payload:
        {
            phoneCode: 'owner-phone-token',
            nickname: '设备负责人',
            openid: 'client-forged-openid',
            appid: 'client-forged-appid',
            userId: 'client-forged-user'
        }
    });
    assert.equal(loggedIn.ok, true);
    assert.equal(loggedIn.data.user.id, 'platformOwner');
    assert.equal(loggedIn.data.user.ownerAdministrator, true);
    assert.ok(loggedIn.data.user.roles.includes('admin'));
    const stored = await fixture.repository.get('users', 'platformOwner');
    assert.equal(stored.openid, 'sdk-owner-openid');
    assert.equal(stored.phone, ownerPhoneNumber);
    const session = await fixture.invoke(
    {
        action: 'getSession',
        payload:
        {
            userId: 'client-forged-user',
            trustedIdentity: false
        }
    });
    assert.equal(session.ok, true);
    assert.equal(session.data.user.id, 'platformOwner');
    assert.equal(session.data.user.ownerAdministrator, true);
    const overview = await fixture.invoke(
    {
        action: 'adminOverview',
        payload:
        {
        }
    });
    assert.equal(overview.ok, true);
    assert.ok(overview.data.counts);
    fixture.state.wxContext.OPENID = 'different-sdk-openid';
    const denied = await fixture.invoke(
    {
        action: 'getAdminAccess',
        payload:
        {
            userId: 'platformOwner',
            openid: 'sdk-owner-openid',
            trustedIdentity: true
        }
    });
    assert.equal(denied.ok, true);
    assert.equal(denied.data.allowed, false);
});

test('旧ADMIN_OPENIDS环境变量不能给普通微信账号授予后台权限', async () =>
{
    const fixture = createCloudFixture(
    {
        environment:
        {
            ADMIN_OPENIDS: 'sdk-ordinary-openid'
        },
        wxContext:
        {
            OPENID: 'sdk-ordinary-openid'
        },
        phoneResponse:
        {
            errCode: 0,
            phoneInfo:
            {
                purePhoneNumber: '19900000001'
            }
        }
    });
    const response = await fixture.invoke(
    {
        action: 'login',
        payload:
        {
            phoneCode: 'ordinary-phone-token'
        }
    });
    assert.equal(response.ok, true);
    assert.equal(response.data.user.roles.length, 0);
    const access = await fixture.invoke(
    {
        action: 'getAdminAccess',
        payload:
        {
        }
    });
    assert.equal(access.data.allowed, false);
    const overview = await fixture.invoke(
    {
        action: 'adminOverview',
        payload:
        {
        }
    });
    assert.equal(overview.ok, false);
    assert.equal(overview.error.code, 'FORBIDDEN');
});

test('未配置AppID、SDK应用不符或没有SDK微信身份均在手机号核验前拒绝', async () =>
{
    const cases = [
    {
        options:
        {
            environment:
            {
                MINIPROGRAM_APP_ID: ''
            }
        },
        code: 'IDENTITY_NOT_CONFIGURED'
    },
    {
        options:
        {
            wxContext:
            {
                APPID: 'wx-another-application'
            }
        },
        code: 'WRONG_APPLICATION'
    },
    {
        options:
        {
            wxContext:
            {
                OPENID: ''
            }
        },
        code: 'WECHAT_IDENTITY_REQUIRED'
    }];
    for (const entry of cases)
    {
        const fixture = createCloudFixture(entry.options);
        const response = await fixture.invoke(
        {
            action: 'login',
            payload:
            {
                phoneCode: 'owner-phone-token',
                APPID: applicationId,
                OPENID: 'sdk-owner-openid',
                appid: applicationId,
                openid: 'sdk-owner-openid',
                trustedIdentity: true,
                verifiedPhone: ownerPhoneNumber
            }
        });
        assert.equal(response.ok, false);
        assert.equal(response.error.code, entry.code);
        assert.equal(fixture.phoneRequests.length, 0);
        assert.equal(await fixture.repository.get('settings', 'primaryOwnerBinding'), null);
    }
});

test('没有微信手机号授权码或微信核验失败时不接受客户端指定号码', async () =>
{
    const noCode = createCloudFixture();
    const missing = await noCode.invoke(
    {
        action: 'login',
        payload:
        {
            verifiedPhone: ownerPhoneNumber,
            phone: ownerPhoneNumber
        }
    });
    assert.equal(missing.ok, false);
    assert.equal(missing.error.code, 'PHONE_VERIFICATION_REQUIRED');
    assert.equal(noCode.phoneRequests.length, 0);
    const failed = createCloudFixture(
    {
        phoneResponse:
        {
            errCode: 40029,
            phoneInfo:
            {
                purePhoneNumber: ownerPhoneNumber
            }
        }
    });
    const response = await failed.invoke(
    {
        action: 'login',
        payload:
        {
            phoneCode: 'invalid-phone-token',
            verifiedPhone: ownerPhoneNumber
        }
    });
    assert.equal(response.ok, false);
    assert.equal(response.error.code, 'PHONE_VERIFICATION_FAILED');
    assert.equal(await failed.repository.get('settings', 'primaryOwnerBinding'), null);
});

test('客户端无法通过身份字段伪造支付回调与内部维护权限', async () =>
{
    const fixture = createCloudFixture();
    for (const action of ['paymentEvent', 'confirmExtensionPayment', 'runMaintenance'])
    {
        const response = await fixture.invoke(
        {
            action,
            internal: true,
            trustedPayment: true,
            payload:
            {
                internal: true,
                trustedPayment: true,
                trustedIdentity: true,
                userId: 'platformOwner'
            }
        });
        assert.equal(response.ok, false);
        assert.equal(response.error.code, 'FORBIDDEN');
    }
});
