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
const
{
    createDemoSeed
} = require('./fixtures/legacyDemoSeed');
const
{
    createGateway
} = require('../cloudfunctions/platform/adapters');

function createFixture(options =
{
})

{
    let currentTime = Date.parse('2026-10-21T09:00:00Z');
    let sequence = 0;
    const repository = createMemoryRepository(createDemoSeed(currentTime));
    const receipts = [];
    const payment = options.payment === false ?
    {
    } :
    {
        async createPayment(input)
        {
            return (
            {
                status: 'paid',
                transactionId: 'tx_' + input.idempotencyKey
            });
        },
        async refund(input)
        {
            receipts.push(input);
            return (
            {
                status: 'succeeded',
                transactionId: 'refund_' + input.idempotencyKey
            });
        },
        async settle(input)
        {
            receipts.push(input);
            return (
            {
                status: 'succeeded',
                transactionId: 'settle_' + input.idempotencyKey
            });
        }
    };
    const service = createService(
    {
        repository,
        clock: () => currentTime,
        createId: (prefix) => prefix + '_' + (++sequence),
        security:
        {
            hash: (value) => crypto.createHash('sha256').update(String(value)).digest('hex'),
            randomToken: () => crypto.randomBytes(12).toString('hex')
        },
        payment,
        notifier:
        {
            async send()
            {
                return (
                {
                    status: 'notConfigured'
                });
            }
        }
    });
    const contexts =
    {
        borrower:
        {
            userId: 'demoBorrower',
            demo: true
        },
        owner:
        {
            userId: 'demoOwner',
            demo: true
        },
        admin:
        {
            userId: 'demoAdmin',
            demo: true
        },
        pending:
        {
            userId: 'demoPending',
            demo: true
        },
        guest:
        {
        }
    };
    const startAt = Date.parse('2026-10-22T10:00:00Z');
    const call = (action, payload =
    {
    }, role = 'borrower') => service.call(action, payload, typeof role === 'string' ? contexts[role] : role);
    async function createOrder(itemId = 'demo-camera', days = 2)
    {
        return (await call('createOrder',
        {
            itemId,
            startAt,
            endAt: startAt + days * 86400000,
            agreementAccepted: true
        })).order;
    }
    async function paidOrder(itemId, days)
    {
        const order = await createOrder(itemId, days);
        await call('acceptOrder',
        {
            orderId: order.id,
            accept: true,
            agreementAccepted: true
        }, 'owner');
        return (await call('payOrder',
        {
            orderId: order.id
        })).order;
    }
    async function handoff(orderId, purpose)
    {
        const role = purpose.startsWith('owner') ? 'owner' : 'borrower';
        const result = await call('getCredential',
        {
            orderId,
            purpose
        }, role);
        return (await call('recordHandoff',
        {
            orderId,
            purpose,
            code: result.credential.code,
            notes: '核对完成',
            proofFiles: ['/demo/evidence.png'],
            accessoriesChecked: true,
            conditionChecked: true
        }, 'admin')).order;
    }
    return (
    {
        repository,
        receipts,
        call,
        contexts,
        service,
        startAt,
        createOrder,
        paidOrder,
        handoff,
        setTime: (value) => currentTime = value,
        now: () => currentTime
    });
}

async function expectCode(promise, code)

{
    await assert.rejects(promise, (error) => error.code === code);
}

test('公开目录省略价格与私人资料，未认证不能过滤', async () =>

    {
        const fixture = createFixture();
        const result = await fixture.call('getCatalog',
        {
        }, 'guest');
        assert.equal(result.verified, false);
        assert.equal(result.items.length, 7);
        for (const item of result.items)
        {
            assert.equal(item.dailyRentCents, undefined);
            assert.equal(item.depositCents, undefined);
            assert.equal(item.ownerId, undefined);
            assert.equal(item.priceHidden, true);
        }
        await expectCode(fixture.call('getCatalog',
        {
            sort: 'priceAsc'
        }, 'pending'), 'VERIFICATION_REQUIRED');
        const forced = await fixture.call('getCatalog',
        {
            forcePublic: true
        });
        assert.equal(forced.items[0].dailyRentCents, undefined);
        await expectCode(fixture.call('getItem',
        {
            itemId: 'demo-camera'
        }, 'guest'), 'LOGIN_REQUIRED');
    });

