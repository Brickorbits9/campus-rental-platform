const test = require('node:test');
const assert = require('node:assert/strict');
const domain = require('../cloudfunctions/platform/domain');

function time(value)
{
    return Date.parse(value + '+08:00');
}

function errorCode(code)
{
    return (error) => error.code === code;
}

function makeItem(extra = Object.create(null))
{
    return Object.assign(
        {
            id: 'camera-1',
            ownerId: 'owner-1',
            title: '运动相机',
            dailyRentCents: 3000,
            depositCents: 3000,
            status: 'approved',
            unavailable: []
        },
        extra
    );
}

function makeOrder(extra = Object.create(null))
{
    const startAt = time('2026-10-23T18:00:00');
    const endAt = startAt + 2 * domain.dayMs;
    return Object.assign(
        {
            id: 'order-1',
            ownerId: 'owner-1',
            borrowerId: 'borrower-1',
            startAt,
            endAt,
            status: 'renting',
            quote: domain.quoteRental(
            {
                dailyRentCents: 10000,
                depositCents: 3000,
                startAt,
                endAt
            })
        },
        extra
    );
}

test('佣金在100元整及100.01元使用已确定的整单档位', () =>
{
    const cases = [
        [0, 1000, 0],
        [5, 1000, 1],
        [9999, 1000, 1000],
        [10000, 1000, 1000],
        [10001, 500, 500],
        [50000, 500, 2500],
        [50001, 500, 2500],
        [50010, 500, 2501],
        [60000, 500, 3000]
    ];
    for (const [amount, rate, fee] of cases)
    {
        assert.equal(domain.getFeeBps(amount), rate);
        assert.equal(domain.calculateFee(amount, rate), fee);
    }
});

test('拒绝浮点分负数非数字和安全整数溢出', () =>
{
    for (const value of [-1, 0.1, NaN, Infinity, '100', Number.MAX_SAFE_INTEGER + 1])
    {
        assert.throws(() => domain.assertCents(value), errorCode('INVALID_AMOUNT'));
    }
    assert.throws(() => domain.calculateFee(1000, 10001), errorCode('INVALID_FEE_RATE'));
    assert.throws(() => domain.quoteRental(
    {
        dailyRentCents: Number.MAX_SAFE_INTEGER,
        depositCents: 0,
        startAt: 0,
        endAt: 2 * domain.dayMs
    }), errorCode('INVALID_AMOUNT'));
});

test('双方费用分别计算平台券不减少出租人所得', () =>
{
    const quote = domain.buildQuote(makeItem(
    {
        dailyRentCents: 10000
    }), 0, domain.dayMs, 500);
    assert.equal(quote.borrowerFeeCents, 1000);
    assert.equal(quote.ownerFeeCents, 1000);
    assert.equal(quote.payableCents, 13500);
    assert.equal(quote.ownerReceivableCents, 9000);
    assert.equal(quote.platformFeeCents, 2000);
    assert.equal(quote.platformContributionCents, 1500);
});

test('多日订单不会提高押金上限且漏选押金不会自动免押', () =>
{
    const quote = domain.buildQuote(makeItem(), 0, 7 * domain.dayMs);
    assert.equal(quote.days, 7);
    assert.equal(quote.rentCents, 21000);
    assert.equal(quote.depositCents, 3000);
    assert.throws(() => domain.buildQuote(makeItem(
    {
        depositCents: 3001
    }), 0, 7 * domain.dayMs), errorCode('DEPOSIT_EXCEEDS_DAILY_RENT'));
    assert.equal(domain.buildQuote(makeItem(
    {
        depositCents: 0
    }), 0, domain.dayMs).depositCents, 0);
    assert.throws(() => domain.validateItemPricing(
    {
        dailyRentCents: 3000
    }), errorCode('DEPOSIT_REQUIRED'));
});

