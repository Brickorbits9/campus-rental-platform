const domain = require('./domain/index');

const defaultSettings =

    {
        id: 'platform',
        campus: '中山大学珠海校区',
        acceptingOrders: false,
        couponsEnabled: false,
        serviceHours:
        {
            start: '18:00',
            end: '20:00',
            slotMinutes: 15,
            capacity: 2
        },
        announcements: ['校内设备，按约取还。'],
        banners: [],
        agreementVersion: 'owner-catalog-v2',
        stationName: '珠海校区预约交接点',
        stationAddress: '站点获准开放后公布'
    };

const roles = ['admin', 'reviewer', 'operator', 'finance', 'support'];
const liveStatuses = ['pendingOwner', 'pendingPayment', 'pendingDropoff', 'pendingPickup', 'renting', 'pendingInspection', 'pendingResolution'];
const publicItemKeys = ['id', 'title', 'category', 'description', 'model', 'images', 'condition', 'accessories', 'existingDamage', 'status', 'createdAt'];
const ruleTexts =
{
    rental: '仅面向中山大学珠海校区经核验的校内人员。一天为连续24小时，最短一天。设有周租价的设备按页面明示方式计算；最优惠组合会在日租与七天周价之间自动择低，优惠周价不延长实际租期或归还时间。提前24小时预约，平台统一交接。订单租金不超过100元，双方各收10%；超过100元，双方各收5%，含500元以上。承租人另付佣金，出租人从租金中扣除，押金不参与计佣。押金由出租人自选，最高不超过一天租金。领取前可免费取消并退还全部租金、承租人佣金和押金。提前归还按原日周价格快照和原费率结算，已用租金不超过原租金，并退还相应佣金；续租按新增租期单独计租和分档。逾期宽限30分钟，其后按小时折算，每24小时不超过一天租金。正常损耗不索赔。',
    privacy: '我们仅为校内身份审核、履约、通知与售后处理收集必要资料。认证材料及交接证据按岗位和订单权限查看，设备帖子不公开私人联系方式。用户可申请查询、导出和注销。存在未完成订单、退款或争议时，先完成处理。依法需要保留的履约记录按相应期限保存，其他资料按目的结束情况处理。',
    service: '平台提供设备审核、预约、交接记录和售后协调。出租人与承租人签订租赁合同，平台与用户签订服务协议。双方经平台沟通，不使用私聊撮合。平台承担自身服务和实际保管产生的相应责任。支付、押金和结算通过已适配的支付机构处理。正式交易以页面列明的渠道和服务状态为准。'
};

function createService(options)