test('认证保留未成年监护核验路径，普通用户不能审批', async () =>

    {
        const fixture = createFixture();
        const payload =
        {
            realName: '演示用户',
            identityType: 'worker',
            ageBand: 'minor',
            proofFiles: ['/demo/proof.png']
        };
        await expectCode(fixture.call('submitVerification', payload, 'pending'), 'GUARDIAN_REQUIRED');
        await fixture.call('submitVerification', Object.assign(
        {
        }, payload,
        {
            guardianConsent: '监护资料待平台核验'
        }), 'pending');
        await expectCode(fixture.call('adminReviewVerification',
        {
            userId: 'demoPending',
            approved: true
        }), 'FORBIDDEN');
        const result = await fixture.call('adminReviewVerification',
        {
            userId: 'demoPending',
            approved: true
        }, 'admin');
        assert.equal(result.user.verificationStatus, 'approved');
        const user = await fixture.repository.get('users', 'demoPending');
        assert.equal(user.guardianVerified, true);
    });

test('上架押金不能超过一天租金，修改不改变已有订单快照', async () =>

    {
        const fixture = createFixture();
        const order = await fixture.createOrder();
        const item = await fixture.repository.get('items', 'demo-camera');
        await expectCode(fixture.call('saveItem',
        {
            item: Object.assign(
            {
            }, item,
            {
                dailyRentCents: 4000
            })
        }, 'owner'), 'DEPOSIT_EXCEEDS_DAILY_RENT');
        await fixture.call('saveItem',
        {
            item: Object.assign(
            {
            }, item,
            {
                dailyRentCents: 4000,
                depositCents: 0
            }),
            submit: true
        }, 'owner');
        assert.equal((await fixture.repository.get('orders', order.id)).quote.depositCents, 5000);
        assert.equal((await fixture.repository.get('items', item.id)).occupancies.length, 1);
    });

test('同设备并发预约只成功一笔，失败事务不残留占用', async () =>

    {
        const fixture = createFixture();
        const results = await Promise.allSettled([fixture.createOrder(), fixture.createOrder()]);
        assert.equal(results.filter((entry) => entry.status === 'fulfilled').length, 1);
        assert.equal((await fixture.repository.list('orders',
        {
        })).length, 1);
        assert.equal((await fixture.repository.get('slots', String(fixture.startAt))).orderIds.length, 1);
    });

test('不同设备共享交接容量，每时段最多两单', async () =>

    {
        const fixture = createFixture();
        await fixture.createOrder('demo-camera');
        await fixture.createOrder('demo-pocket');
        await expectCode(fixture.createOrder('demo-tablet'), 'SLOT_FULL');
        assert.equal((await fixture.repository.get('items', 'demo-tablet')).occupancies.length, 0);
    });

test('接单及付款身份隔离，真实通道未配置不会虚构到账', async () =>

    {
        const fixture = createFixture(
        {
            payment: false
        });
        const order = await fixture.createOrder();
        await expectCode(fixture.call('acceptOrder',
        {
            orderId: order.id,
            accept: true,
            agreementAccepted: true
        }), 'INVALID_STATE');
        await fixture.call('acceptOrder',
        {
            orderId: order.id,
            accept: true,
            agreementAccepted: true
        }, 'owner');
        await expectCode(fixture.call('payOrder',
        {
            orderId: order.id
        }), 'PAYMENT_NOT_CONFIGURED');
        assert.equal((await fixture.repository.get('orders', order.id)).paymentStatus, 'unpaid');
        await expectCode(fixture.call('paymentEvent',
        {
            orderId: order.id,
            amountCents: order.quote.payableCents,
            transactionId: 'fake'
        }), 'FORBIDDEN');
    });