test('下调日租金后原押金超限须先调整', () =>
{
    assert.throws(() => domain.validateItemPricing(makeItem(
    {
        dailyRentCents: 2000
    })), errorCode('DEPOSIT_EXCEEDS_DAILY_RENT'));
    assert.equal(domain.validateItemPricing(makeItem(
    {
        dailyRentCents: 2000,
        depositCents: 2000
    })).depositCents, 2000);
});

test('计费不足24小时仍为一天超过24小时为两天', () =>
{
    assert.equal(domain.getBillableDays(0, 1), 1);
    assert.equal(domain.getBillableDays(0, domain.dayMs), 1);
    assert.equal(domain.getBillableDays(0, domain.dayMs + 1), 2);
    assert.throws(() => domain.getBillableDays(10, 10), errorCode('INVALID_RENTAL_WINDOW'));
});

test('周租按实际天数自动组合最低日周价格并保存计费明细', () =>
{
    const rates = [
        [1, 4000, 0, 1],
        [5, 20000, 0, 5],
        [6, 20000, 1, 0],
        [7, 20000, 1, 0],
        [8, 24000, 1, 1],
        [12, 40000, 1, 5],
        [13, 40000, 2, 0],
        [14, 40000, 2, 0],
        [15, 44000, 2, 1]
    ];
    for (const [days, expected, weeks, dailyUnits] of rates)
    {
        const quote = domain.quoteRental(
        {
            dailyRentCents: 4000,
            weeklyRentCents: 20000,
            depositCents: 0,
            startAt: 0,
            endAt: days * domain.dayMs
        });
        assert.equal(quote.days, days);
        assert.equal(quote.rentCents, expected);
        assert.equal(quote.weeklyRentCents, 20000);
        assert.equal(quote.weeklyPricingMode, 'bestPrice');
        assert.equal(quote.pricingBreakdown.weeklyUnits, weeks);
        assert.equal(quote.pricingBreakdown.dailyUnits, dailyUnits);
        assert.equal(quote.pricingBreakdown.totalCents, expected);
    }
    const canon = domain.buildQuote(makeItem(
    {
        dailyRentCents: 3000,
        weeklyRentCents: 15000,
        depositCents: 0
    }), 0, 8 * domain.dayMs);
    assert.equal(canon.rentCents, 18000);
    assert.equal(canon.payableCents, 18900);
});

test('周租支持只计完整周且清除周价后恢复旧日租计费', () =>
{
    const item = makeItem(
    {
        dailyRentCents: 4000,
        weeklyRentCents: 20000,
        weeklyPricingMode: 'fullWeeks',
        depositCents: 0
    });
    assert.equal(domain.buildQuote(item, 0, 6 * domain.dayMs).rentCents, 24000);
    assert.equal(domain.buildQuote(item, 0, 7 * domain.dayMs).rentCents, 20000);
    assert.equal(domain.buildQuote(item, 0, 13 * domain.dayMs).rentCents, 44000);
    item.weeklyRentCents = null;
    const daily = domain.buildQuote(item, 0, 7 * domain.dayMs);
    assert.equal(daily.rentCents, 28000);
    assert.equal(daily.weeklyRentCents, undefined);
    assert.equal(daily.pricingBreakdown.mode, 'daily');
    assert.equal(daily.pricingBreakdown.dailyUnits, 7);
    assert.equal(domain.buildQuote(makeItem(
    {
        weeklyRentCents: 50000
    }), 0, 7 * domain.dayMs).rentCents, 21000);
});

test('周租拒绝零价错误单位及无效计费方式', () =>
{
    for (const weeklyRentCents of [-1, 0.1, NaN, Infinity, '20000'])
    {
        assert.throws(() => domain.validateItemPricing(makeItem(
        {
            weeklyRentCents
        })), errorCode('INVALID_AMOUNT'));
    }
    assert.throws(() => domain.validateItemPricing(makeItem(
    {
        weeklyRentCents: 0
    })), errorCode('INVALID_WEEKLY_RENT'));
    assert.throws(() => domain.validateItemPricing(makeItem(
    {
        weeklyRentCents: 15000,
        weeklyPricingMode: 'unknown'
    })), errorCode('INVALID_WEEKLY_PRICING_MODE'));
});