{
    const repository = options.repository;
    const clock = options.clock || Date.now;
    const createId = options.createId;
    const security = options.security;
    const ownerAccess = domain.createOwnerAccess(
    {
        repository,
        security,
        clock,
        config: options.ownerAccess
    });
    const payment = options.payment ||
    {
    };
    const notifier = options.notifier ||
    {
    };
    const capabilities = Object.assign(
    {
        paymentConfigured: false,
        subscriptionConfigured: false,
        serviceAccountConfigured: false,
        smsConfigured: false
    }, options.capabilities ||
    {
    });

    function fail(code, message)

    {
        const error = new Error(message);
        error.code = code;
        throw error;
    }

    function cleanText(value, maximum, required)

    {
        const text = String(value || '').trim();
        if ((required && !text) || text.length > maximum)
        {
            fail('INVALID_INPUT', '请检查填写内容和长度');
        }
        return text;
    }

    function clone(value)

    {
        return JSON.parse(JSON.stringify(value));
    }

    function staff(user, role)

    {
        return Boolean(user && Array.isArray(user.roles) && (user.roles.includes('admin') || user.roles.includes(role)));
    }

    function requireRole(user, role)

    {
        if (!staff(user, role))
        {
            fail('FORBIDDEN', '没有此项操作权限');
        }
    }

    async function settings()

    {
        const stored = await repository.get('settings', 'platform');
        return Object.assign(
        {
        }, defaultSettings, stored ||
        {
        },
        {
            serviceHours: Object.assign(
            {
            }, defaultSettings.serviceHours, stored && stored.serviceHours ||
            {
            })
        });
    }

    function safeSettings(value)

    {
        return clone(
        {
            campus: value.campus,
            acceptingOrders: value.acceptingOrders,
            couponsEnabled: value.couponsEnabled,
            serviceHours: value.serviceHours,
            announcements: (value.announcements || []).map((entry) => domain.sanitizePublicText(entry)),
            banners: (value.banners || []).map((entry) => (
            {
                id: String(entry.id || ''),
                title: domain.sanitizePublicText(entry.title),
                subtitle: domain.sanitizePublicText(entry.subtitle),
                image: typeof entry.image === 'string' ? entry.image : ''
            })),
            agreementVersion: value.agreementVersion,
            stationName: value.stationName,
            stationAddress: value.stationAddress
        });
    }

    function safeUser(user)

    {
        if (!user)
        {
            return null;
        }
        const result =
        {
        };
        ['id', 'nickname', 'avatar', 'phoneMasked', 'phoneVerified', 'verificationStatus', 'verificationReason', 'roles', 'campus', 'identityType', 'ageBand', 'createdAt', 'deletionRequested', 'ownerAdministrator', 'ownerBindingPending'].forEach((key) =>
        {
            if (user[key] !== undefined)
            {
                result[key] = clone(user[key]);
            }
        });
        return result;
    }

    async function actor(context, verified)

    {
        let user = context && context.userId && await repository.get('users', context.userId);
        if (!user || user.disabled)
        {
            fail('LOGIN_REQUIRED', '请先登录验证');
        }
        user = await ownerAccess.authorize(user, context);
        if (verified && (!user.phoneVerified || user.verificationStatus !== 'approved'))
        {
            fail('VERIFICATION_REQUIRED', '请先登录验证');
        }
        if (verified)
        {
            domain.assertVerified(user);
        }
        return user;
    }

    function itemView(item, verified, own)

    {
        if (!item)
        {
            return null;
        }
        const result = domain.sanitizeItem(item, verified);
        result.images = Array.isArray(result.images) ? result.images : [];
        if (verified)
        {
            result.dailyRentCents = item.dailyRentCents;
            if (item.weeklyRentCents !== undefined && item.weeklyRentCents !== null)
            {
                result.weeklyRentCents = item.weeklyRentCents;
                result.weeklyPricingMode = item.weeklyPricingMode || 'bestPrice';
            }
            result.depositCents = item.depositCents;
            result.unavailable = clone(item.unavailable || []);
        }
        if (own)
        {
            ['ownerId', 'serialNumber', 'reviewReason', 'updatedAt'].forEach((key) =>
            {
                if (item[key] !== undefined)
                {
                    result[key] = clone(item[key]);
                }
            });
        }
        return result;
    }

    function event(order, type, userId, detail)

    {
        order.updatedAt = clock();
        order.events = (order.events || []).concat(
        {
            id: createId('event'),
            type,
            actorId: userId,
            at: clock(),
            detail: detail || ''
        });
        return order;
    }

    async function audit(user, action, targetId, detail)

    {
        const id = createId('audit');
        await repository.set('audit', id,
        {
            id,
            actorId: user && user.id || 'system',
            action,
            targetId,
            detail: detail || '',
            at: clock()
        });
    }

    async function notify(userId, type, order, text)

    {
        const tail = order && order.events && order.events[order.events.length - 1];
        const id = 'message_' + security.hash([userId, type, order && order.id || '', tail && tail.id || text].join('|')).slice(0, 40);
        if (await repository.get('messages', id))
        {
            return;
        }
        const message =
        {
            id,
            userId,
            type,
            orderId: order && order.id || '',
            title: text,
            content: text,
            read: false,
            createdAt: clock()
        };
        await repository.set('messages', id, message);
        await repository.set('outbox', id, Object.assign(
        {
        }, message,
        {
            status: 'pending',
            attempts: 0,
            channels: ['subscription', 'serviceAccount', 'sms'],
            nextAttemptAt: clock()
        }));
    }

    function files(value, userId, kind, context)

    {
        if (!Array.isArray(value) || value.length > 12)
        {
            fail('INVALID_FILES', '文件数量不正确');
        }
        return value.map((entry) =>
        {
            const file = typeof entry === 'string' ? entry : entry && entry.fileId;
            if (typeof file !== 'string' || file.length > 1000)
            {
                fail('INVALID_FILES', '文件引用不正确');
            }
            if (!(context && context.demo))
            {
                const prefix = kind === 'item' ? '/public/' + userId + '/item/' : '/private/' + userId + '/' + kind + '/';
                if (!file.startsWith('cloud://') || !file.includes(prefix) || file.includes('..'))
                {
                    fail('FORBIDDEN_FILE', '文件不属于当前账户');
                }
            }
            return file;
        });
    }

    function authorizeOrder(order, user, role)

    {
        if (!order)
        {
            fail('NOT_FOUND', '订单不存在');
        }
        if (role ? staff(user, role) : ['operator', 'finance', 'support'].some((value) => staff(user, value)))
        {
            return;
        }
        if (order.ownerId !== user.id && order.borrowerId !== user.id)
        {
            fail('FORBIDDEN', '无权查看此订单');
        }
    }

    function safeOrder(order, user)

    {
        const result = clone(order);
        delete result.paymentParams;
        delete result.paymentProviderRaw;
        delete result.couponOwner;
        if (!staff(user, 'operator'))
        {
            delete result.inspectionProofFiles;
            delete result.operatorNotes;
            result.events = (result.events || []).map((entry) =>
            {
                const copy = Object.assign(
                {
                }, entry);
                delete copy.actorId;
                return copy;
            });
        }
        return result;
    }

    async function orderFor(payload, context)

    {
        const user = await actor(context, false);
        const order = await repository.get('orders', payload.orderId);
        authorizeOrder(order, user);
        return (
        {
            user,
            order
        });
    }

    function activeOccupancies(item, now)

    {
        return (item.occupancies || []).filter((entry) =>
        {
            return !entry.released && (!entry.expiresAt || entry.expiresAt > now || ['paid', 'renting', 'returned'].includes(entry.status));
        });
    }

    async function holdSlots(tx, order, release)

    {
        const cfg = order.serviceHours || defaultSettings.serviceHours;
        for (const at of [order.startAt, order.endAt])
        {
            const slotId = String(at);
            const slot = await tx.get('slots', slotId) ||
            {
                id: slotId,
                at,
                orderIds: []
            };
            const ids = [];
            for (const id of (slot.orderIds || []).filter((candidate) => candidate !== order.id))
            {
                const booked = await tx.get('orders', id);
                if (booked && liveStatuses.includes(booked.status) && !(booked.status === 'pendingOwner' && booked.ownerConfirmDeadline <= clock()) && !(booked.status === 'pendingPayment' && booked.paymentDeadline <= clock()))
                {
                    ids.push(id);
                }
            }
            if (!release)
            {
                if (ids.length >= Number(cfg.capacity || 2))
                {
                    fail('SLOT_FULL', '该交接时段已约满，请换一个时间');
                }
                ids.push(order.id);
            }
            slot.orderIds = ids;
            await tx.set('slots', slotId, slot);
        }
    }

    async function releaseHold(tx, order)

    {
        const item = await tx.get('items', order.itemId);
        if (item)
        {
            item.occupancies = (item.occupancies || []).filter((entry) => entry.orderId !== order.id);
            await tx.set('items', item.id, item);
        }
        await holdSlots(tx, order, true);
        if (order.couponClaimId)
        {
            const claim = await tx.get('couponClaims', order.couponClaimId);
            if (claim && claim.orderId === order.id && order.paymentStatus !== 'paid')
            {
                claim.status = 'available';
                delete claim.orderId;
                await tx.set('couponClaims', claim.id, claim);
            }
        }
    }

    async function quote(payload, context)

    {
        const user = await actor(context, true);
        const item = await repository.get('items', payload.itemId);
        const cfg = await settings();
        if (!cfg.acceptingOrders)
        {
            fail('ORDERS_PAUSED', '暂时暂停新预约，已有订单仍可办理');
        }
        if (!item || item.status !== 'approved')
        {
            fail('ITEM_UNAVAILABLE', '设备暂不可预约');
        }
        if (item.ownerId === user.id)
        {
            fail('SELF_RENTAL', '不能租用自己发布的设备');
        }
        const owner = await repository.get('users', item.ownerId);
        if (!owner || owner.disabled || owner.verificationStatus !== 'approved' || !owner.phoneVerified) fail('ITEM_UNAVAILABLE', '出租人当前暂不能接受预约');
        const startAt = Number(payload.startAt);
        const endAt = Number(payload.endAt);
        domain.assertRentalWindow(startAt, endAt, clock(), cfg);
        domain.assertAvailable(item, startAt, endAt, activeOccupancies(item, clock()), null, clock());
        let couponCents = 0;
        let claim;
        if (payload.couponId)
        {
            if (!cfg.couponsEnabled)
            {
                fail('COUPON_DISABLED', '优惠活动暂未开启');
            }
            claim = await repository.get('couponClaims', user.id + '_' + payload.couponId);
            if (!claim || claim.status !== 'available' || claim.expiresAt <= clock())
            {
                fail('COUPON_UNAVAILABLE', '优惠券不可使用');
            }
            const base = domain.buildQuote(item, startAt, endAt, 0);
            if (base.rentCents < (claim.minimumCents || 0))
            {
                fail('COUPON_THRESHOLD', '未达到优惠券使用门槛');
            }
            couponCents = Math.min(claim.amountCents, base.rentCents);
        }
        return (
        {
            user,
            item,
            cfg,
            startAt,
            endAt,
            quote: domain.buildQuote(item, startAt, endAt, couponCents),
            claim
        });
    }

    async function transition(orderId, user, callback)

    {
        return repository.transaction(async (tx) =>
        {
            const current = await tx.get('orders', orderId);
            authorizeOrder(current, user);
            await callback(current, tx);
            await tx.set('orders', current.id, current);
            return current;
        });
    }

    async function completePayment(orderId, receipt, context)

    {
        if (!context.trustedPayment)
        {
            fail('FORBIDDEN', '支付结果必须由可信渠道确认');
        }
        if (typeof receipt.transactionId !== 'string' || !receipt.transactionId) fail('INVALID_PAYMENT_RECEIPT', '支付流水不能为空');
        const result = await repository.transaction(async (tx) =>
        {
            const order = await tx.get('orders', orderId);
            if (!order)
            {
                fail('NOT_FOUND', '订单不存在');
            }
            if (Number(receipt.amountCents) !== order.quote.payableCents)
            {
                fail('PAYMENT_AMOUNT_MISMATCH', '支付金额与订单不一致');
            }
            if (['paid', 'paidAfterClose'].includes(order.paymentStatus))
            {
                if (order.paymentTransactionId !== receipt.transactionId) fail('PAYMENT_TRANSACTION_MISMATCH', '支付流水与已确认流水不一致');
                return order;
            }
            order.paymentTransactionId = receipt.transactionId;
            order.paidAt = clock();
            const item = await tx.get('items', order.itemId);
            const hold = item && (item.occupancies || []).find((entry) => entry.orderId === order.id);
            if (order.status !== 'pendingPayment' || order.paymentDeadline <= clock() || !hold)
            {
                order.paymentStatus = 'paidAfterClose';
                order.status = 'cancelled';
                order.rentRefundStatus = 'pending';
                order.latePaymentRefundCents = order.quote.payableCents;
                await releaseHold(tx, order);
                event(order, 'latePaymentRefundRequired', 'system', '关闭后收到支付成功，进入退款核对');
            }
            else
            {
                order.paymentStatus = 'paid';
                order.status = 'pendingDropoff';
                order.depositStatus = order.quote.depositCents ? 'held' : 'notRequired';
                order.custodyStatus = 'owner';
                hold.status = 'paid';
                delete hold.expiresAt;
                await tx.set('items', item.id, item);
                event(order, 'paymentConfirmed', 'system');
            }
            await tx.set('orders', order.id, order);
            return order;
        });
        await notify(result.ownerId, 'payment', result, result.status === 'cancelled' ? '订单支付异常，平台正在核对退款' : '订单已付款，请预约交付设备');
        await notify(result.borrowerId, 'payment', result, result.status === 'cancelled' ? '支付到账较晚，订单已关闭，将核对退款' : '付款已确认，设备交付后通知领取');
        return result;
    }

    function maturity(order)

    {
        return order.inspectionConfirmedAt || (order.inspectionDeadline && order.inspectionDeadline <= clock());
    }

    async function processFunds(payload, context)

    {
        const user = context.internal ?
        {
            id: 'system',
            roles: ['admin']
        } : await actor(context, false);
        requireRole(user, 'finance');
        if (!payment.refund || !payment.settle)
        {
            fail('PAYMENT_NOT_CONFIGURED', '尚未配置正式支付退款与结算通道');
        }
        const order = await repository.get('orders', payload.orderId);
        if (!order)
        {
            fail('NOT_FOUND', '订单不存在');
        }
        const kind = payload.kind;
        if (!['paid', 'paidAfterClose'].includes(order.paymentStatus)) fail('PAYMENT_REQUIRED', '订单未确认到账，不能办理资金操作');
        let targetCents = 0;
        let amountCents = 0;
        if (kind === 'depositRefund')
        {
            if (!maturity(order))
            {
                fail('INSPECTION_PENDING', '尚未到无争议资金处理时间');
            }
            targetCents = Math.max(0, order.quote.depositCents - (order.disputedCents || 0));
            amountCents = Math.max(0, targetCents - (order.depositRefundedCents || 0));
        }
        else if (kind === 'rentRefund')
        {
            targetCents = (order.latePaymentRefundCents || (order.status === 'cancelled' ? order.quote.payableCents : order.earlyRefundCents || 0)) + (order.lateExtensionRefundCents || 0);
            amountCents = Math.max(0, targetCents - (order.rentRefundedCents || 0));
        }
        else if (kind === 'settlement')
        {
            if (!maturity(order) || order.status === 'cancelled' || (order.disputedCents || 0) > 0)
            {
                fail('SETTLEMENT_PENDING', '验收或争议尚未处理完成');
            }
            targetCents = order.finalOwnerReceivableCents !== undefined ? order.finalOwnerReceivableCents : order.quote.ownerReceivableCents + (order.extensionPayments || []).reduce((total, entry) => total + entry.quote.ownerReceivableCents, 0);
            amountCents = targetCents;
            if (order.settlementStatus === 'succeeded') return (
            {
                order: safeOrder(order, user)
            });
        }
        else
        {
            fail('INVALID_OPERATION', '资金操作类型不正确');
        }
        domain.assertCents(targetCents);
        domain.assertCents(amountCents);
        const operationId = order.id + '_' + kind + '_' + targetCents;
        const operation = await repository.transaction(async (tx) =>
        {
            const existing = await tx.get('financeOperations', operationId);
            if (existing && existing.status === 'succeeded')
            {
                return existing;
            }
            const current = await tx.get('orders', order.id);
            if (kind === 'depositRefund' && targetCents !== Math.max(0, current.quote.depositCents - (current.disputedCents || 0))) fail('FINANCE_STATE_CHANGED', '押金争议金额已变化，请重新核对');
            current.activeFinanceOperations = current.activeFinanceOperations ||
            {
            };
            if (current.activeFinanceOperations[kind] && current.activeFinanceOperations[kind] !== operationId) fail('FINANCE_PENDING', '已有同类资金操作正在核对，请稍后重试');
            current.activeFinanceOperations[kind] = operationId;
            await tx.set('orders', current.id, current);
            const entry = existing ||
            {
                id: operationId,
                orderId: order.id,
                kind,
                amountCents,
                targetCents,
                createdAt: clock()
            };
            entry.status = 'processing';
            entry.updatedAt = clock();
            await tx.set('financeOperations', entry.id, entry);
            return entry;
        });
        amountCents = operation.amountCents;
        if (operation.status !== 'succeeded')
        {
            let receipt;
            try
            {
                receipt = amountCents === 0 ?
                {
                    status: 'succeeded',
                    transactionId: operationId
                } : await payment[kind === 'settlement' ? 'settle' : 'refund'](
                {
                    idempotencyKey: operationId,
                    order,
                    kind,
                    amountCents
                });
            }
            catch (error)
            {
                operation.status = 'failed';
                operation.failure = error.message;
                await repository.set('financeOperations', operation.id, operation);
                throw error;
            }
            operation.status = receipt.status === 'succeeded' ? 'succeeded' : 'processing';
            operation.transactionId = receipt.transactionId || '';
            operation.updatedAt = clock();
            await repository.set('financeOperations', operation.id, operation);
        }
        const updated = await repository.transaction(async (tx) =>
        {
            const current = await tx.get('orders', order.id);
            if (operation.status === 'succeeded' && current.activeFinanceOperations) delete current.activeFinanceOperations[kind];
            current.fundOperations = current.fundOperations || [];
            const already = current.fundOperations.includes(operation.id);
            if (kind === 'settlement')
            {
                current.settlementStatus = operation.status === 'succeeded' ? 'succeeded' : 'processing';
            }
            else if (kind === 'depositRefund')
            {
                if (!already && operation.status === 'succeeded')
                {
                    current.depositRefundedCents = (current.depositRefundedCents || 0) + amountCents;
                }
                current.depositStatus = current.depositRefundedCents >= current.quote.depositCents ? 'refunded' : operation.status === 'succeeded' ? 'partiallyRefunded' : 'refunding';
            }
            else
            {
                if (!already && operation.status === 'succeeded')
                {
                    current.rentRefundedCents = (current.rentRefundedCents || 0) + amountCents;
                }
                current.rentRefundStatus = operation.status === 'succeeded' ? 'succeeded' : 'processing';
                if (current.status === 'cancelled' && operation.status === 'succeeded')
                {
                    current.depositStatus = 'refunded';
                    current.settlementStatus = 'notRequired';
                }
            }
            if (!already && operation.status === 'succeeded')
            {
                current.fundOperations.push(operation.id);
            }
            if (current.custodyStatus === 'collected' && ['refunded', 'notRequired'].includes(current.depositStatus) && current.settlementStatus === 'succeeded')
            {
                current.status = 'completed';
            }
            event(current, kind, user.id, operation.status);
            await tx.set('orders', current.id, current);
            return current;
        });
        await audit(user, kind, order.id, operation.status);
        return (
        {
            order: safeOrder(updated, user)
        });
    }

    const handlers =

        {
            async getSession(payload, context)
            {
                const storedUser = context.userId && await repository.get('users', context.userId);
                const user = await ownerAccess.authorize(storedUser, context);
                return (
                {
                    user: safeUser(user && !user.disabled ? user : null),
                    settings: safeSettings(await settings()),
                    capabilities,
                    demo: Boolean(context.demo)
                });
            },

            async login(payload, context)

            {
                if (!context.userId || !context.verifiedPhone)
                {
                    fail('PHONE_VERIFICATION_REQUIRED', '请授权微信手机号验证');
                }
                const access = await ownerAccess.prepareLogin(context);
                context = access.context;
                if (access.owner)
                {
                    await domain.initializeOwnerCatalog(repository, clock());
                }
                const existing = await repository.get('users', context.userId);
                if (existing && existing.disabled) fail('ACCOUNT_DISABLED', '此账户已注销或停用，请联系平台处理');
                const phone = String(context.verifiedPhone);
                const user = Object.assign(
                {
                    id: context.userId,
                    roles: [],
                    verificationStatus: 'unverified',
                    campus: defaultSettings.campus,
                    createdAt: clock()
                }, existing ||
                {
                },
                {
                    nickname: cleanText(payload.nickname || existing && existing.nickname || '校内用户', 24, true),
                    phone,
                    phoneMasked: phone.slice(0, 3) + '****' + phone.slice(-4),
                    phoneVerified: true,
                    openid: context.openid || existing && existing.openid || '',
                    updatedAt: clock()
                });
                if (ownerAccess.enabled)
                {
                    user.roles = access.owner ? roles.slice() : [];
                    user.ownerAdministrator = access.owner;
                    if (user.id === 'platformOwner')
                    {
                        user.ownerBindingPending = !access.owner;
                    }
                    if (access.owner)
                    {
                        user.verificationStatus = 'approved';
                        user.verificationReason = '平台负责人微信身份与指定手机号已核验';
                        user.identityType = 'operator';
                    }
                }
                await repository.set('users', user.id, user);
                return (
                {
                    user: safeUser(await ownerAccess.authorize(user, context))
                });
            },

            async getAdminAccess(payload, context)
            {
                const user = context.userId && await repository.get('users', context.userId);
                return ownerAccess.describe(user, context);
            },

            async adminSyncOwnerCatalog(payload, context)
            {
                const user = await actor(context, false);
                requireRole(user, 'admin');
                const result = await domain.initializeOwnerCatalog(repository, clock());
                await audit(user, 'initializeOwnerCatalog', user.id);
                return result;
            },

            async getCatalog(payload, context)

            {
                const user = context.userId && await repository.get('users', context.userId);
                const verified = Boolean(!payload.forcePublic && user && !user.disabled && user.phoneVerified && user.verificationStatus === 'approved');
                const hasFilters = payload.query || payload.category || payload.startAt || payload.endAt || payload.minPriceCents !== undefined || payload.maxPriceCents !== undefined || payload.sort;
                if (!verified && hasFilters)
                {
                    fail('VERIFICATION_REQUIRED', '请先登录验证');
                }
                let items = await repository.list('items',
                {
                    status: 'approved'
                });
                const categories = Array.from(new Set(items.map((item) => item.category).filter(Boolean)));
                if (verified)
                {
                    const search = String(payload.query || '').toLowerCase();
                    items = items.filter((item) =>
                    {
                        return (!search || (item.title + ' ' + item.model + ' ' + item.description).toLowerCase().includes(search)) && (!payload.category || payload.category === '全部' || item.category === payload.category) && (payload.minPriceCents === undefined || item.dailyRentCents >= Number(payload.minPriceCents)) && (payload.maxPriceCents === undefined || item.dailyRentCents <= Number(payload.maxPriceCents));
                    });
                    if (payload.startAt && payload.endAt)
                    {
                        items = items.filter((item) =>
                        {
                            try
                            {
                                domain.assertAvailable(item, Number(payload.startAt), Number(payload.endAt), activeOccupancies(item, clock()), null, clock());
                                return true;
                            }
                            catch (error)
                            {
                                return false;
                            }
                        });
                    }
                    if (payload.sort === 'priceAsc')
                    {
                        items.sort((a, b) => a.dailyRentCents - b.dailyRentCents);
                    }
                    else if (payload.sort === 'priceDesc')
                    {
                        items.sort((a, b) => b.dailyRentCents - a.dailyRentCents);
                    }
                    else
                    {
                        items.sort((a, b) => b.createdAt - a.createdAt);
                    }
                }
                return (
                {
                    items: items.map((item) => itemView(item, verified, false)),
                    verified,
                    categories
                });
            },

            async getItem(payload, context)

            {
                const user = await actor(context, true);
                const item = await repository.get('items', payload.itemId);
                if (!item || (item.status !== 'approved' && item.ownerId !== user.id && !staff(user, 'reviewer')))
                {
                    fail('NOT_FOUND', '设备不存在或暂未上架');
                }
                return (
                {
                    item: itemView(item, true, item.ownerId === user.id || staff(user, 'reviewer')),
                    availability: clone(activeOccupancies(item, clock()).map((entry) => (
                    {
                        startAt: entry.startAt,
                        endAt: entry.endAt
                    }))),
                    verified: true
                });
            },

            async submitVerification(payload, context)

            {
                const user = await actor(context, false);
                if (!user.phoneVerified)
                {
                    fail('PHONE_VERIFICATION_REQUIRED', '请先验证手机号');
                }
                const proofFiles = files(payload.proofFiles || [], user.id, 'verification', context);
                if (!proofFiles.length || !['student', 'staff', 'worker', 'other'].includes(payload.identityType))
                {
                    fail('INVALID_VERIFICATION', '请上传校内身份证明并选择身份');
                }
                if (payload.ageBand === 'minor' && !payload.guardianConsent)
                {
                    fail('GUARDIAN_REQUIRED', '请补充监护同意或代理安排');
                }
                const request =
                {
                    id: user.id,
                    userId: user.id,
                    realName: cleanText(payload.realName, 40, true),
                    identityType: payload.identityType,
                    proofFiles,
                    ageBand: payload.ageBand === 'minor' ? 'minor' : 'adult',
                    guardianConsent: payload.ageBand === 'minor' ? cleanText(payload.guardianConsent, 1000, true) : '',
                    status: 'pending',
                    createdAt: clock()
                };
                await repository.set('verifications', user.id, request);
                user.verificationStatus = 'pending';
                user.identityType = request.identityType;
                user.ageBand = request.ageBand;
                user.verificationReason = '';
                await repository.set('users', user.id, user);
                return (
                {
                    user: safeUser(user)
                });
            },

            async saveItem(payload, context)

            {
                const user = await actor(context, true);
                const input = Object.assign(
                {
                }, payload.item || payload);
                const id = input.id || input.itemId || createId('item');
                const current = await repository.get('items', id);
                if (current && current.ownerId !== user.id)
                {
                    fail('FORBIDDEN', '只能编辑自己的设备');
                }
                const item = Object.assign(
                {
                }, current ||
                {
                },
                {
                    id,
                    ownerId: user.id,
                    title: cleanText(input.title, 80, true),
                    category: cleanText(input.category || '其他', 40, true),
                    model: cleanText(input.model, 80, false),
                    description: cleanText(input.description, 2000, true),
                    condition: cleanText(input.condition, 500, true),
                    serialNumber: cleanText(input.serialNumber, 100, false),
                    accessories: cleanText(input.accessories, 500, false),
                    existingDamage: cleanText(input.existingDamage, 1000, false),
                    images: files(input.images || [], user.id, 'item', context),
                    dailyRentCents: Number(input.dailyRentCents),
                    weeklyRentCents: input.weeklyRentCents === undefined ? current && current.weeklyRentCents : input.weeklyRentCents === null ? null : Number(input.weeklyRentCents),
                    weeklyPricingMode: input.weeklyPricingMode || current && current.weeklyPricingMode || 'bestPrice',
                    depositCents: Number(input.depositCents),
                    unavailable: Array.isArray(input.unavailable) ? clone(input.unavailable).slice(0, 200) : [],
                    status: payload.submit || input.submit ? 'pending' : 'draft',
                    reviewReason: '',
                    createdAt: current && current.createdAt || clock(),
                    updatedAt: clock(),
                    occupancies: current && current.occupancies || []
                });
                domain.validateItemPricing(item);
                domain.normalizeUnavailable(item.unavailable);
                delete item.approvedAt;
                item.lastReviewApproved = false;
                if (!item.images.length)
                {
                    fail('IMAGES_REQUIRED', '请至少上传一张设备照片');
                }
                await repository.transaction(async (tx) =>
                {
                    const latest = await tx.get('items', id);
                    if (latest && latest.ownerId !== user.id) fail('FORBIDDEN', '只能编辑自己的设备');
                    item.occupancies = latest && latest.occupancies || [];
                    await tx.set('items', id, item);
                });
                return (
                {
                    item: itemView(item, true, true)
                });
            },

            async listMyItems(payload, context)

            {
                const user = await actor(context, false);
                return (
                {
                    items: (await repository.list('items',
                    {
                        ownerId: user.id
                    })).map((item) => itemView(item, true, true))
                });
            },

            async setItemStatus(payload, context)

            {
                const user = await actor(context, false);
                const item = await repository.get('items', payload.itemId);
                if (!item || item.ownerId !== user.id)
                {
                    fail('FORBIDDEN', '只能管理自己的设备');
                }
                const restoringApproved = payload.status === 'approved' && user.ownerAdministrator === true && item.status === 'paused' && item.lastReviewApproved !== false && Boolean(item.approvedAt || item.ownerConfigured && item.sourceConfirmed);
                if (!['paused', 'pending'].includes(payload.status) && !restoringApproved)
                {
                    fail('INVALID_STATUS', '请通过审核后上架');
                }
                item.status = payload.status;
                item.updatedAt = clock();
                await repository.transaction(async (tx) =>
                {
                    const latest = await tx.get('items', item.id);
                    if (!latest || latest.ownerId !== user.id) fail('FORBIDDEN', '只能管理自己的设备');
                    if (restoringApproved)
                    {
                        if (latest.status !== 'paused' || latest.lastReviewApproved === false || !Boolean(latest.approvedAt || latest.ownerConfigured && latest.sourceConfirmed)) fail('INVALID_STATUS', '设备需要重新审核，请刷新后重试');
                        domain.validateItemPricing(latest);
                        latest.approvedAt = latest.approvedAt || clock();
                    }
                    latest.status = item.status;
                    latest.updatedAt = clock();
                    await tx.set('items', latest.id, latest);
                });
                return (
                {
                    item: itemView(item, true, true)
                });
            },

            async quoteOrder(payload, context)

            {
                const result = await quote(payload, context);
                return (
                {
                    quote: result.quote,
                    item: itemView(result.item, true, false),
                    slots: result.cfg.serviceHours
                });
            },

            async createOrder(payload, context)

            {
                if (payload.agreementAccepted !== true)
                {
                    fail('AGREEMENT_REQUIRED', '请阅读并确认租赁合同和平台服务协议');
                }
                const result = await quote(payload, context);
                const orderId = createId('order');
                const order = await repository.transaction(async (tx) =>
                {
                    const borrower = await tx.get('users', result.user.id);
                    const owner = await tx.get('users', result.item.ownerId);
                    if (!borrower || borrower.disabled || !owner || owner.disabled) fail('ACCOUNT_DISABLED', '交易账户状态已变化，请重新确认');
                    const item = await tx.get('items', result.item.id);
                    if (!item || item.status !== 'approved')
                    {
                        fail('ITEM_UNAVAILABLE', '设备暂不可预约');
                    }
                    domain.assertAvailable(item, result.startAt, result.endAt, activeOccupancies(item, clock()), null, clock());
                    const currentQuote = domain.buildQuote(item, result.startAt, result.endAt, result.quote.couponCents || 0);
                    const deadline = domain.getOwnerConfirmDeadline(clock(), result.startAt, result.cfg);
                    const created =
                    {
                        id: orderId,
                        itemId: item.id,
                        itemTitle: item.title,
                        itemImage: item.images[0] || '',
                        ownerId: item.ownerId,
                        borrowerId: result.user.id,
                        startAt: result.startAt,
                        endAt: result.endAt,
                        originalEndAt: result.endAt,
                        dailyRentCents: item.dailyRentCents,
                        weeklyRentCents: currentQuote.weeklyRentCents,
                        weeklyPricingMode: currentQuote.weeklyPricingMode,
                        quote: currentQuote,
                        status: 'pendingOwner',
                        paymentStatus: 'unpaid',
                        depositStatus: 'unpaid',
                        settlementStatus: 'notEligible',
                        custodyStatus: 'owner',
                        ownerConfirmDeadline: deadline,
                        serviceHours: result.cfg.serviceHours,
                        agreementVersion: result.cfg.agreementVersion,
                        borrowerAgreementAt: clock(),
                        createdAt: clock(),
                        events: []
                    };
                    if (result.claim)
                    {
                        const claim = await tx.get('couponClaims', result.claim.id);
                        if (!claim || claim.status !== 'available' || claim.expiresAt <= clock())
                        {
                            fail('COUPON_UNAVAILABLE', '优惠券已被使用或失效');
                        }
                        claim.status = 'reserved';
                        claim.orderId = orderId;
                        created.couponClaimId = claim.id;
                        await tx.set('couponClaims', claim.id, claim);
                    }
                    await holdSlots(tx, created, false);
                    item.occupancies = activeOccupancies(item, clock()).concat(
                    {
                        orderId,
                        startAt: created.startAt,
                        endAt: created.endAt,
                        status: 'pendingOwner',
                        expiresAt: deadline
                    });
                    await tx.set('items', item.id, item);
                    event(created, 'created', result.user.id);
                    await tx.set('orders', orderId, created);
                    return created;
                });
                await notify(order.ownerId, 'reservation', order, '收到租赁申请，请确认档期');
                return (
                {
                    order: safeOrder(order, result.user)
                });
            },

            async listOrders(payload, context)

            {
                const user = await actor(context, false);
                const filter = payload.role === 'owner' ?
                {
                    ownerId: user.id
                } :
                {
                    borrowerId: user.id
                };
                let orders = await repository.list('orders', filter);
                if (payload.status && payload.status !== 'all')
                {
                    orders = orders.filter((order) => order.status === payload.status);
                }
                orders.sort((a, b) => b.createdAt - a.createdAt);
                return (
                {
                    orders: orders.map((order) => safeOrder(order, user))
                });
            },

            async getOrder(payload, context)

            {
                const result = await orderFor(payload, context);
                const item = await repository.get('items', result.order.itemId);
                const actions = domain.getOrderActions(result.order, result.user);
                const order = result.order;
                const user = result.user;
                if (order.ownerId === user.id && order.status === 'pendingOwner') actions.push('accept', 'reject');
                if (order.borrowerId === user.id && order.status === 'pendingPayment') actions.push('pay');
                if (['pendingOwner', 'pendingPayment', 'pendingDropoff', 'pendingPickup'].includes(order.status)) actions.push('cancel');
                if (order.borrowerId === user.id && order.status === 'renting') actions.push('extend', 'return');
                if (order.ownerId === user.id && order.status === 'pendingResolution') actions.push('confirmInspection');
                if (order.extension && order.extension.status === 'pendingOwner' && order.ownerId === user.id) actions.push('respondExtension');
                if (order.extension && order.extension.status === 'pendingPayment' && order.borrowerId === user.id) actions.push('payExtension');
                if (order.ownerId === user.id && order.status === 'cancelled' && order.custodyStatus === 'platformBeforePickup') actions.push('ownerCollect');
                const credentials = (await repository.list('credentials',
                {
                    orderId: order.id
                })).filter((credential) => credential.userId === user.id && credential.expiresAt > clock() && !credential.usedAt).map((credential) => (
                {
                    purpose: credential.purpose,
                    expiresAt: credential.expiresAt
                }));
                return (
                {
                    order: safeOrder(order, user),
                    item: itemView(item, true, item && item.ownerId === user.id),
                    actions,
                    credentials
                });
            },

            async acceptOrder(payload, context)

            {
                const user = await actor(context, false);
                const updated = await transition(payload.orderId, user, async (order, tx) =>
                {
                    if (order.ownerId !== user.id || order.status !== 'pendingOwner') fail('INVALID_STATE', '当前订单不能接单');
                    if (order.ownerConfirmDeadline <= clock()) fail('ORDER_EXPIRED', '确认时限已过，请重新预约');
                    if (payload.accept && payload.agreementAccepted !== true) fail('AGREEMENT_REQUIRED', '请确认该订单租期、费用和租赁合同');
                    if (!payload.accept)
                    {
                        order.status = 'rejected';
                        order.reason = cleanText(payload.reason || '出租人暂无法提供设备', 500, true);
                        await releaseHold(tx, order);
                    }
                    else
                    {
                        order.status = 'pendingPayment';
                        order.ownerAgreementAt = clock();
                        order.paymentDeadline = Math.min(clock() + 15 * 60000, order.startAt);
                        const item = await tx.get('items', order.itemId);
                        const hold = (item.occupancies || []).find((entry) => entry.orderId === order.id);
                        if (!hold) fail('HOLD_EXPIRED', '设备档期占用已失效');
                        hold.status = 'pendingPayment';
                        hold.expiresAt = order.paymentDeadline;
                        await tx.set('items', item.id, item);
                    }
                    event(order, payload.accept ? 'accepted' : 'rejected', user.id);
                });
                await notify(updated.borrowerId, 'reservation', updated, payload.accept ? '出租人已确认，请在15分钟内付款' : '出租人未接受本次预约');
                return (
                {
                    order: safeOrder(updated, user)
                });
            },

            async payOrder(payload, context)

            {
                const result = await orderFor(payload, context);
                const order = result.order;
                if (order.borrowerId !== result.user.id || order.status !== 'pendingPayment' || order.paymentDeadline <= clock()) fail('INVALID_STATE', '订单不能付款或付款时限已过');
                if (!payment.createPayment) fail('PAYMENT_NOT_CONFIGURED', '尚未配置正式支付通道，请勿转账至个人账户');
                const receipt = await payment.createPayment(
                {
                    order,
                    user: result.user,
                    idempotencyKey: order.id
                });
                let updated = order;
                if (receipt.status === 'paid' && context.demo)
                {
                    updated = await completePayment(order.id, Object.assign(
                    {
                        amountCents: order.quote.payableCents
                    }, receipt),
                    {
                        trustedPayment: true
                    });
                }
                return (
                {
                    order: safeOrder(updated, result.user),
                    requiresPayment: receipt.status !== 'paid',
                    paymentParams: receipt.paymentParams || null
                });
            },

            async cancelOrder(payload, context)

            {
                const result = await orderFor(payload, context);
                const updated = await transition(payload.orderId, result.user, async (order, tx) =>
                {
                    if (order.ownerId !== result.user.id && order.borrowerId !== result.user.id) requireRole(result.user, 'operator');
                    if (!['pendingOwner', 'pendingPayment', 'pendingDropoff', 'pendingPickup'].includes(order.status)) fail('INVALID_STATE', '设备已领取，请通过归还或售后处理');
                    order.status = 'cancelled';
                    order.cancelledAt = clock();
                    order.reason = cleanText(payload.reason || '用户取消预约', 500, true);
                    if (order.paymentStatus === 'paid')
                    {
                        order.rentRefundStatus = 'pending';
                    }
                    else
                    {
                        order.paymentStatus = 'closed';
                    }
                    await releaseHold(tx, order);
                    event(order, 'cancelled', result.user.id, order.reason);
                });
                await notify(updated.ownerId === result.user.id ? updated.borrowerId : updated.ownerId, 'cancellation', updated, '租赁预约已取消');
                return (
                {
                    order: safeOrder(updated, result.user)
                });
            },

            async requestExtension(payload, context)

            {
                const user = await actor(context, true);
                const cfg = await settings();
                const updated = await transition(payload.orderId, user, async (order, tx) =>
                {
                    if (order.borrowerId !== user.id || order.status !== 'renting' || payload.agreementAccepted !== true) fail('INVALID_STATE', '当前订单不能申请续租');
                    if (order.endAt - clock() < 12 * 3600000) fail('EXTENSION_TOO_LATE', '续租需至少提前12小时申请');
                    if (order.extension && ['pendingOwner', 'pendingPayment'].includes(order.extension.status)) fail('EXTENSION_EXISTS', '已有续租申请待处理');
                    const item = await tx.get('items', order.itemId);
                    const endAt = Number(payload.endAt);
                    if (!domain.isServiceSlot(endAt, cfg) || endAt <= order.endAt) fail('INVALID_RENTAL_WINDOW', '请选择有效的归还时间');
                    domain.assertAvailable(item, order.endAt, endAt, activeOccupancies(item, clock()), order.id, clock());
                    order.extension =
                    {
                        id: createId('extension'),
                        startAt: order.endAt,
                        endAt,
                        quote: domain.buildQuote(
                        {
                            dailyRentCents: order.dailyRentCents,
                            weeklyRentCents: order.quote.weeklyRentCents,
                            weeklyPricingMode: order.quote.weeklyPricingMode,
                            depositCents: 0
                        }, order.endAt, endAt, 0),
                        status: 'pendingOwner',
                        requestedAt: clock()
                    };
                    event(order, 'extensionRequested', user.id);
                });
                await notify(updated.ownerId, 'extension', updated, '收到续租申请，请确认后续档期');
                return (
                {
                    order: safeOrder(updated, user),
                    extension: updated.extension
                });
            },

            async respondExtension(payload, context)

            {
                const user = await actor(context, false);
                const updated = await transition(payload.orderId, user, async (order, tx) =>
                {
                    if (order.ownerId !== user.id || !order.extension || order.extension.status !== 'pendingOwner') fail('INVALID_STATE', '没有待确认的续租申请');
                    order.extension.status = payload.accept ? 'pendingPayment' : 'rejected';
                    if (payload.accept)
                    {
                        const item = await tx.get('items', order.itemId);
                        domain.assertAvailable(item, order.endAt, order.extension.endAt, activeOccupancies(item, clock()), order.id, clock());
                        if (order.endAt <= clock()) fail('EXTENSION_TOO_LATE', '原租期已结束，不能确认续租');
                        order.extension.paymentDeadline = Math.min(clock() + 15 * 60000, order.endAt);
                        await holdSlots(tx, Object.assign(
                        {
                        }, order,
                        {
                            endAt: order.extension.endAt
                        }), false);
                        const hold = (item.occupancies || []).find((entry) => entry.orderId === order.id);
                        hold.reservedEndAt = order.extension.endAt;
                        hold.endAt = order.extension.endAt;
                        await tx.set('items', item.id, item);
                    }
                    event(order, payload.accept ? 'extensionAccepted' : 'extensionRejected', user.id);
                });
                await notify(updated.borrowerId, 'extension', updated, payload.accept ? '续租已确认，请补付费用' : '本次续租未获确认');
                return (
                {
                    order: safeOrder(updated, user)
                });
            },

            async payExtension(payload, context)

            {
                const result = await orderFor(payload, context);
                const order = result.order;
                if (order.borrowerId !== result.user.id || !order.extension || order.extension.status !== 'pendingPayment' || order.extension.paymentDeadline <= clock()) fail('INVALID_STATE', '续租不能付款或已超时');
                if (!payment.createPayment) fail('PAYMENT_NOT_CONFIGURED', '尚未配置正式支付通道');
                const extensionOrder = Object.assign(
                {
                }, order,
                {
                    id: order.extension.id,
                    quote: order.extension.quote
                });
                const receipt = await payment.createPayment(
                {
                    order: extensionOrder,
                    user: result.user,
                    idempotencyKey: extensionOrder.id,
                    parentOrderId: order.id,
                    extensionId: order.extension.id
                });
                let updated = order;
                if (receipt.status === 'paid' && context.demo)
                {
                    updated = await handlers.confirmExtensionPayment(
                    {
                        orderId: order.id,
                        extensionId: order.extension.id,
                        amountCents: order.extension.quote.payableCents,
                        transactionId: receipt.transactionId
                    },
                    {
                        trustedPayment: true
                    });
                    updated = updated.order;
                }
                return (
                {
                    order: safeOrder(updated, result.user),
                    paymentParams: receipt.paymentParams || null,
                    requiresPayment: receipt.status !== 'paid'
                });
            },

            async confirmExtensionPayment(payload, context)

            {
                if (!context.trustedPayment) fail('FORBIDDEN', '仅可信支付回调可确认续租');
                if (typeof payload.transactionId !== 'string' || !payload.transactionId) fail('INVALID_PAYMENT_RECEIPT', '续租支付流水不能为空');
                const updated = await repository.transaction(async (tx) =>
                {
                    const order = await tx.get('orders', payload.orderId);
                    if (!order || !order.extension) fail('NOT_FOUND', '续租申请不存在');
                    if (payload.extensionId !== order.extension.id) fail('EXTENSION_PAYMENT_MISMATCH', '支付记录与当前续租申请不匹配');
                    if (['paid', 'paidAfterClose'].includes(order.extension.status))
                    {
                        if (order.extension.transactionId !== payload.transactionId) fail('PAYMENT_TRANSACTION_MISMATCH', '续租支付流水与已确认流水不一致');
                        return order;
                    }
                    if (Number(payload.amountCents) !== order.extension.quote.payableCents) fail('PAYMENT_AMOUNT_MISMATCH', '续租支付金额不一致');
                    if (order.status !== 'renting' || order.extension.status !== 'pendingPayment' || order.extension.paymentDeadline <= clock())
                    {
                        order.extension.status = 'paidAfterClose';
                        order.extension.transactionId = payload.transactionId;
                        order.lateExtensionRefundCents = (order.lateExtensionRefundCents || 0) + order.extension.quote.payableCents;
                        order.rentRefundStatus = 'pending';
                        const item = await tx.get('items', order.itemId);
                        const hold = item && (item.occupancies || []).find((entry) => entry.orderId === order.id);
                        if (hold)
                        {
                            await holdSlots(tx, Object.assign(
                            {
                            }, order,
                            {
                                startAt: order.extension.endAt,
                                endAt: order.extension.endAt
                            }), true);
                            hold.endAt = order.endAt;
                            delete hold.reservedEndAt;
                            await tx.set('items', item.id, item);
                        }
                        event(order, 'lateExtensionRefundRequired', 'system');
                        await tx.set('orders', order.id, order);
                        return order;
                    }
                    order.extension.status = 'paid';
                    order.extension.transactionId = payload.transactionId;
                    order.endAt = order.extension.endAt;
                    order.extensionQuotes = (order.extensionQuotes || []).concat(order.extension.quote);
                    order.extensionPayments = (order.extensionPayments || []).concat(
                    {
                        id: order.extension.id,
                        startAt: order.extension.startAt,
                        endAt: order.extension.endAt,
                        quote: order.extension.quote,
                        transactionId: payload.transactionId
                    });
                    const oldEndAt = order.extension.startAt;
                    const item = await tx.get('items', order.itemId);
                    const hold = item && (item.occupancies || []).find((entry) => entry.orderId === order.id);
                    if (!hold) fail('HOLD_EXPIRED', '设备占用记录不存在，需平台核对');
                    hold.endAt = order.endAt;
                    delete hold.reservedEndAt;
                    await holdSlots(tx, Object.assign(
                    {
                    }, order,
                    {
                        startAt: oldEndAt,
                        endAt: oldEndAt
                    }), true);
                    await holdSlots(tx, order, false);
                    await tx.set('items', item.id, item);
                    event(order, 'extensionPaid', 'system');
                    await tx.set('orders', order.id, order);
                    return order;
                });
                return (
                {
                    order: updated
                });
            },

            async getCredential(payload, context)

            {
                const result = await orderFor(payload, context);
                const purpose = payload.purpose;
                const ownerPurposes = ['ownerDrop', 'ownerCollect'];
                const expected = ownerPurposes.includes(purpose) ? result.order.ownerId : result.order.borrowerId;
                if (expected !== result.user.id) fail('FORBIDDEN', '凭证仅本人可查看');
                if (purpose === 'ownerCollect' && result.order.custodyStatus === 'collected') fail('INVALID_STATE', '设备已取回');
                const cancelledCollection = purpose === 'ownerCollect' && result.order.status === 'cancelled' && result.order.custodyStatus === 'platformBeforePickup';
                domain.validateHandoff(cancelledCollection ? Object.assign(
                {
                }, result.order,
                {
                    status: 'pendingResolution'
                }) : result.order, purpose);
                const id = result.order.id + '_' + purpose;
                const code = security.randomToken();
                const credential =
                {
                    id,
                    orderId: result.order.id,
                    userId: result.user.id,
                    purpose,
                    codeHash: security.hash(code),
                    expiresAt: clock() + 30 * 60000,
                    createdAt: clock()
                };
                await repository.set('credentials', id, credential);
                return (
                {
                    credential:
                    {
                        code,
                        purpose,
                        expiresAt: credential.expiresAt
                    }
                });
            },

            async recordHandoff(payload, context)

            {
                const user = await actor(context, false);
                requireRole(user, 'operator');
                if (payload.accessoriesChecked !== true || payload.conditionChecked !== true) fail('CHECKLIST_REQUIRED', '请完成配件和状态检查');
                const evidence = files(payload.proofFiles || [], user.id, 'evidence', context);
                if (!evidence.length) fail('EVIDENCE_REQUIRED', '请上传交接验机照片');
                const updated = await transition(payload.orderId, user, async (order, tx) =>
                {
                    if (payload.purpose === 'ownerCollect' && order.custodyStatus === 'collected') fail('INVALID_STATE', '设备已取回');
                    if (payload.purpose === 'borrowerPickup' && clock() < order.startAt) fail('PICKUP_TOO_EARLY', '尚未到预约领取时间');
                    const cancelledCollection = payload.purpose === 'ownerCollect' && order.status === 'cancelled' && order.custodyStatus === 'platformBeforePickup';
                    domain.validateHandoff(cancelledCollection ? Object.assign(
                    {
                    }, order,
                    {
                        status: 'pendingResolution'
                    }) : order, payload.purpose);
                    const credential = await tx.get('credentials', order.id + '_' + payload.purpose);
                    if (!credential || credential.expiresAt <= clock() || credential.usedAt || credential.codeHash !== security.hash(String(payload.code || ''))) fail('INVALID_CREDENTIAL', '凭证无效、已使用或已过期');
                    const expectedId = ['ownerDrop', 'ownerCollect'].includes(payload.purpose) ? order.ownerId : order.borrowerId;
                    if (credential.userId !== expectedId || credential.purpose !== payload.purpose) fail('INVALID_CREDENTIAL', '交接人员或用途不匹配');
                    credential.usedAt = clock();
                    credential.usedBy = user.id;
                    await tx.set('credentials', credential.id, credential);
                    order.handoffs = (order.handoffs || []).concat(
                    {
                        purpose: payload.purpose,
                        at: clock(),
                        operatorId: user.id,
                        proofFiles: evidence,
                        notes: cleanText(payload.notes, 1000, false),
                        accessoriesChecked: true,
                        conditionChecked: true
                    });
                    if (payload.purpose === 'ownerDrop')
                    {
                        order.status = 'pendingPickup';
                        order.custodyStatus = 'platformBeforePickup';
                    }
                    if (payload.purpose === 'borrowerPickup')
                    {
                        order.status = 'renting';
                        order.actualPickedAt = clock();
                        order.custodyStatus = 'borrower';
                        const item = await tx.get('items', order.itemId);
                        const hold = item && (item.occupancies || []).find((entry) => entry.orderId === order.id);
                        if (hold)
                        {
                            hold.status = 'renting';
                            await tx.set('items', item.id, item);
                        }
                    }
                    if (payload.purpose === 'borrowerReturn')
                    {
                        order.status = 'pendingInspection';
                        order.actualReturnedAt = clock();
                        order.custodyStatus = 'platformAfterReturn';
                        order.inspectionDueAt = clock() + 24 * 3600000;
                        const original = Object.assign(
                        {
                        }, order,
                        {
                            endAt: order.originalEndAt || order.endAt
                        });
                        const final = domain.calculateEarlyReturn(original, clock());
                        const segments = [final];
                        for (const extension of order.extensionPayments || [])
                        {
                            segments.push(clock() <= extension.startAt ?
                            {
                                refundCents: extension.quote.payableCents,
                                ownerReceivableCents: 0,
                                feeBps: extension.quote.feeBps
                            } : domain.calculateEarlyReturn(
                            {
                                startAt: extension.startAt,
                                endAt: extension.endAt,
                                quote: extension.quote
                            }, clock()));
                        }
                        order.earlyReturnCalculation =
                        {
                            segments
                        };
                        order.earlyRefundCents = segments.reduce((total, segment) => total + segment.refundCents, 0);
                        order.finalOwnerReceivableCents = segments.reduce((total, segment) => total + segment.ownerReceivableCents, 0);
                        const item = await tx.get('items', order.itemId);
                        const hold = item && (item.occupancies || []).find((entry) => entry.orderId === order.id);
                        if (hold)
                        {
                            hold.status = 'returned';
                            hold.endAt = clock();
                            await tx.set('items', item.id, item);
                        }
                        order.overdueCents = domain.calculateOverdue(order.dailyRentCents, order.endAt, clock());
                    }
                    if (payload.purpose === 'ownerCollect')
                    {
                        order.custodyStatus = 'collected';
                        order.ownerCollectedAt = clock();
                        if (['refunded', 'notRequired'].includes(order.depositStatus) && order.settlementStatus === 'succeeded') order.status = 'completed';
                        await releaseHold(tx, order);
                    }
                    event(order, payload.purpose, user.id);
                });
                await notify(updated.borrowerId, 'handoff', updated, payload.purpose === 'ownerDrop' ? '设备已接收，可以按预约领取' : '交接记录已更新');
                await notify(updated.ownerId, 'handoff', updated, payload.purpose === 'borrowerReturn' ? '设备已归还，平台将安排验机' : '交接记录已更新');
                return (
                {
                    order: safeOrder(updated, user)
                });
            },

            async inspectReturn(payload, context)

            {
                const user = await actor(context, false);
                requireRole(user, 'operator');
                const proofFiles = files(payload.proofFiles || [], user.id, 'evidence', context);
                if (!proofFiles.length) fail('EVIDENCE_REQUIRED', '请上传归还验机照片');
                const updated = await transition(payload.orderId, user, async (order) =>
                {
                    if (order.status !== 'pendingInspection') fail('INVALID_STATE', '订单尚未到归还验机阶段');
                    if (!['passed', 'disputed'].includes(payload.result)) fail('INVALID_RESULT', '请选择验收结果');
                    order.status = 'pendingResolution';
                    order.inspectionAt = clock();
                    order.inspectionDeadline = clock() + 24 * 3600000;
                    order.inspectionResult = payload.result;
                    order.inspectionNotes = cleanText(payload.notes, 2000, true);
                    order.inspectionProofFiles = proofFiles;
                    order.disputedCents = payload.result === 'disputed' ? Number(payload.disputedCents || 0) : 0;
                    if (!Number.isSafeInteger(order.disputedCents) || order.disputedCents < 0 || order.disputedCents > order.quote.depositCents) fail('INVALID_DISPUTE_AMOUNT', '争议押金金额不正确');
                    order.depositStatus = order.disputedCents ? 'disputed' : order.quote.depositCents ? 'pendingRefund' : 'notRequired';
                    order.settlementStatus = 'pending';
                    event(order, 'returnInspected', user.id, payload.result);
                });
                await notify(updated.ownerId, 'inspection', updated, '归还验机已完成，请在24小时内核对');
                await notify(updated.borrowerId, 'inspection', updated, '归还验机已完成，可查看结果和退款状态');
                return (
                {
                    order: safeOrder(updated, user)
                });
            },

            async confirmInspection(payload, context)

            {
                const result = await orderFor(payload, context);
                const updated = await transition(payload.orderId, result.user, async (order) =>
                {
                    if (order.ownerId !== result.user.id || order.status !== 'pendingResolution') fail('FORBIDDEN', '只有出租人可确认验收');
                    if (order.disputedCents) fail('DISPUTE_PENDING', '请先通过平台处理已有争议');
                    order.inspectionConfirmedAt = clock();
                    event(order, 'inspectionConfirmed', result.user.id);
                });
                return (
                {
                    order: safeOrder(updated, result.user)
                });
            },

            async listMessages(payload, context)

            {
                const user = await actor(context, false);
                const messages = await repository.list('messages',
                {
                    userId: user.id
                });
                messages.sort((a, b) => b.createdAt - a.createdAt);
                return (
                {
                    messages
                });
            },

            async markMessageRead(payload, context)

            {
                const user = await actor(context, false);
                const message = await repository.get('messages', payload.messageId);
                if (!message || message.userId !== user.id) fail('FORBIDDEN', '无权处理此消息');
                message.read = true;
                await repository.set('messages', message.id, message);
                return (
                {
                    message
                });
            },

            async createTicket(payload, context)

            {
                const user = await actor(context, false);
                if (payload.orderId)
                {
                    authorizeOrder(await repository.get('orders', payload.orderId), user);
                }
                const ticket =
                {
                    id: createId('ticket'),
                    userId: user.id,
                    orderId: payload.orderId || '',
                    type: cleanText(payload.type || '咨询', 40, true),
                    status: 'open',
                    createdAt: clock(),
                    updatedAt: clock(),
                    messages: [
                    {
                        id: createId('reply'),
                        sender: 'user',
                        content: cleanText(payload.content, 2000, true),
                        files: files(payload.files || [], user.id, 'evidence', context),
                        at: clock()
                    }]
                };
                await repository.set('tickets', ticket.id, ticket);
                return (
                {
                    ticket
                });
            },

            async listTickets(payload, context)

            {
                const user = await actor(context, false);
                const tickets = await repository.list('tickets',
                {
                    userId: user.id
                });
                tickets.sort((a, b) => b.updatedAt - a.updatedAt);
                return (
                {
                    tickets
                });
            },

            async getTicket(payload, context)

            {
                const user = await actor(context, false);
                const ticket = await repository.get('tickets', payload.ticketId);
                if (!ticket || (ticket.userId !== user.id && !staff(user, 'support'))) fail('FORBIDDEN', '无权查看此工单');
                return (
                {
                    ticket
                });
            },

            async replyTicket(payload, context)

            {
                const user = await actor(context, false);
                const ticket = await repository.get('tickets', payload.ticketId);
                if (!ticket || (ticket.userId !== user.id && !staff(user, 'support'))) fail('FORBIDDEN', '无权回复此工单');
                ticket.messages.push(
                {
                    id: createId('reply'),
                    sender: staff(user, 'support') ? 'platform' : 'user',
                    content: cleanText(payload.content, 2000, true),
                    files: files(payload.files || [], user.id, 'evidence', context),
                    at: clock()
                });
                ticket.updatedAt = clock();
                ticket.status = 'open';
                await repository.set('tickets', ticket.id, ticket);
                return (
                {
                    ticket
                });
            },

            async getRules(payload)

            {
                const type = ['privacy', 'service'].includes(payload.type) ? payload.type : 'rental';
                return (
                {
                    title:
                    {
                        privacy: '隐私保护说明',
                        service: '平台服务协议',
                        rental: '租赁与收费规则'
                    } [type],
                    content: ruleTexts[type],
                    version: 'owner-catalog-v2'
                });
            },

            async getCoupons(payload, context)

            {
                const user = await actor(context, true);
                const cfg = await settings();
                if (!cfg.couponsEnabled) return (
                {
                    coupons: [],
                    enabled: false
                });
                const available = (await repository.list('coupons',
                {
                    active: true
                })).filter((coupon) => coupon.expiresAt > clock());
                const claims = await repository.list('couponClaims',
                {
                    userId: user.id
                });
                return (
                {
                    coupons: available.map((coupon) => Object.assign(
                    {
                    }, coupon,
                    {
                        claim: claims.find((claim) => claim.couponId === coupon.id) || null
                    })),
                    enabled: true
                });
            },

            async claimCoupon(payload, context)

            {
                const user = await actor(context, true);
                const cfg = await settings();
                if (!cfg.couponsEnabled) fail('COUPON_DISABLED', '优惠活动暂未开启');
                const coupon = await repository.get('coupons', payload.couponId);
                if (!coupon || !coupon.active || coupon.expiresAt <= clock()) fail('COUPON_UNAVAILABLE', '优惠券不可领取');
                const id = user.id + '_' + coupon.id;
                const claim = await repository.transaction(async (tx) =>
                {
                    const existing = await tx.get('couponClaims', id);
                    if (existing) return existing;
                    const entry = Object.assign(
                    {
                    }, coupon,
                    {
                        id,
                        couponId: coupon.id,
                        userId: user.id,
                        status: 'available',
                        claimedAt: clock()
                    });
                    await tx.set('couponClaims', id, entry);
                    return entry;
                });
                return (
                {
                    coupon: claim
                });
            },

            async updateProfile(payload, context)

            {
                const user = await actor(context, false);
                user.nickname = cleanText(payload.nickname || user.nickname, 24, true);
                if (payload.avatar) user.avatar = files([payload.avatar], user.id, 'item', context)[0];
                await repository.set('users', user.id, user);
                return (
                {
                    user: safeUser(user)
                });
            },

            async requestDeletion(payload, context)

            {
                const user = await actor(context, false);
                const own = await repository.list('orders',
                {
                    ownerId: user.id
                });
                const borrowing = await repository.list('orders',
                {
                    borrowerId: user.id
                });
                if (own.concat(borrowing).some((order) => liveStatuses.includes(order.status) || ['pending', 'processing'].includes(order.rentRefundStatus) || ['held', 'disputed', 'pendingRefund', 'refunding', 'partiallyRefunded'].includes(order.depositStatus) || order.settlementStatus === 'processing')) fail('OPEN_OBLIGATIONS', '请先完成存量订单、退款及争议处理');
                user.deletionRequested = true;
                user.disabled = true;
                user.nickname = '已注销用户';
                delete user.avatar;
                await repository.set('users', user.id, user);
                for (const item of await repository.list('items',
                    {
                        ownerId: user.id
                    }))
                {
                    await repository.transaction(async (tx) =>
                    {
                        const current = await tx.get('items', item.id);
                        current.status = 'paused';
                        current.updatedAt = clock();
                        await tx.set('items', current.id, current);
                    });
                }
                const request =
                {
                    id: createId('deletion'),
                    userId: user.id,
                    status: 'pendingRetentionReview',
                    createdAt: clock()
                };
                await repository.set('deletionRequests', request.id, request);
                return (
                {
                    request
                });
            },

            async exportMyData(payload, context)

            {
                const user = await actor(context, false);
                return (
                {
                    data:
                    {
                        user: safeUser(user),
                        items: (await repository.list('items',
                        {
                            ownerId: user.id
                        })).map((item) => itemView(item, true, true)),
                        borrowed: (await repository.list('orders',
                        {
                            borrowerId: user.id
                        })).map((order) => safeOrder(order, user)),
                        lent: (await repository.list('orders',
                        {
                            ownerId: user.id
                        })).map((order) => safeOrder(order, user)),
                        tickets: await repository.list('tickets',
                        {
                            userId: user.id
                        })
                    }
                });
            },

            async adminOverview(payload, context)

            {
                const user = await actor(context, false);
                if (!roles.some((role) => staff(user, role))) fail('FORBIDDEN', '没有管理工作台权限');
                const [pendingVerifications, allItems, allOrders, allTickets, operations] = await Promise.all([repository.list('verifications',
                {
                    status: 'pending'
                }), repository.list('items',
                {
                }), repository.list('orders',
                {
                }), repository.list('tickets',
                {
                }), repository.list('financeOperations',
                {
                })]);
                return (
                {
                    counts:
                    {
                        verifications: pendingVerifications.length,
                        items: allItems.filter((item) => item.status === 'pending').length,
                        orders: allOrders.filter((order) => liveStatuses.includes(order.status)).length,
                        tickets: allTickets.filter((ticket) => ticket.status !== 'closed').length
                    },
                    verifications: staff(user, 'reviewer') ? pendingVerifications : [],
                    items: staff(user, 'reviewer') ? allItems.map((item) => itemView(item, true, true)) : [],
                    orders: staff(user, 'operator') || staff(user, 'finance') || staff(user, 'support') ? allOrders.map((order) => safeOrder(order, user)) : [],
                    tickets: staff(user, 'support') ? allTickets : [],
                    finance: staff(user, 'finance') ? operations : [],
                    settings: safeSettings(await settings()),
                    capabilities
                });
            },

            async adminReviewVerification(payload, context)

            {
                const reviewer = await actor(context, false);
                requireRole(reviewer, 'reviewer');
                const request = await repository.get('verifications', payload.userId);
                const user = await repository.get('users', payload.userId);
                if (!request || !user) fail('NOT_FOUND', '认证申请不存在');
                if (payload.approved && request.ageBand === 'minor' && !request.guardianConsent) fail('GUARDIAN_REQUIRED', '未成年申请需核验监护或代理安排');
                request.status = payload.approved ? 'approved' : 'rejected';
                request.reason = cleanText(payload.reason || (payload.approved ? '已核验校内身份' : ''), 500, true);
                request.reviewedAt = clock();
                request.reviewerId = reviewer.id;
                user.verificationStatus = request.status;
                user.verificationReason = request.reason;
                user.guardianVerified = request.ageBand === 'minor' && Boolean(payload.approved && request.guardianConsent);
                await repository.set('verifications', request.id, request);
                await repository.set('users', user.id, user);
                await audit(reviewer, 'reviewVerification', user.id, request.reason);
                await notify(user.id, 'verification', null, payload.approved ? '校内认证已通过' : '校内认证需补充资料');
                return (
                {
                    user: safeUser(user)
                });
            },

            async adminReviewItem(payload, context)

            {
                const user = await actor(context, false);
                requireRole(user, 'reviewer');
                const item = await repository.get('items', payload.itemId);
                if (!item) fail('NOT_FOUND', '设备不存在');
                domain.validateItemPricing(item);
                item.status = payload.approved ? 'approved' : 'rejected';
                item.lastReviewApproved = Boolean(payload.approved);
                if (payload.approved)
                {
                    item.approvedAt = clock();
                }
                else
                {
                    delete item.approvedAt;
                }
                item.reviewReason = cleanText(payload.reason || (payload.approved ? '已核验设备资料' : ''), 500, true);
                item.reviewedAt = clock();
                await repository.set('items', item.id, item);
                await audit(user, 'reviewItem', item.id, item.reviewReason);
                await notify(item.ownerId, 'itemReview', null, payload.approved ? '设备审核通过，已上架' : '设备审核需补充资料');
                return (
                {
                    item: itemView(item, true, true)
                });
            },

            async adminResolveTicket(payload, context)

            {
                const user = await actor(context, false);
                requireRole(user, 'support');
                const reply = cleanText(payload.reply, 2000, true);
                const result = await repository.transaction(async (tx) =>
                {
                    const ticket = await tx.get('tickets', payload.ticketId);
                    if (!ticket) fail('NOT_FOUND', '工单不存在');
                    let order;
                    if (ticket.orderId && payload.disputedCents !== undefined)
                    {
                        requireRole(user, 'finance');
                        order = await tx.get('orders', ticket.orderId);
                        if (!order) fail('NOT_FOUND', '订单不存在');
                        const amount = Number(payload.disputedCents);
                        if (!Number.isSafeInteger(amount) || amount < 0 || amount > order.quote.depositCents - (order.depositRefundedCents || 0)) fail('INVALID_DISPUTE_AMOUNT', '争议金额不能超过尚未退还的押金，晚到异议需人工处理');
                        if (order.activeFinanceOperations && order.activeFinanceOperations.depositRefund) fail('FINANCE_PENDING', '押金退款正在处理，请核对结果后再调整争议金额');
                        order.disputedCents = amount;
                        order.inspectionConfirmedAt = clock();
                        event(order, 'disputeReviewed', user.id, ticket.id);
                        await tx.set('orders', order.id, order);
                    }
                    ticket.messages.push(
                    {
                        id: createId('reply'),
                        sender: 'platform',
                        content: reply,
                        files: [],
                        at: clock()
                    });
                    ticket.status = payload.resolution === 'closed' || payload.resolution === 'resolved' ? 'closed' : 'processing';
                    ticket.updatedAt = clock();
                    await tx.set('tickets', ticket.id, ticket);
                    return (
                    {
                        ticket,
                        order
                    });
                });
                await audit(user, 'resolveTicket', result.ticket.id, reply);
                await notify(result.ticket.userId, 'ticket', result.order || null, '平台已回复你的工单');
                return (
                {
                    ticket: result.ticket,
                    order: result.order && safeOrder(result.order, user)
                });
            },

            async adminUpdateSettings(payload, context)

            {
                const user = await actor(context, false);
                requireRole(user, 'admin');
                const cfg = await settings();
                ['acceptingOrders', 'couponsEnabled'].forEach((key) =>
                {
                    if (typeof payload[key] === 'boolean') cfg[key] = payload[key];
                });
                if (Array.isArray(payload.announcements)) cfg.announcements = payload.announcements.map((entry) => cleanText(entry, 300, true)).slice(0, 20);
                if (Array.isArray(payload.banners)) cfg.banners = clone(payload.banners).slice(0, 10);
                if (payload.serviceHours)
                {
                    const input = payload.serviceHours;
                    if (!/^\d{2}:\d{2}$/.test(input.start) || !/^\d{2}:\d{2}$/.test(input.end) || input.start >= input.end || !Number.isInteger(Number(input.capacity)) || input.capacity < 1 || input.capacity > 20) fail('INVALID_SETTINGS', '服务时段或容量不正确');
                    domain.getServiceConfig(
                    {
                        serviceHours:
                        {
                            start: input.start,
                            end: input.end,
                            capacity: Number(input.capacity),
                            slotMinutes: 15
                        }
                    });
                    cfg.serviceHours =
                    {
                        start: input.start,
                        end: input.end,
                        capacity: Number(input.capacity),
                        slotMinutes: 15
                    };
                }
                cfg.updatedAt = clock();
                await repository.set('settings', 'platform', cfg);
                await audit(user, 'updateSettings', 'platform');
                return (
                {
                    settings: safeSettings(cfg)
                });
            },

            async adminProcessFunds(payload, context)

            {
                return processFunds(payload, context);
            },

            async paymentEvent(payload, context)

            {
                return (
                {
                    order: await completePayment(payload.orderId, payload, context)
                });
            },

            async authorizeFiles(payload, context)

            {
                const user = await actor(context, false);
                const requested = Array.isArray(payload.files) ? payload.files.slice(0, 20) : [];
                const allowed = new Set();
                if (roles.some((role) => staff(user, role)))
                {
                    if (staff(user, 'reviewer'))
                    {
                        const verifications = await repository.list('verifications',
                        {
                        });
                        verifications.forEach((entry) => (entry.proofFiles || []).forEach((file) => allowed.add(file)));
                    }
                    if (staff(user, 'operator') || staff(user, 'support'))
                    {
                        const orders = await repository.list('orders',
                        {
                        });
                        orders.forEach((order) =>
                        {
                            (order.inspectionProofFiles || []).forEach((file) => allowed.add(file));
                            (order.handoffs || []).forEach((handoff) => (handoff.proofFiles || []).forEach((file) => allowed.add(file)));
                        });
                    }
                }
                const tickets = await repository.list('tickets', staff(user, 'support') ?
                {
                } :
                {
                    userId: user.id
                });
                tickets.forEach((ticket) => (ticket.messages || []).forEach((message) => (message.files || []).forEach((file) => allowed.add(file))));
                requested.forEach((file) =>
                {
                    if (typeof file !== 'string' || (!file.includes('/private/' + user.id + '/') && !allowed.has(file))) fail('FORBIDDEN_FILE', '无权查看此文件');
                });
                return (
                {
                    files: requested
                });
            },

            async runMaintenance(payload, context)

            {
                if (!context.internal) fail('FORBIDDEN', '仅可信定时任务可调用');
                let processed = 0;
                const orders = await repository.list('orders',
                {
                });
                for (const original of orders)
                {
                    if ((original.status === 'pendingOwner' && original.ownerConfirmDeadline <= clock()) || (original.status === 'pendingPayment' && original.paymentDeadline <= clock()))
                    {
                        await repository.transaction(async (tx) =>
                        {
                            const order = await tx.get('orders', original.id);
                            if ((order.status === 'pendingOwner' && order.ownerConfirmDeadline <= clock()) || (order.status === 'pendingPayment' && order.paymentDeadline <= clock()))
                            {
                                order.status = 'cancelled';
                                order.paymentStatus = 'closed';
                                await releaseHold(tx, order);
                                event(order, 'expired', 'system');
                                await tx.set('orders', order.id, order);
                            }
                        });
                        processed += 1;
                    }
                    if (original.extension && original.extension.status === 'pendingPayment' && original.extension.paymentDeadline <= clock())
                    {
                        await repository.transaction(async (tx) =>
                        {
                            const order = await tx.get('orders', original.id);
                            if (order.extension && order.extension.status === 'pendingPayment' && order.extension.paymentDeadline <= clock())
                            {
                                order.extension.status = 'expired';
                                const item = await tx.get('items', order.itemId);
                                const hold = item && (item.occupancies || []).find((entry) => entry.orderId === order.id);
                                if (hold)
                                {
                                    await holdSlots(tx, Object.assign(
                                    {
                                    }, order,
                                    {
                                        startAt: order.extension.endAt,
                                        endAt: order.extension.endAt
                                    }), true);
                                    hold.endAt = order.endAt;
                                    delete hold.reservedEndAt;
                                    await tx.set('items', item.id, item);
                                }
                                await tx.set('orders', order.id, order);
                            }
                        });
                        processed += 1;
                    }
                }
                if ((context.demo || capabilities.paymentConfigured) && payment.refund && payment.settle)
                {
                    for (const order of await repository.list('orders',
                        {
                        }))
                    {
                        if (!['paid', 'paidAfterClose'].includes(order.paymentStatus)) continue;
                        const kinds = [];
                        if ((order.status === 'cancelled' || (order.earlyRefundCents || 0) + (order.lateExtensionRefundCents || 0) > (order.rentRefundedCents || 0)) && order.rentRefundStatus !== 'succeeded') kinds.push('rentRefund');
                        if (maturity(order) && order.quote.depositCents - (order.disputedCents || 0) > (order.depositRefundedCents || 0)) kinds.push('depositRefund');
                        if (maturity(order) && order.status !== 'cancelled' && !order.disputedCents && order.settlementStatus !== 'succeeded') kinds.push('settlement');
                        for (const kind of kinds)
                        {
                            try
                            {
                                await processFunds(
                                {
                                    orderId: order.id,
                                    kind
                                },
                                {
                                    internal: true
                                });
                                processed += 1;
                            }
                            catch (error)
                            {
                                await audit(null, 'financeRetryRequired', order.id, error.code || 'GATEWAY_ERROR');
                            }
                        }
                    }
                }
                const outbox = await repository.list('outbox',
                {
                    status: 'pending'
                });
                for (const entry of outbox.filter((item) => item.nextAttemptAt <= clock() && item.attempts < 3))
                {
                    entry.attempts += 1;
                    try
                    {
                        const user = await repository.get('users', entry.userId);
                        const result = notifier.send ? await notifier.send(entry, user) :
                        {
                            status: 'notConfigured'
                        };
                        entry.status = result.status === 'accepted' ? 'accepted' : 'manualRequired';
                        entry.channelResult = result;
                    }
                    catch (error)
                    {
                        entry.status = entry.attempts >= 3 ? 'manualRequired' : 'pending';
                        entry.nextAttemptAt = clock() + entry.attempts * 300000;
                        entry.failure = error.message;
                    }
                    await repository.set('outbox', entry.id, entry);
                    processed += 1;
                }
                return (
                {
                    processed
                });
            }
        };

    return (

        {
            async call(action, payload, context)
            {
                if (!Object.prototype.hasOwnProperty.call(handlers, action)) fail('UNKNOWN_ACTION', '不支持此操作');
                const resolvedContext = await ownerAccess.resolveContext(context ||
                {
                });
                return handlers[action](payload ||
                {
                }, resolvedContext);
            }
        });
}

module.exports =

    {
        createService,
        defaultSettings,
        ruleTexts
    };