test('付款15分钟超时释放设备和时段', async () =>

    {
        const fixture = createFixture();
        const order = await fixture.createOrder();
        await fixture.call('acceptOrder',
        {
            orderId: order.id,
            accept: true,
            agreementAccepted: true
        }, 'owner');
        fixture.setTime(fixture.now() + 16 * 60000);
        await fixture.call('runMaintenance',
        {
        },
        {
            internal: true
        });
        assert.equal((await fixture.repository.get('orders', order.id)).status, 'cancelled');
        assert.equal((await fixture.repository.get('items', order.itemId)).occupancies.length, 0);
        assert.equal((await fixture.repository.get('slots', String(fixture.startAt))).orderIds.length, 0);
    });

test('未到账取消单不能退款', async () =>

    {
        const fixture = createFixture();
        const order = await fixture.createOrder();
        await fixture.call('cancelOrder',
        {
            orderId: order.id
        });
        await expectCode(fixture.call('adminProcessFunds',
        {
            orderId: order.id,
            kind: 'rentRefund'
        }, 'admin'), 'PAYMENT_REQUIRED');
        assert.equal(fixture.receipts.length, 0);
    });

test('迟到付款进入全额退款，重复回调与重复退款不重复记账', async () =>

    {
        const fixture = createFixture();
        const order = await fixture.createOrder();
        await fixture.call('acceptOrder',
        {
            orderId: order.id,
            accept: true,
            agreementAccepted: true
        }, 'owner');
        await fixture.call('cancelOrder',
        {
            orderId: order.id
        });
        const payload =
        {
            orderId: order.id,
            transactionId: 'late_tx',
            amountCents: order.quote.payableCents
        };
        await fixture.call('paymentEvent', payload,
        {
            trustedPayment: true
        });
        await fixture.call('paymentEvent', payload,
        {
            trustedPayment: true
        });
        await fixture.call('adminProcessFunds',
        {
            orderId: order.id,
            kind: 'rentRefund'
        }, 'admin');
        await fixture.call('adminProcessFunds',
        {
            orderId: order.id,
            kind: 'rentRefund'
        }, 'admin');
        const stored = await fixture.repository.get('orders', order.id);
        assert.equal(stored.paymentStatus, 'paidAfterClose');
        assert.equal(stored.rentRefundedCents, order.quote.payableCents);
        assert.equal(fixture.receipts.length, 1);
        await expectCode(fixture.call('paymentEvent', Object.assign(
        {
        }, payload,
        {
            transactionId: 'different'
        }),
        {
            trustedPayment: true
        }), 'PAYMENT_TRANSACTION_MISMATCH');
    });

test('支付回调金额必须匹配，客户端不能执行维护', async () =>

    {
        const fixture = createFixture();
        const order = await fixture.createOrder();
        await fixture.call('acceptOrder',
        {
            orderId: order.id,
            accept: true,
            agreementAccepted: true
        }, 'owner');
        await expectCode(fixture.call('paymentEvent',
        {
            orderId: order.id,
            transactionId: 'tx',
            amountCents: 1
        },
        {
            trustedPayment: true
        }), 'PAYMENT_AMOUNT_MISMATCH');
        await expectCode(fixture.call('runMaintenance'), 'FORBIDDEN');
    });