test('提前归还锁定原费率并退还相应双方佣金', () =>
{
    const order = makeOrder();
    const refund = domain.calculateRefund(order, order.startAt + domain.dayMs);
    assert.equal(refund.usedDays, 1);
    assert.equal(refund.usedRentCents, 10000);
    assert.equal(refund.feeBps, 500);
    assert.equal(refund.borrowerFeeCents, 500);
    assert.equal(refund.borrowerFeeRefundCents, 500);
    assert.equal(refund.ownerFeeRefundCents, 500);
    assert.equal(refund.cashRefundCents, 10500);
    assert.equal(refund.ownerReceivableCents, 9500);
    assert.equal(order.quote.rentCents, 20000);
});

test('部分退款不会退回未实际支付的平台券金额或重复退押金', () =>
{
    const order = makeOrder();
    order.quote.couponCents = 15000;
    order.quote.discountCents = 15000;
    order.quote.payableCents = 9000;
    const refund = domain.calculateRefund(order, order.startAt + domain.dayMs);
    assert.equal(refund.couponAdjustmentCents, 5000);
    assert.equal(refund.cashRefundCents, 5500);
    assert.equal(refund.depositCents, 3000);
    assert.ok(refund.cashRefundCents <= order.quote.payableCents - order.quote.depositCents);
});

test('原租期结束后归还不退租金且最低计费仍为一天', () =>
{
    const order = makeOrder();
    assert.equal(domain.calculateRefund(order, order.endAt + domain.dayMs).cashRefundCents, 0);
    assert.equal(domain.calculateRefund(order, order.startAt + 1).usedDays, 1);
});

test('周租提前归还按原日周快照重算并锁定原佣金档位', () =>
{
    const item = makeItem(
    {
        dailyRentCents: 4000,
        weeklyRentCents: 20000,
        depositCents: 4000
    });
    const order = makeOrder(
    {
        startAt: 0,
        endAt: 14 * domain.dayMs,
        quote: domain.buildQuote(item, 0, 14 * domain.dayMs)
    });
    const refund = domain.calculateRefund(order, 8 * domain.dayMs);
    assert.equal(refund.usedRentCents, 24000);
    assert.equal(refund.feeBps, 500);
    assert.equal(refund.cashRefundCents, 16800);
    assert.equal(refund.ownerReceivableCents, 22800);
    assert.equal(domain.calculateRefund(order, domain.dayMs).borrowerFeeCents, 200);
    assert.equal(domain.calculateRefund(order, order.endAt).cashRefundCents, 0);
    const fullWeek = makeOrder(
    {
        startAt: 0,
        endAt: 7 * domain.dayMs,
        quote: domain.buildQuote(Object.assign(
        {
        }, item,
        {
            weeklyPricingMode: 'fullWeeks'
        }), 0, 7 * domain.dayMs)
    });
    const capped = domain.calculateRefund(fullWeek, 6 * domain.dayMs);
    assert.equal(capped.usedRentCents, 20000);
    assert.equal(capped.cashRefundCents, 0);
    assert.equal(capped.pricingBreakdown.totalCents, 20000);
    assert.equal(capped.pricingBreakdown.capDiscountCents, 4000);
});

test('周租价格只向已认证用户返回且公开文字遮挡周租数字', () =>
{
    const item = makeItem(
    {
        weeklyRentCents: 15000,
        weeklyPricingMode: 'bestPrice',
        description: '周租150，150/周，日租30'
    });
    const publicItem = domain.sanitizeItem(item, false);
    assert.equal(publicItem.weeklyRentCents, undefined);
    assert.equal(publicItem.weeklyPricingMode, undefined);
    assert.doesNotMatch(publicItem.description, /150|30/);
    const verified = domain.sanitizeItem(item, true);
    assert.equal(verified.weeklyRentCents, 15000);
    assert.equal(verified.weeklyPricingMode, 'bestPrice');
});

