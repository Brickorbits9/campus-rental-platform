const cloud = require('wx-server-sdk');
const crypto = require('node:crypto');
const
{
    createService
} = require('./service');
const
{
    createRepository
} = require('./repository');
const
{
    createSecurity,
    createGateway,
    createNotifier
} = require('./adapters');

cloud.init(

    {
        env: cloud.DYNAMIC_CURRENT_ENV
    });
const repository = createRepository(cloud.database());
const security = createSecurity();
const payment = createGateway(process.env);
const notifier = createNotifier(cloud, process.env);
const service = createService(
{
    repository,
    clock: Date.now,
    createId(prefix)
    {
        return prefix + '_' + crypto.randomBytes(16).toString('hex');
    },
    security,
    payment,
    notifier,
    ownerAccess:
    {
        enabled: true,
        ownerPhoneNumber: process.env.OWNER_PHONE_NUMBER || '',
        appId: process.env.MINIPROGRAM_APP_ID || '',
        ownerOpenid: process.env.OWNER_OPENID || ''
    },
    capabilities:
    {
        paymentConfigured: payment.configured,
        subscriptionConfigured: notifier.configured,
        serviceAccountConfigured: false,
        smsConfigured: false,
        identityConfigured: Boolean(process.env.MINIPROGRAM_APP_ID)
    }
});

async function rateLimit(userId)

{
    const id = userId + '_' + Math.floor(Date.now() / 60000);
    await repository.transaction(async (tx) =>
    {
        const record = await tx.get('requestLimits', id) ||
        {
            id,
            count: 0,
            expiresAt: Date.now() + 120000
        };
        if (record.count >= 120)
        {
            const error = new Error('操作较频繁，请稍后再试');
            error.code = 'RATE_LIMITED';
            throw error;
        }
        record.count += 1;
        await tx.set('requestLimits', id, record);
    });
}

async function webhook(event)

{
    const verified = payment.verifyWebhook(event);
    const known = await repository.get('webhookEvents', verified.eventId);
    if (known && known.status === 'processed')
    {
        return (
        {
            statusCode: 200,
            body: JSON.stringify(
            {
                ok: true
            })
        });
    }
    const payload = verified.payload;
    if (!payload.orderId || !payload.transactionId || !Number.isSafeInteger(payload.amountCents) || payload.amountCents < 0 || !['payment.succeeded', 'extension.succeeded'].includes(payload.type))
    {
        return (
        {
            statusCode: 400,
            body: JSON.stringify(
            {
                ok: false
            })
        });
    }
    await service.call(payload.type === 'extension.succeeded' ? 'confirmExtensionPayment' : 'paymentEvent', payload,
    {
        trustedPayment: true
    });
    await repository.set('webhookEvents', verified.eventId,
    {
        id: verified.eventId,
        orderId: payload.orderId,
        transactionId: payload.transactionId,
        status: 'processed',
        createdAt: Date.now()
    });
    return (
    {
        statusCode: 200,
        body: JSON.stringify(
        {
            ok: true
        })
    });
}

exports.main = async function main(event, executionContext)

{
    try
    {
        if (event && event.httpMethod)
        {
            return await webhook(event);
        }
        const wxContext = cloud.getWXContext();
        if (event && event.Type === 'Timer' && event.TriggerName === 'maintenance' && !wxContext.OPENID)
        {
            return (
            {
                ok: true,
                data: await service.call('runMaintenance',
                {
                },
                {
                    internal: true
                })
            });
        }
        if (!wxContext.OPENID)
        {
            return (
            {
                ok: false,
                error:
                {
                    code: 'WECHAT_IDENTITY_REQUIRED',
                    message: '请从微信小程序访问'
                }
            });
        }
        if (!process.env.MINIPROGRAM_APP_ID)
        {
            return (
            {
                ok: false,
                error:
                {
                    code: 'IDENTITY_NOT_CONFIGURED',
                    message: '尚未配置正式微信小程序身份'
                }
            });
        }
        if (wxContext.APPID !== process.env.MINIPROGRAM_APP_ID)
        {
            return (
            {
                ok: false,
                error:
                {
                    code: 'WRONG_APPLICATION',
                    message: '应用身份不匹配'
                }
            });
        }
        const action = event && event.action;
        if (typeof action !== 'string' || ['paymentEvent', 'confirmExtensionPayment', 'runMaintenance'].includes(action))
        {
            return (
            {
                ok: false,
                error:
                {
                    code: 'FORBIDDEN',
                    message: '此操作不能从客户端调用'
                }
            });
        }
        const payload = event.payload && typeof event.payload === 'object' && !Array.isArray(event.payload) ? event.payload :
        {
        };
        if (JSON.stringify(payload).length > 128000)
        {
            return (
            {
                ok: false,
                error:
                {
                    code: 'PAYLOAD_TOO_LARGE',
                    message: '提交内容过大'
                }
            });
        }
        const userId = 'u_' + security.hash(wxContext.APPID + ':' + wxContext.OPENID).slice(0, 32);
        await rateLimit(userId);
        const context =
        {
            userId,
            openid: wxContext.OPENID,
            appid: wxContext.APPID,
            trustedIdentity: true,
            demo: false
        };
        if (action === 'login')
        {
            if (typeof payload.phoneCode !== 'string' || payload.phoneCode.length < 5 || payload.phoneCode.length > 1000)
            {
                return (
                {
                    ok: false,
                    error:
                    {
                        code: 'PHONE_VERIFICATION_REQUIRED',
                        message: '请授权微信手机号验证'
                    }
                });
            }
            const result = await cloud.openapi.phonenumber.getPhoneNumber(
            {
                code: payload.phoneCode
            });
            const info = result.phoneInfo || result.phone_info;
            if ((result.errCode && result.errCode !== 0) || !info || !(info.purePhoneNumber || info.pure_phone_number || info.phoneNumber || info.phone_number))
            {
                return (
                {
                    ok: false,
                    error:
                    {
                        code: 'PHONE_VERIFICATION_FAILED',
                        message: '手机号验证未完成，请重新授权'
                    }
                });
            }
            context.verifiedPhone = info.purePhoneNumber || info.pure_phone_number || info.phoneNumber || info.phone_number;
        }
        if (action === 'getFileUrls')
        {
            const authorized = await service.call('authorizeFiles',
            {
                files: payload.files
            }, context);
            const resolved = await cloud.getTempFileURL(
            {
                fileList: authorized.files.map((fileID) => (
                {
                    fileID,
                    maxAge: 120
                }))
            });
            return (
            {
                ok: true,
                data:
                {
                    files: resolved.fileList.map((entry) => (
                    {
                        fileId: entry.fileID,
                        url: entry.tempFileURL,
                        status: entry.status
                    }))
                }
            });
        }
        const data = await service.call(action, payload, context);
        if (action === 'login')
        {
            data.user = (await service.call('getSession',
            {
            }, context)).user;
        }
        return (
        {
            ok: true,
            data
        });
    }
    catch (error)
    {
        const code = typeof error.code === 'string' ? error.code : 'SERVICE_ERROR';
        console.error(JSON.stringify(
        {
            code,
            action: event && event.action || 'system'
        }));
        if (event && event.httpMethod)
        {
            return (
            {
                statusCode: 403,
                body: JSON.stringify(
                {
                    ok: false,
                    error: code
                })
            });
        }
        return (
        {
            ok: false,
            error:
            {
                code,
                message: code === 'SERVICE_ERROR' ? '服务暂时不可用，请稍后重试' : error.message
            }
        });
    }
};