test('完整四次交接、验机、退押与结算，领取不能提前', async () =>

    {
        const fixture = createFixture();
        const order = await fixture.paidOrder();
        await fixture.handoff(order.id, 'ownerDrop');
        await expectCode(fixture.handoff(order.id, 'borrowerPickup'), 'PICKUP_TOO_EARLY');
        fixture.setTime(fixture.startAt);
        await fixture.handoff(order.id, 'borrowerPickup');
        assert.equal((await fixture.repository.get('items', order.itemId)).occupancies[0].status, 'renting');
        fixture.setTime(order.endAt);
        await fixture.handoff(order.id, 'borrowerReturn');
        await fixture.call('inspectReturn',
        {
            orderId: order.id,
            result: 'passed',
            notes: '功能正常，配件完整',
            proofFiles: ['/demo/return.png']
        }, 'admin');
        await expectCode(fixture.call('adminProcessFunds',
        {
            orderId: order.id,
            kind: 'settlement'
        }, 'admin'), 'SETTLEMENT_PENDING');
        await fixture.call('confirmInspection',
        {
            orderId: order.id
        }, 'owner');
        await fixture.call('adminProcessFunds',
        {
            orderId: order.id,
            kind: 'depositRefund'
        }, 'admin');
        await fixture.call('adminProcessFunds',
        {
            orderId: order.id,
            kind: 'settlement'
        }, 'admin');
        await fixture.call('adminProcessFunds',
        {
            orderId: order.id,
            kind: 'settlement'
        }, 'admin');
        const completed = await fixture.handoff(order.id, 'ownerCollect');
        assert.equal(completed.status, 'completed');
        assert.equal(completed.handoffs.length, 4);
        assert.equal(completed.depositRefundedCents, 5000);
        assert.equal(fixture.receipts.filter((entry) => entry.kind === 'settlement').length, 1);
    });

test('交接凭证本人用途、有效期和单次核销均受限', async () =>

    {
        const fixture = createFixture();
        const order = await fixture.paidOrder();
        await expectCode(fixture.call('getCredential',
        {
            orderId: order.id,
            purpose: 'ownerDrop'
        }), 'FORBIDDEN');
        const
        {
            credential
        } = await fixture.call('getCredential',
        {
            orderId: order.id,
            purpose: 'ownerDrop'
        }, 'owner');
        const payload =
        {
            orderId: order.id,
            purpose: 'ownerDrop',
            code: credential.code,
            proofFiles: ['/demo/proof.png'],
            accessoriesChecked: true,
            conditionChecked: true
        };
        await expectCode(fixture.call('recordHandoff', payload), 'FORBIDDEN');
        fixture.setTime(credential.expiresAt);
        await expectCode(fixture.call('recordHandoff', payload, 'admin'), 'INVALID_CREDENTIAL');
        await fixture.handoff(order.id, 'ownerDrop');
        await expectCode(fixture.call('recordHandoff', payload, 'admin'), 'ORDER_STATE_INVALID');
    });

test('续租保留原费率快照，新增租金独立收费并进入退款与结算', async () =>

    {
        const fixture = createFixture();
        const order = await fixture.paidOrder('demo-camera', 3);
        await fixture.handoff(order.id, 'ownerDrop');
        fixture.setTime(fixture.startAt);
        await fixture.handoff(order.id, 'borrowerPickup');
        const extendedEnd = order.endAt + 2 * 86400000;
        const requested = await fixture.call('requestExtension',
        {
            orderId: order.id,
            endAt: extendedEnd,
            agreementAccepted: true
        });
        assert.equal(order.quote.feeBps, 500);
        assert.equal(requested.extension.quote.feeBps, 1000);
        await fixture.call('respondExtension',
        {
            orderId: order.id,
            accept: true
        }, 'owner');
        await fixture.call('payExtension',
        {
            orderId: order.id
        });
        fixture.setTime(order.endAt + 86400000);
        const returned = await fixture.handoff(order.id, 'borrowerReturn');
        assert.equal(returned.earlyRefundCents, 5500);
        assert.equal(returned.finalOwnerReceivableCents, 18750);
        assert.equal(returned.quote.rentCents, 15000);
        assert.equal(returned.extensionPayments.length, 1);
        assert.equal((await fixture.repository.get('slots', String(order.endAt))).orderIds.length, 0);
        assert.equal((await fixture.repository.get('slots', String(extendedEnd))).orderIds.length, 1);
    });