test('续租按新增租金独立分档原订单费率不变且不增收押金', () =>
{
    const order = makeOrder();
    const extension = domain.calculateExtension(order, order.endAt + domain.dayMs, order.endAt - 12 * domain.hourMs);
    assert.equal(extension.quote.rentCents, 10000);
    assert.equal(extension.quote.feeBps, 1000);
    assert.equal(extension.quote.depositCents, 0);
    assert.equal(order.quote.feeBps, 500);
    assert.throws(() => domain.calculateExtension(order, order.endAt + domain.dayMs, order.endAt - 12 * domain.hourMs + 1), errorCode('EXTENSION_TOO_LATE'));
    assert.throws(() => domain.calculateExtension(order, order.endAt + domain.dayMs + 10 * domain.minuteMs, order.startAt), errorCode('OUTSIDE_SERVICE_HOURS'));
});

test('周租续租单独计费且沿用原订单周价快照', () =>
{
    const order = makeOrder();
    order.quote.weeklyRentCents = 20000;
    order.quote.weeklyPricingMode = 'bestPrice';
    order.quote.dailyRentCents = 4000;
    const extension = domain.calculateExtension(order, order.endAt + 8 * domain.dayMs, order.endAt - 12 * domain.hourMs);
    assert.equal(extension.quote.rentCents, 24000);
    assert.equal(extension.quote.weeklyRentCents, 20000);
    assert.equal(extension.quote.depositCents, 0);
    assert.equal(extension.quote.pricingBreakdown.weeklyUnits, 1);
    assert.equal(extension.quote.pricingBreakdown.dailyUnits, 1);
});

test('逾期先扣30分钟宽限再按小时计费每24小时最多一日', () =>
{
    const endAt = time('2026-10-23T18:00:00');
    assert.equal(domain.calculateLateFee(2400, endAt, endAt + 30 * domain.minuteMs), 0);
    assert.equal(domain.calculateLateFee(2400, endAt, endAt + 30 * domain.minuteMs + 1), 100);
    assert.equal(domain.calculateLateFee(2400, endAt, endAt + 90 * domain.minuteMs), 100);
    assert.equal(domain.calculateLateFee(2400, endAt, endAt + 90 * domain.minuteMs + 1), 200);
    assert.equal(domain.calculateLateFee(2400, endAt, endAt + 24 * domain.hourMs + 30 * domain.minuteMs), 2400);
    assert.equal(domain.calculateLateFee(2400, endAt, endAt + 24 * domain.hourMs + 30 * domain.minuteMs + 1), 2500);
    assert.equal(domain.calculateLateFee(1001, endAt, endAt + 24 * domain.hourMs + 30 * domain.minuteMs), 1001);
});

test('服务时段按上海时间计算不受执行机器时区影响', () =>
{
    assert.equal(domain.isServiceSlot(time('2026-10-23T18:00:00')), true);
    assert.equal(domain.isServiceSlot(time('2026-10-23T19:45:00')), true);
    assert.equal(domain.isServiceSlot(time('2026-10-23T20:00:00')), false);
    assert.equal(domain.isServiceSlot(time('2026-10-23T17:45:00')), false);
    assert.equal(domain.isServiceSlot(time('2026-10-23T18:01:00')), false);
    assert.equal(domain.isServiceSlot(time('2026-10-23T18:00:01')), false);
    assert.equal(domain.getSlotKey(time('2026-10-23T18:15:00')), 'zhuhai-main_20261023_1815');
});

test('预约至少提前24小时起止均为有效服务预约段', () =>
{
    const now = time('2026-10-22T18:00:00');
    const startAt = now + domain.dayMs;
    const endAt = startAt + domain.dayMs;
    assert.equal(domain.validateReservation(
    {
        startAt,
        endAt,
        now
    }).startAt, startAt);
    assert.throws(() => domain.validateReservation(
    {
        startAt,
        endAt,
        now: now + 1
    }), errorCode('RESERVATION_TOO_SOON'));
    assert.throws(() => domain.validateReservation(
    {
        startAt,
        endAt: endAt + 5 * domain.minuteMs,
        now
    }), errorCode('OUTSIDE_SERVICE_HOURS'));
});

