const crypto = require('node:crypto');
const https = require('node:https');

function configurationError(code, message)

{
    const error = new Error(message);
    error.code = code;
    return error;
}

function createSecurity()

{
    return (
    {
        hash(value)
        {
            return crypto.createHash('sha256').update(String(value)).digest('hex');
        },
        randomToken()
        {
            return crypto.randomBytes(18).toString('hex');
        }
    });
}

function postJson(url, value, headers)

{
    return new Promise((resolve, reject) =>
    {
        const target = new URL(url);
        if (target.protocol !== 'https:')
        {
            reject(configurationError('HTTPS_REQUIRED', '外部服务必须使用HTTPS'));
            return;
        }
        const body = JSON.stringify(value);
        const request = https.request(target,
        {
            method: 'POST',
            headers: Object.assign(
            {
                'Content-Type': 'application/json',
                'Content-Length': Buffer.byteLength(body)
            }, headers ||
            {
            }),
            timeout: 12000
        }, (response) =>
        {
            let text = '';
            response.setEncoding('utf8');
            response.on('data', (chunk) =>
            {
                text += chunk;
                if (text.length > 1024 * 1024)
                {
                    request.destroy(new Error('外部响应过大'));
                }
            });
            response.on('end', () =>
            {
                if (response.statusCode < 200 || response.statusCode >= 300)
                {
                    reject(configurationError('GATEWAY_ERROR', '外部通道处理失败'));
                    return;
                }
                try
                {
                    resolve(
                    {
                        data: JSON.parse(text),
                        headers: response.headers,
                        raw: text
                    });
                }
                catch (error)
                {
                    reject(configurationError('INVALID_GATEWAY_RESPONSE', '外部通道响应格式不正确'));
                }
            });
        });
        request.on('timeout', () => request.destroy(configurationError('GATEWAY_TIMEOUT', '外部通道超时，请稍后查询订单')));
        request.on('error', reject);
        request.end(body);
    });
}

function safeEqual(first, second)

{
    const a = Buffer.from(String(first || ''));
    const b = Buffer.from(String(second || ''));
    return a.length === b.length && a.length > 0 && crypto.timingSafeEqual(a, b);
}

function createGateway(env)