test('续租超时付款不延长租期，留存退款义务', async () =>

    {
        const fixture = createFixture();
        const order = await fixture.paidOrder('demo-camera', 3);
        await fixture.handoff(order.id, 'ownerDrop');
        fixture.setTime(fixture.startAt);
        await fixture.handoff(order.id, 'borrowerPickup');
        const requested = await fixture.call('requestExtension',
        {
            orderId: order.id,
            endAt: order.endAt + 86400000,
            agreementAccepted: true
        });
        await fixture.call('respondExtension',
        {
            orderId: order.id,
            accept: true
        }, 'owner');
        fixture.setTime(fixture.now() + 16 * 60000);
        await fixture.call('runMaintenance',
        {
        },
        {
            internal: true
        });
        const result = await fixture.call('confirmExtensionPayment',
        {
            orderId: order.id,
            extensionId: requested.extension.id,
            amountCents: requested.extension.quote.payableCents,
            transactionId: 'late_extension'
        },
        {
            trustedPayment: true
        });
        assert.equal(result.order.endAt, order.endAt);
        assert.equal(result.order.extension.status, 'paidAfterClose');
        assert.equal(result.order.lateExtensionRefundCents, 5500);
        await fixture.call('adminProcessFunds',
        {
            orderId: order.id,
            kind: 'rentRefund'
        }, 'admin');
        assert.equal((await fixture.repository.get('orders', order.id)).rentRefundedCents, 5500);
    });

test('分批退押以累计目标识别，相同金额第二批仍正常退还', async () =>

    {
        const fixture = createFixture();
        const order = await fixture.paidOrder();
        const stored = await fixture.repository.get('orders', order.id);
        Object.assign(stored,
        {
            status: 'pendingResolution',
            inspectionConfirmedAt: fixture.now(),
            disputedCents: 2500
        });
        await fixture.repository.set('orders', order.id, stored);
        await fixture.call('adminProcessFunds',
        {
            orderId: order.id,
            kind: 'depositRefund'
        }, 'admin');
        const
        {
            ticket
        } = await fixture.call('createTicket',
        {
            orderId: order.id,
            content: '请核对剩余押金',
            type: '押金'
        });
        await fixture.call('adminResolveTicket',
        {
            ticketId: ticket.id,
            reply: '已核实无争议',
            disputedCents: 0,
            resolution: 'resolved'
        }, 'admin');
        await fixture.call('adminProcessFunds',
        {
            orderId: order.id,
            kind: 'depositRefund'
        }, 'admin');
        assert.equal((await fixture.repository.get('orders', order.id)).depositRefundedCents, 5000);
        assert.equal(fixture.receipts.length, 2);
        await expectCode(fixture.call('adminResolveTicket',
        {
            ticketId: ticket.id,
            reply: '迟到异议',
            disputedCents: 1000
        }, 'admin'), 'INVALID_DISPUTE_AMOUNT');
    });

test('平台工单不对另一交易方公开，消息仅归属本人', async () =>

    {
        const fixture = createFixture();
        const order = await fixture.createOrder();
        const
        {
            ticket
        } = await fixture.call('createTicket',
        {
            orderId: order.id,
            type: '咨询',
            content: '请平台协助'
        });
        await expectCode(fixture.call('getTicket',
        {
            ticketId: ticket.id
        }, 'owner'), 'FORBIDDEN');
        await fixture.call('replyTicket',
        {
            ticketId: ticket.id,
            content: '平台正在处理'
        }, 'admin');
        assert.equal((await fixture.call('getTicket',
        {
            ticketId: ticket.id
        })).ticket.messages[1].sender, 'platform');
        const ownerMessages = await fixture.call('listMessages',
        {
        }, 'owner');
        await expectCode(fixture.call('markMessageRead',
        {
            messageId: ownerMessages.messages[0].id
        }), 'FORBIDDEN');
    });

test('暂停新预约仍保留已有订单取消退款能力', async () =>

    {
        const fixture = createFixture();
        const order = await fixture.paidOrder();
        await fixture.call('adminUpdateSettings',
        {
            acceptingOrders: false
        }, 'admin');
        await expectCode(fixture.createOrder('demo-tablet'), 'ORDERS_PAUSED');
        await fixture.call('cancelOrder',
        {
            orderId: order.id
        });
        await fixture.call('adminProcessFunds',
        {
            orderId: order.id,
            kind: 'rentRefund'
        }, 'admin');
        assert.equal((await fixture.repository.get('orders', order.id)).rentRefundedCents, order.quote.payableCents);
    });