test('出租人确认累计两个服务小时并受取件前两小时截止约束', () =>
{
    const createdAt = time('2026-10-21T19:00:00');
    const nextDay = time('2026-10-22T19:00:00');
    assert.equal(domain.addServiceHours(createdAt, 2), nextDay);
    assert.equal(domain.calculateOwnerDeadline(createdAt, time('2026-10-24T18:00:00')), nextDay);
    assert.equal(domain.calculateOwnerDeadline(createdAt, time('2026-10-22T19:00:00')), time('2026-10-22T17:00:00'));
    assert.equal(domain.addServiceHours(time('2026-10-21T08:00:00'), 2), time('2026-10-21T20:00:00'));
});

test('预约租期最短为连续24小时而不是同一晚的短时段', () =>
{
    const now = time('2026-10-22T18:00:00');
    const startAt = now + domain.dayMs;
    assert.throws(() => domain.validateReservation(
    {
        startAt,
        endAt: startAt + 15 * domain.minuteMs,
        now
    }), errorCode('RENTAL_TOO_SHORT'));
    assert.throws(() => domain.validateReservation(
    {
        startAt: startAt + 15 * domain.minuteMs,
        endAt: startAt + domain.dayMs,
        now
    }), errorCode('RENTAL_TOO_SHORT'));
    assert.equal(domain.validateReservation(
    {
        startAt,
        endAt: startAt + domain.dayMs,
        now
    }).endAt, startAt + domain.dayMs);
});

test('相邻租期恰好预留两小时可用小于两小时冲突', () =>
{
    const startAt = time('2026-10-24T18:00:00');
    const endAt = startAt + domain.dayMs;
    const existing = [
    {
        orderId: 'old',
        startAt: startAt - domain.dayMs,
        endAt: startAt - 2 * domain.hourMs,
        status: 'pendingDropoff'
    }];
    assert.equal(domain.hasConflict(startAt, endAt, existing), false);
    existing[0].endAt += 1;
    assert.equal(domain.hasConflict(startAt, endAt, existing), true);
    assert.equal(domain.hasConflict(startAt, endAt, existing, 'old'), false);
});

test('取消完成及已经到期的支付占用不阻断新的有效预约', () =>
{
    const startAt = time('2026-10-24T18:00:00');
    const endAt = startAt + domain.dayMs;
    const now = startAt - 2 * domain.dayMs;
    for (const status of ['cancelled', 'completed', 'rejected'])
    {
        assert.equal(domain.hasConflict(startAt, endAt, [
        {
            startAt,
            endAt,
            status
        }]), false);
    }
    assert.equal(domain.hasConflict(startAt, endAt, [
    {
        startAt,
        endAt,
        status: 'pendingPayment',
        paymentDeadline: now
    }], null, now), false);
    assert.equal(domain.hasConflict(startAt, endAt, [
    {
        startAt,
        endAt,
        status: 'pendingPayment',
        paymentDeadline: now + 1
    }], null, now), true);
});

test('不可租日期采用上海整日边界且错误日期不默默忽略', () =>
{
    const startAt = time('2026-10-24T18:00:00');
    const item = makeItem(
    {
        unavailable: ['2026-10-24']
    });
    assert.throws(() => domain.assertAvailable(item, startAt, startAt + domain.dayMs), errorCode('ITEM_DATE_BLOCKED'));
    assert.equal(domain.assertAvailable(item, time('2026-10-25T18:00:00'), time('2026-10-26T18:00:00')), true);
    assert.throws(() => domain.normalizeUnavailable(['2026-02-30']), errorCode('INVALID_UNAVAILABLE_DATES'));
});

test('逾期未归还设备阻止不确定的新预约', () =>
{
    const now = time('2026-10-24T18:00:00');
    const reservations = [
    {
        id: 'overdue',
        status: 'renting',
        startAt: now - 2 * domain.dayMs,
        endAt: now - domain.dayMs
    }];
    assert.throws(() => domain.assertAvailable(makeItem(), now + domain.dayMs, now + 2 * domain.dayMs, reservations, null, now), errorCode('ITEM_AWAITING_RETURN'));
});