{
    const configured = env.PAYMENT_GATEWAY_APPROVED === 'true' && Boolean(env.PAYMENT_GATEWAY_URL && env.PAYMENT_GATEWAY_SECRET);

    async function invoke(path, payload)

    {
        if (!configured)
        {
            throw configurationError('PAYMENT_NOT_CONFIGURED', '尚未配置并核准支付、退款与出租人结算通道');
        }
        const timestamp = String(Date.now());
        const nonce = crypto.randomBytes(16).toString('hex');
        const body = JSON.stringify(payload);
        const signature = crypto.createHmac('sha256', env.PAYMENT_GATEWAY_SECRET).update(timestamp + '\n' + nonce + '\n' + body).digest('hex');
        const result = await postJson(env.PAYMENT_GATEWAY_URL.replace(/\/$/, '') + path, payload,
        {
            'X-Platform-Timestamp': timestamp,
            'X-Platform-Nonce': nonce,
            'X-Platform-Signature': signature
        });
        const expected = crypto.createHmac('sha256', env.PAYMENT_GATEWAY_SECRET).update(result.raw).digest('hex');
        if (!safeEqual(expected, result.headers['x-platform-signature']))
        {
            throw configurationError('GATEWAY_SIGNATURE_INVALID', '支付通道响应签名不正确');
        }
        return result.data;
    }

    return (

        {
            configured,
            async createPayment(input)
            {
                const result = await invoke('/payments',
                {
                    orderId: input.parentOrderId || input.order.id,
                    extensionId: input.extensionId || '',
                    type: input.extensionId ? 'extension' : 'rental',
                    amountCents: input.order.quote.payableCents,
                    payerOpenId: input.user.openid,
                    idempotencyKey: input.idempotencyKey
                });
                if (!result.paymentParams || !result.paymentParams.paySign)
                {
                    throw configurationError('PAYMENT_PARAMS_MISSING', '通道未返回可用的微信付款参数');
                }
                return (
                {
                    status: 'created',
                    paymentParams: result.paymentParams,
                    transactionId: result.transactionId || ''
                });
            },
            async refund(input)
            {
                return invoke('/refunds',
                {
                    orderId: input.order.id,
                    transactionId: input.order.paymentTransactionId,
                    extensionPayments: input.order.extensionPayments || [],
                    lateExtensionPayment: input.order.extension && input.order.extension.status === 'paidAfterClose' ? input.order.extension : null,
                    amountCents: input.amountCents,
                    kind: input.kind,
                    idempotencyKey: input.idempotencyKey
                });
            },
            async settle(input)
            {
                return invoke('/settlements',
                {
                    orderId: input.order.id,
                    ownerId: input.order.ownerId,
                    amountCents: input.amountCents,
                    idempotencyKey: input.idempotencyKey
                });
            },
            verifyWebhook(event)
            {
                if (!configured)
                {
                    throw configurationError('PAYMENT_NOT_CONFIGURED', '支付回调未配置');
                }
                const headers = Object.fromEntries(Object.entries(event.headers ||
                {
                }).map(([key, value]) => [key.toLowerCase(), value]));
                const timestamp = headers['x-platform-timestamp'];
                const nonce = headers['x-platform-nonce'];
                if (!timestamp || !nonce || !Number.isFinite(Number(timestamp)) || Math.abs(Date.now() - Number(timestamp)) > 300000 || String(nonce).length > 200)
                {
                    throw configurationError('INVALID_WEBHOOK', '回调时间或随机值无效');
                }
                const body = event.isBase64Encoded ? Buffer.from(event.body || '', 'base64').toString('utf8') : String(event.body || '');
                const signature = crypto.createHmac('sha256', env.PAYMENT_GATEWAY_SECRET).update(timestamp + '\n' + nonce + '\n' + body).digest('hex');
                if (!safeEqual(signature, headers['x-platform-signature']))
                {
                    throw configurationError('INVALID_WEBHOOK_SIGNATURE', '支付回调签名不正确');
                }
                const payload = JSON.parse(body);
                return (
                {
                    payload,
                    eventId: crypto.createHash('sha256').update(nonce + '|' + timestamp + '|' + body).digest('hex')
                });
            }
        });
}

function createNotifier(cloud, env)

{
    const templateMap = JSON.parse(env.SUBSCRIPTION_TEMPLATE_MAP || '{}');
    const configured = Object.keys(templateMap).length > 0;
    return (
    {
        configured,
        async send(message, user)
        {
            if (!user || !user.openid || !templateMap[message.type])
            {
                return (
                {
                    status: 'notConfigured',
                    reason: '未配置相应订阅模板或微信身份，需人工处理'
                });
            }
            const template = templateMap[message.type];
            const result = await cloud.openapi.subscribeMessage.send(
            {
                touser: user.openid,
                templateId: template.id,
                page: message.orderId ? 'pages/order-detail/index?id=' + encodeURIComponent(message.orderId) : 'pages/messages/index',
                data: Object.fromEntries(Object.entries(template.fields ||
                {
                }).map(([key, field]) => [key,
                {
                    value: String(message[field] || message.title || '').slice(0, 20)
                }]))
            });
            if (result.errCode && result.errCode !== 0)
            {
                return (
                {
                    status: 'manualRequired',
                    code: result.errCode,
                    reason: '微信未接受通知，请检查订阅或人工联系'
                });
            }
            return (
            {
                status: 'accepted',
                channel: 'subscription',
                read: false
            });
        }
    });
}

module.exports =

    {
        createSecurity,
        createGateway,
        createNotifier,
        postJson,
        safeEqual
    };