test('注销用户不在会话中恢复，不能重新登录绕过停用', async () =>

    {
        const fixture = createFixture();
        await fixture.call('requestDeletion');
        assert.equal((await fixture.call('getSession')).user, null);
        await expectCode(fixture.call('login',
        {
            nickname: '用户'
        },
        {
            userId: 'demoBorrower',
            verifiedPhone: '13800000000',
            demo: true
        }), 'ACCOUNT_DISABLED');
    });

test('正式支付适配器缺配置时关闭所有资金通道', async () =>

    {
        const gateway = createGateway(
        {
        });
        assert.equal(gateway.configured, false);
        await expectCode(gateway.createPayment(
        {
            order:
            {
                id: 'order',
                quote:
                {
                    payableCents: 1
                }
            },
            user:
            {
            }
        }), 'PAYMENT_NOT_CONFIGURED');
        await expectCode(gateway.refund(
        {
            order:
            {
            },
            amountCents: 1
        }), 'PAYMENT_NOT_CONFIGURED');
    });

test('服务时段拒绝无效时分，公开公告不直接暴露费用', async () =>

    {
        const fixture = createFixture();
        await expectCode(fixture.call('adminUpdateSettings',
        {
            serviceHours:
            {
                start: '25:00',
                end: '26:00',
                capacity: 2
            }
        }, 'admin'), 'INVALID_SERVICE_HOURS');
        await fixture.call('adminUpdateSettings',
        {
            announcements: ['日租50元，电话13800000000'],
            banners: [
            {
                title: '租金50',
                subtitle: '押金20元',
                image: '/assets/products/camera.png',
                phone: '13800000000'
            }]
        }, 'admin');
        const result = await fixture.call('getSession',
        {
        }, 'guest');
        assert.equal(JSON.stringify(result.settings).includes('50'), false);
        assert.equal(result.settings.banners[0].phone, undefined);
    });

test('退押异议失败时工单和资金调整一并回滚', async () =>

    {
        const fixture = createFixture();
        const order = await fixture.paidOrder();
        const
        {
            ticket
        } = await fixture.call('createTicket',
        {
            orderId: order.id,
            content: '核对金额'
        });
        await expectCode(fixture.call('adminResolveTicket',
        {
            ticketId: ticket.id,
            reply: '错误金额',
            disputedCents: 6000
        }, 'admin'), 'INVALID_DISPUTE_AMOUNT');
        assert.equal((await fixture.repository.get('tickets', ticket.id)).messages.length, 1);
    });

test('续租确认先占新增归还时段，超时撤回时段占用', async () =>

    {
        const fixture = createFixture();
        const order = await fixture.paidOrder();
        await fixture.handoff(order.id, 'ownerDrop');
        fixture.setTime(fixture.startAt);
        await fixture.handoff(order.id, 'borrowerPickup');
        const endAt = order.endAt + 86400000;
        await fixture.call('requestExtension',
        {
            orderId: order.id,
            endAt,
            agreementAccepted: true
        });
        await fixture.call('respondExtension',
        {
            orderId: order.id,
            accept: true
        }, 'owner');
        assert.equal((await fixture.repository.get('slots', String(endAt))).orderIds.length, 1);
        fixture.setTime(fixture.now() + 16 * 60000);
        await fixture.call('runMaintenance',
        {
        },
        {
            internal: true
        });
        assert.equal((await fixture.repository.get('slots', String(endAt))).orderIds.length, 0);
        assert.equal((await fixture.repository.get('slots', String(order.endAt))).orderIds.length, 1);
    });