test('同一15分钟交接段最多两笔且排除同订单重新预约', () =>
{
    const at = time('2026-10-24T18:00:00');
    const slots = [
    {
        orderId: 'first',
        at
    },
    {
        orderId: 'second',
        slotAt: at
    }];
    assert.throws(() => domain.assertSlotCapacity(at, slots), errorCode('SLOT_FULL'));
    assert.equal(domain.assertSlotCapacity(at, slots, Object.create(null), 'first'), 1);
    const anonymousSlots = [Object.fromEntries([
        ['at', at]
    ]), Object.fromEntries([
        ['at', at]
    ])];
    assert.throws(() => domain.assertSlotCapacity(at, anonymousSlots), errorCode('SLOT_FULL'));
    assert.equal(domain.assertSlotCapacity(at, [
    {
        at,
        status: 'cancelled'
    }]), 2);
});

test('可选预约段都满足提前24小时服务范围及15分钟间隔', () =>
{
    const now = time('2026-10-21T19:55:00');
    const slots = domain.nextServiceSlots(now, 12);
    assert.equal(slots.length, 12);
    assert.equal(slots[0], time('2026-10-23T18:00:00'));
    assert.ok(slots.every((slot) => domain.isServiceSlot(slot) && slot >= now + domain.dayMs));
});

test('公开设备白名单不返回价格押金估值所有者和联系方式', () =>
{
    const item = makeItem(
    {
        title: '相机 日租30元 微信abc1234',
        phone: '13812345678',
        ownerName: '测试人',
        secret: 'secret',
        quote:
        {
            rentCents: 3000
        },
        estimatedValueCents: 800000,
        images: ['cloud://env/public/item.png', 'cloud://env/verification/person.png']
    });
    const view = domain.sanitizeItem(item, false);
    for (const key of ['dailyRentCents', 'depositCents', 'ownerId', 'phone', 'ownerName', 'estimatedValueCents', 'quote', 'secret'])
    {
        assert.equal(Object.hasOwn(view, key), false);
    }
    assert.equal(view.priceHidden, true);
    assert.equal(view.images.length, 1);
    assert.ok(!view.title.includes('30元') && !view.title.includes('abc1234'));
    const verified = domain.sanitizeItem(item, true);
    assert.equal(verified.dailyRentCents, 3000);
    assert.equal(verified.depositCents, 3000);
    assert.equal(Object.hasOwn(verified, 'ownerId'), false);
});

test('公开文本字段不能夹带嵌套私有对象', () =>
{
    const view = domain.sanitizeItem(makeItem(
    {
        description:
        {
            dailyRentCents: 3000
        },
        accessories: ['三脚架',
        {
            phone: '13812345678'
        }]
    }), false);
    assert.equal(Object.hasOwn(view, 'description'), false);
    assert.deepEqual(view.accessories, ['三脚架']);
});

test('手机号或校内认证未完成以及自租均被服务端规则拒绝', () =>
{
    const user =
    {
        id: 'borrower-1',
        phoneVerified: true,
        verificationStatus: 'approved'
    };
    assert.equal(domain.assertVerified(user), user);
    assert.throws(() => domain.assertVerified(null), errorCode('LOGIN_REQUIRED'));
    assert.throws(() => domain.assertVerified(
    {
        ...user,
        phoneVerified: false
    }), errorCode('VERIFICATION_REQUIRED'));
    assert.throws(() => domain.assertNotSelfRental(makeItem(),
    {
        ...user,
        id: 'owner-1'
    }), errorCode('SELF_RENTAL_FORBIDDEN'));
    assert.throws(() => domain.assertVerified(
    {
        ...user,
        ageBand: 'minor',
        guardianConsent: true
    }), errorCode('GUARDIAN_VERIFICATION_REQUIRED'));
    assert.equal(domain.assertVerified(
    {
        ...user,
        ageBand: 'minor',
        guardianVerified: true
    }).id, user.id);
});

