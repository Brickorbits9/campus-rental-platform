const ownerUserId = 'platformOwner';
const bindingId = 'primaryOwnerBinding';
const ownerRoles = ['admin', 'reviewer', 'operator', 'finance', 'support'];

function normalizePhone(value)
{
    const match = String(value || '').trim().match(/^(?:\+?86)?(1[3-9]\d{9})$/);
    return match ? match[1] : '';
}

function createOwnerAccess(options)
{
    const repository = options.repository;
    const security = options.security;
    const clock = options.clock;
    const config = options.config ||
    {
    };
    const enabled = config.enabled === true;
    const phone = normalizePhone(config.ownerPhoneNumber);
    const appId = String(config.appId || '').trim();
    const pinnedOpenid = String(config.ownerOpenid || '').trim();
    const configured = Boolean(enabled && phone && appId);

    function reject(code, message)
    {
        const error = new Error(message);
        error.code = code;
        throw error;
    }

    function trusted(context)
    {
        return Boolean(configured && context && context.trustedIdentity === true && context.demo !== true && context.appid === appId && typeof context.openid === 'string' && context.openid.length > 0);
    }

    function matchesBinding(context, binding)
    {
        return Boolean(trusted(context) && (!pinnedOpenid || context.openid === pinnedOpenid) && binding && !binding.disabled && binding.userId === ownerUserId && binding.appid === context.appid && binding.openid === context.openid && binding.phoneHash === security.hash(phone));
    }

    async function resolveContext(context)
    {
        const result = Object.assign(
        {
        }, context ||
        {
        });
        if (!enabled)
        {
            return result;
        }
        const binding = await repository.get('settings', bindingId);
        if (matchesBinding(result, binding))
        {
            result.userId = ownerUserId;
        }
        else if (result.userId === ownerUserId)
        {
            result.userId = '';
        }
        return result;
    }

    async function authorize(user, context)
    {
        if (!user || !enabled)
        {
            return user;
        }
        const binding = await repository.get('settings', bindingId);
        const allowed = Boolean(matchesBinding(context, binding) && user.id === ownerUserId && user.phoneVerified === true && normalizePhone(user.phone) === phone && user.openid === context.openid && !user.disabled && !['disabled', 'deleted', 'suspended'].includes(user.status));
        return Object.assign(
        {
        }, user,
        {
            roles: allowed ? ownerRoles.slice() : [],
            ownerAdministrator: allowed
        });
    }

    async function prepareLogin(context)
    {
        const result = Object.assign(
        {
        }, context);
        if (!enabled || result.demo === true)
        {
            return (
            {
                context: result,
                owner: false
            });
        }
        if (!trusted(result))
        {
            reject('WECHAT_IDENTITY_REQUIRED', '请通过正式小程序的微信手机号授权登录');
        }
        const verifiedPhone = normalizePhone(result.verifiedPhone);
        if (!verifiedPhone)
        {
            reject('PHONE_VERIFICATION_REQUIRED', '请重新授权微信手机号验证');
        }
        result.verifiedPhone = verifiedPhone;
        if (verifiedPhone !== phone)
        {
            return (
            {
                context: result,
                owner: false
            });
        }
        if (pinnedOpenid && result.openid !== pinnedOpenid)
        {
            reject('OWNER_ALREADY_BOUND', '请使用指定的负责人微信账号登录');
        }
        await repository.transaction(async function bindOwner(transaction)
        {
            const binding = await transaction.get('settings', bindingId);
            if (binding && binding.disabled)
            {
                reject('OWNER_ACCOUNT_DISABLED', '负责人账号已停用，请通过云环境管理恢复');
            }
            if (binding && (binding.appid !== result.appid || binding.openid !== result.openid || binding.userId !== ownerUserId || binding.phoneHash !== security.hash(phone)))
            {
                reject('OWNER_ALREADY_BOUND', '负责人账号已绑定其他微信身份，请使用原绑定微信登录');
            }
            const owner = await transaction.get('users', ownerUserId);
            if (owner && (owner.disabled || ['disabled', 'deleted', 'suspended'].includes(owner.status)))
            {
                reject('ACCOUNT_DISABLED', '负责人账号已停用，请联系平台处理');
            }
            if (!binding)
            {
                await transaction.set('settings', bindingId,
                {
                    id: bindingId,
                    userId: ownerUserId,
                    appid: result.appid,
                    openid: result.openid,
                    phoneHash: security.hash(phone),
                    createdAt: clock()
                });
                await transaction.set('audit', 'primaryOwnerBinding',
                {
                    id: 'primaryOwnerBinding',
                    actorId: ownerUserId,
                    action: 'bindOwnerIdentity',
                    targetId: ownerUserId,
                    at: clock()
                });
            }
        });
        result.userId = ownerUserId;
        return (
        {
            context: result,
            owner: true
        });
    }

    async function describe(user, context)
    {
        const effective = await authorize(user, context);
        const allowed = Boolean(configured && effective && effective.ownerAdministrator);
        return (
        {
            allowed,
            configured,
            ownerPhoneMasked: phone ? phone.slice(0, 3) + '****' + phone.slice(-4) : '199****0000',
            reason: allowed ? '负责人身份已验证' : (!configured ? '尚未连接正式微信小程序与云环境' : '仅限已绑定的负责人微信账号登录')
        });
    }

    return (
    {
        enabled,
        resolveContext,
        authorize,
        prepareLogin,
        describe
    });
}

module.exports =
{
    createOwnerAccess,
    normalizePhone
};
