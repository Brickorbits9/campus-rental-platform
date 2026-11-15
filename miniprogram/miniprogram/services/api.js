const runtime = require('../config/runtime');

let cloudInitialized = false;
let loggedOut = false;
let cachedSession = null;

function getMode()
{
    return runtime.mode === 'cloud' ? 'cloud' : 'demo';
}

function isDemo()
{
    return getMode() === 'demo';
}

function makeError(code, message)
{
    const error = new Error(message);
    error.code = code;
    return error;
}

function ensureModeAllowed()
{
    if (!isDemo() || runtime.allowDemoInRelease)
    {
        return;
    }
    try
    {
        const account = wx.getAccountInfoSync();
        if (account.miniProgram.envVersion === 'release')
        {
            throw makeError('DEMO_NOT_ALLOWED_IN_RELEASE', '正式版尚未连接服务，请配置项目云环境');
        }
    }
    catch (error)
    {
        if (error.code === 'DEMO_NOT_ALLOWED_IN_RELEASE')
        {
            throw error;
        }
    }
}

function initializeCloud()
{
    if (cloudInitialized)
    {
        return;
    }
    if (!runtime.cloudEnvironment || !wx.cloud)
    {
        throw makeError('CLOUD_NOT_CONFIGURED', '尚未配置项目云环境');
    }
    wx.cloud.init(
    {
        env: runtime.cloudEnvironment,
        traceUser: false
    });
    cloudInitialized = true;
}

async function call(action, payload)
{
    ensureModeAllowed();
    if (isDemo())
    {
        return require('./demo').call(action, payload ||
        {
        });
    }
    if (action === 'logout')
    {
        loggedOut = true;
        cachedSession = null;
        return (
        {
            user: null
        });
    }
    if (loggedOut && ['getSession', 'getCatalog', 'getRules'].indexOf(action) === -1 && action !== 'login')
    {
        throw makeError('LOGIN_REQUIRED', '请先登录验证');
    }
    initializeCloud();
    const data = Object.assign(
    {
    }, payload ||
    {
    });
    if (loggedOut && action === 'getCatalog')
    {
        data.forcePublic = true;
    }
    const response = await wx.cloud.callFunction(
    {
        name: runtime.cloudFunctionName,
        data:
        {
            action: action,
            payload: data
        }
    });
    const result = response.result;
    if (!result || result.ok === false)
    {
        const failure = result && result.error ||
        {
        };
        throw makeError(failure.code || 'SERVICE_ERROR', failure.message || '服务暂不可用，请稍后重试');
    }
    const value = result.data === undefined ? result : result.data;
    if (action === 'login')
    {
        loggedOut = false;
    }
    if (action === 'getSession')
    {
        if (loggedOut)
        {
            value.user = null;
        }
        cachedSession = value;
    }
    return value;
}

async function upload(filePath, kind)
{
    ensureModeAllowed();
    if (['item', 'verification', 'evidence'].indexOf(kind) === -1)
    {
        throw makeError('INVALID_FILE_KIND', '文件用途不正确');
    }
    if (isDemo())
    {
        const session = await call('getSession',
        {
        });
        if (!session.user)
        {
            throw makeError('LOGIN_REQUIRED', '请先登录验证');
        }
        if (typeof wx.saveFile === 'function' && !filePath.startsWith('/assets/'))
        {
            const saved = await new Promise(function saveLocalFile(resolve, reject)
            {
                wx.saveFile(
                {
                    tempFilePath: filePath,
                    success: resolve,
                    fail: reject
                });
            });
            return saved.savedFilePath;
        }
        return filePath;
    }
    const session = cachedSession && cachedSession.user ? cachedSession : await call('getSession',
    {
    });
    if (!session.user || loggedOut)
    {
        throw makeError('LOGIN_REQUIRED', '请先登录验证');
    }
    const extension = (/\.(jpe?g|png|webp)$/i.exec(filePath) || [null, 'jpg'])[1].toLowerCase();
    const prefix = kind === 'item' ? 'public/' : 'private/';
    const cloudPath = prefix + session.user.id + '/' + kind + '/' + Date.now() + '-' + Math.random().toString(36).slice(2, 12) + '.' + extension;
    const result = await wx.cloud.uploadFile(
    {
        cloudPath: cloudPath,
        filePath: filePath
    });
    return result.fileID;
}

async function subscribe()
{
    if (isDemo())
    {
        return (
        {
            demo: true,
            subscribed: false
        });
    }
    const templates = runtime.subscriptionTemplates || [];
    if (!templates.length || !wx.requestSubscribeMessage)
    {
        return (
        {
            subscribed: false
        });
    }
    try
    {
        const result = await new Promise(function requestSubscription(resolve, reject)
        {
            wx.requestSubscribeMessage(
            {
                tmplIds: templates.slice(0, 3),
                success: resolve,
                fail: reject
            });
        });
        return (
        {
            subscribed: templates.some(function accepted(template)
            {
                return result[template] === 'accept';
            })
        });
    }
    catch (error)
    {
        return (
        {
            subscribed: false
        });
    }
}

function getDemoRoles()
{
    return isDemo() ? require('./demo').getRoles() : [];
}

async function setDemoRole(role)
{
    if (!isDemo())
    {
        throw makeError('DEMO_DISABLED', '正式环境不能切换演示身份');
    }
    ensureModeAllowed();
    return require('./demo').setRole(role);
}

async function resetDemo()
{
    if (!isDemo())
    {
        throw makeError('DEMO_DISABLED', '正式环境不能重置演示');
    }
    ensureModeAllowed();
    return require('./demo').reset();
}

async function advanceDemoTime(hours)
{
    if (!isDemo())
    {
        throw makeError('DEMO_DISABLED', '正式环境不能调整时间');
    }
    return require('./demo').advanceTime(hours);
}

function getDemoNow()
{
    return isDemo() ? require('./demo').now() : Date.now();
}

module.exports =
{
    call: call,
    getMode: getMode,
    isDemo: isDemo,
    upload: upload,
    subscribe: subscribe,
    getDemoRoles: getDemoRoles,
    setDemoRole: setDemoRole,
    resetDemo: resetDemo,
    advanceDemoTime: advanceDemoTime,
    getDemoNow: getDemoNow
};