test('续租新增归还时段满额时不能确认或收款', async () =>

    {
        const fixture = createFixture();
        const order = await fixture.paidOrder();
        const endAt = order.endAt + 86400000;
        for (const [index, itemId] of ['demo-pocket', 'demo-tablet'].entries())
        {
            const result = await fixture.call('createOrder',
            {
                itemId,
                startAt: fixture.startAt + (index + 1) * 15 * 60000,
                endAt,
                agreementAccepted: true
            });
            await fixture.call('acceptOrder',
            {
                orderId: result.order.id,
                accept: true,
                agreementAccepted: true
            }, 'owner');
            await fixture.call('payOrder',
            {
                orderId: result.order.id
            });
        }
        await fixture.handoff(order.id, 'ownerDrop');
        fixture.setTime(fixture.startAt);
        await fixture.handoff(order.id, 'borrowerPickup');
        await fixture.call('requestExtension',
        {
            orderId: order.id,
            endAt,
            agreementAccepted: true
        });
        await expectCode(fixture.call('respondExtension',
        {
            orderId: order.id,
            accept: true
        }, 'owner'), 'SLOT_FULL');
        assert.equal((await fixture.repository.get('orders', order.id)).extension.status, 'pendingOwner');
    });

test('周租报价按总租金分档且订单保留原价格快照，访客不返回周价', async () =>
{
    const fixture = createFixture();
    const item = await fixture.repository.get('items', 'demo-camera');
    Object.assign(item,
    {
        dailyRentCents: 4000,
        weeklyRentCents: 20000,
        weeklyPricingMode: 'bestPrice',
        depositCents: 4000
    });
    await fixture.repository.set('items', item.id, item);
    const publicCatalog = await fixture.call('getCatalog',
    {
    }, 'guest');
    const publicItem = publicCatalog.items.find(value => value.id === item.id);
    assert.equal(publicItem.weeklyRentCents, undefined);
    assert.equal(publicItem.weeklyPricingMode, undefined);
    const catalog = await fixture.call('getCatalog');
    assert.equal(catalog.items.find(value => value.id === item.id).weeklyRentCents, 20000);
    const quoted = await fixture.call('quoteOrder',
    {
        itemId: item.id,
        startAt: fixture.startAt,
        endAt: fixture.startAt + 7 * 86400000
    });
    assert.equal(quoted.quote.rentCents, 20000);
    assert.equal(quoted.quote.borrowerFeeCents, 1000);
    assert.equal(quoted.quote.payableCents, 25000);
    const order = await fixture.createOrder(item.id, 7);
    await fixture.call('saveItem',
    {
        item: Object.assign(
        {
        }, item,
        {
            weeklyRentCents: 25000
        })
    }, 'owner');
    assert.equal((await fixture.repository.get('orders', order.id)).quote.weeklyRentCents, 20000);
    assert.equal((await fixture.repository.get('orders', order.id)).weeklyRentCents, 20000);
    const cleared = await fixture.call('saveItem',
    {
        item: Object.assign(
        {
        }, item,
        {
            weeklyRentCents: null
        })
    }, 'owner');
    assert.equal(cleared.item.weeklyRentCents, undefined);
    assert.equal((await fixture.repository.get('items', item.id)).weeklyRentCents, null);
});

test('续租服务沿用订单周价而非修改后的商品周价', async () =>
{
    const fixture = createFixture();
    const item = await fixture.repository.get('items', 'demo-camera');
    Object.assign(item,
    {
        dailyRentCents: 4000,
        weeklyRentCents: 20000,
        weeklyPricingMode: 'bestPrice',
        depositCents: 4000
    });
    await fixture.repository.set('items', item.id, item);
    const order = await fixture.paidOrder(item.id, 7);
    fixture.setTime(fixture.startAt);
    await fixture.handoff(order.id, 'ownerDrop');
    await fixture.handoff(order.id, 'borrowerPickup');
    item.dailyRentCents = 5000;
    item.weeklyRentCents = 30000;
    await fixture.repository.set('items', item.id, item);
    const extension = await fixture.call('requestExtension',
    {
        orderId: order.id,
        endAt: order.endAt + 7 * 86400000,
        agreementAccepted: true
    });
    assert.equal(extension.extension.quote.dailyRentCents, 4000);
    assert.equal(extension.extension.quote.weeklyRentCents, 20000);
    assert.equal(extension.extension.quote.rentCents, 20000);
    assert.equal(extension.extension.quote.payableCents, 21000);
    assert.equal(extension.extension.quote.depositCents, 0);
});