test('岗位权限隔离且普通人不能访问他人订单', () =>
{
    assert.equal(domain.hasStaffRole(
    {
        id: 'finance',
        roles: ['finance']
    }, 'handoff'), false);
    assert.equal(domain.hasStaffRole(
    {
        id: 'operator',
        roles: ['operator']
    }, 'handoff'), true);
    assert.throws(() => domain.assertStaff(
    {
        id: 'borrower',
        roles: []
    }, 'finance'), errorCode('FORBIDDEN'));
    assert.throws(() => domain.assertOrderParticipant(makeOrder(),
    {
        id: 'outsider'
    }), errorCode('FORBIDDEN'));
});

test('四次交接必须按照实际订单阶段逐步执行', () =>
{
    const cases = [
        ['ownerDrop', 'pendingDropoff', 'pendingPickup', 'platform'],
        ['borrowerPickup', 'pendingPickup', 'renting', 'borrower'],
        ['borrowerReturn', 'renting', 'pendingInspection', 'platform'],
        ['ownerCollect', 'pendingResolution', 'pendingResolution', 'owner']
    ];
    for (const [purpose, status, nextStatus, custody] of cases)
    {
        const next = domain.validateHandoff(makeOrder(
        {
            status
        }), purpose);
        assert.equal(next.nextStatus, nextStatus);
        assert.equal(next.nextCustodyStatus, custody);
    }
    assert.throws(() => domain.validateHandoff(makeOrder(
    {
        status: 'pendingDropoff'
    }), 'borrowerPickup'), errorCode('ORDER_STATE_INVALID'));
    assert.throws(() => domain.validateHandoff(makeOrder(
    {
        status: 'pendingResolution',
        custodyStatus: 'owner'
    }), 'ownerCollect'), errorCode('HANDOFF_ALREADY_COMPLETED'));
});

test('凭证绑定订单角色用途期限并阻止重复核销', () =>
{
    const order = makeOrder(
    {
        status: 'pendingPickup'
    });
    const now = order.startAt;
    const credential =
    {
        orderId: order.id,
        userId: order.borrowerId,
        purpose: 'borrowerPickup',
        codeHash: 'hash-123',
        expiresAt: now + 1,
        issuedAt: now - 1
    };
    assert.equal(domain.validateCredential(credential, order, order.borrowerId, 'borrowerPickup', 'hash-123', now), credential);
    assert.throws(() => domain.validateCredential(credential, order, order.ownerId, 'borrowerPickup', 'hash-123', now), errorCode('CREDENTIAL_OWNER_MISMATCH'));
    assert.throws(() => domain.validateCredential(
    {
        ...credential,
        usedAt: 0
    }, order, order.borrowerId, 'borrowerPickup', 'hash-123', now), errorCode('CREDENTIAL_ALREADY_USED'));
    assert.throws(() => domain.validateCredential(
    {
        ...credential,
        expiresAt: now
    }, order, order.borrowerId, 'borrowerPickup', 'hash-123', now), errorCode('CREDENTIAL_EXPIRED'));
    assert.throws(() => domain.validateCredential(credential, order, order.borrowerId, 'borrowerPickup', 'wrong', now), errorCode('INVALID_CREDENTIAL'));
});

test('资金完成后仍可取回设备且取回后不再出现重复交接入口', () =>
{
    const user =
    {
        id: 'owner-1'
    };
    const order = makeOrder(
    {
        status: 'completed',
        custodyStatus: 'platformAfterReturn'
    });
    assert.ok(domain.getOrderActions(order, user).includes('ownerCollect'));
    const transition = domain.validateHandoff(order, 'ownerCollect');
    assert.equal(transition.nextStatus, 'completed');
    order.custodyStatus = 'collected';
    assert.equal(domain.getOrderActions(order, user).includes('ownerCollect'), false);
    assert.throws(() => domain.validateHandoff(order, 'ownerCollect'), errorCode('HANDOFF_ALREADY_COMPLETED'));
});
