const
{
    ensure
} = require('./errors');
const
{
    isServiceSlot
} = require('./time');

const dayMs = 86400000;
const hourMs = 3600000;

function assertCents(value, name = '金额')
{
    ensure(Number.isSafeInteger(value) && value >= 0, 'INVALID_AMOUNT', `${name}须为非负整数分`);
    return value;
}

function assertPositiveDuration(startAt, endAt)
{
    ensure(Number.isSafeInteger(startAt) && Number.isSafeInteger(endAt) && endAt > startAt, 'INVALID_RENTAL_WINDOW', '请选择有效的起止时间');
}

function safeAdd(...values)
{
    const result = values.reduce((total, value) => total + assertCents(value), 0);
    return assertCents(result);
}

function getFeeBps(rentCents)
{
    assertCents(rentCents, '租金');
    return rentCents <= 10000 ? 1000 : 500;
}

function calculateFee(rentCents, feeBps)
{
    assertCents(rentCents, '租金');
    ensure(Number.isInteger(feeBps) && feeBps >= 0 && feeBps <= 10000, 'INVALID_FEE_RATE', '佣金比例无效');
    const whole = Math.floor(rentCents / 10000) * feeBps;
    const fraction = Math.floor(((rentCents % 10000) * feeBps + 5000) / 10000);
    return assertCents(whole + fraction, '佣金');
}

function assertDeposit(dailyRentCents, depositCents)
{
    assertCents(dailyRentCents, '日租金');
    assertCents(depositCents, '押金');
    ensure(depositCents <= dailyRentCents, 'DEPOSIT_EXCEEDS_DAILY_RENT', '押金不能超过一天租金');
    return depositCents;
}

function validateItemPricing(item)
{
    ensure(item && typeof item === 'object', 'INVALID_ITEM', '设备资料无效');
    ensure(Object.prototype.hasOwnProperty.call(item, 'depositCents'), 'DEPOSIT_REQUIRED', '请选择免押或填写押金');
    assertDeposit(item.dailyRentCents, item.depositCents);
    if (item.weeklyRentCents !== undefined && item.weeklyRentCents !== null)
    {
        ensure(assertCents(item.weeklyRentCents, '周租金') > 0, 'INVALID_WEEKLY_RENT', '周租金须大于零');
        getWeeklyPricingMode(item.weeklyPricingMode);
    }
    return item;
}

function getBillableDays(startAt, endAt)
{
    assertPositiveDuration(startAt, endAt);
    return Math.max(1, Math.ceil((endAt - startAt) / dayMs));
}

function getWeeklyPricingMode(value)
{
    const mode = value === undefined || value === null ? 'bestPrice' : value;
    ensure(['bestPrice', 'fullWeeks'].includes(mode), 'INVALID_WEEKLY_PRICING_MODE', '周租计费方式无效');
    return mode;
}

function getRentalPricing(dailyRentCents, weeklyRentCents, days, weeklyPricingMode)
{
    assertCents(dailyRentCents, '日租金');
    ensure(Number.isSafeInteger(days) && days >= 1, 'INVALID_RENTAL_WINDOW', '计费天数无效');
    let weeklyUnits = 0;
    let dailyUnits = days;
    let mode = 'daily';
    const weeklyPrice = weeklyRentCents === undefined || weeklyRentCents === null ? null : assertCents(weeklyRentCents, '周租金');
    if (weeklyPrice !== null)
    {
        ensure(weeklyPrice > 0, 'INVALID_WEEKLY_RENT', '周租金须大于零');
        mode = getWeeklyPricingMode(weeklyPricingMode);
        if (weeklyPrice < dailyRentCents * 7 || mode === 'fullWeeks')
        {
            weeklyUnits = Math.floor(days / 7);
            dailyUnits = days % 7;
            if (mode === 'bestPrice' && dailyUnits * dailyRentCents > weeklyPrice)
            {
                weeklyUnits += 1;
                dailyUnits = 0;
            }
        }
    }
    const weeklySubtotalCents = assertCents((weeklyPrice || 0) * weeklyUnits, '周租金合计');
    const dailySubtotalCents = assertCents(dailyRentCents * dailyUnits, '日租金合计');
    return (
    {
        mode,
        days,
        weeklyUnits,
        dailyUnits,
        weeklyRentCents: weeklyPrice,
        dailyRentCents,
        weeklySubtotalCents,
        dailySubtotalCents,
        totalCents: safeAdd(weeklySubtotalCents, dailySubtotalCents)
    });
}

function quoteRental(input)
{
    ensure(input && typeof input === 'object', 'INVALID_QUOTE', '报价资料无效');
    const dailyRentCents = assertCents(input.dailyRentCents, '日租金');
    const depositCents = assertDeposit(dailyRentCents, input.depositCents);
    const days = getBillableDays(input.startAt, input.endAt);
    const pricingBreakdown = getRentalPricing(dailyRentCents, input.weeklyRentCents, days, input.weeklyPricingMode);
    const rentCents = pricingBreakdown.totalCents;
    const feeBps = input.feeBps === undefined ? getFeeBps(rentCents) : input.feeBps;
    const borrowerFeeCents = calculateFee(rentCents, feeBps);
    const ownerFeeCents = calculateFee(rentCents, feeBps);
    const requestedCoupon = input.couponCents === undefined ? (input.discountCents || 0) : input.couponCents;
    const couponCents = Math.min(assertCents(requestedCoupon, '优惠金额'), rentCents);
    const beforeDiscountCents = safeAdd(rentCents, borrowerFeeCents, depositCents);
    const quote =
    {
        days,
        dailyRentCents,
        pricingBreakdown,
        rentCents,
        feeBps,
        borrowerFeeCents,
        ownerFeeCents,
        depositCents,
        couponCents,
        discountCents: couponCents,
        payableCents: beforeDiscountCents - couponCents,
        ownerReceivableCents: rentCents - ownerFeeCents,
        platformFeeCents: safeAdd(borrowerFeeCents, ownerFeeCents),
        platformContributionCents: borrowerFeeCents + ownerFeeCents - couponCents
    };
    if (pricingBreakdown.weeklyRentCents !== null)
    {
        quote.weeklyRentCents = pricingBreakdown.weeklyRentCents;
        quote.weeklyPricingMode = pricingBreakdown.mode;
    }
    return quote;
}

function buildQuote(item, startAt, endAt, couponCents = 0)
{
    validateItemPricing(item);
    return quoteRental(
    {
        dailyRentCents: item.dailyRentCents,
        weeklyRentCents: item.weeklyRentCents,
        weeklyPricingMode: item.weeklyPricingMode,
        depositCents: item.depositCents,
        startAt,
        endAt,
        couponCents
    });
}

function calculateRefund(order, returnedAt)
{
    ensure(order && order.quote, 'INVALID_ORDER', '订单资料不完整');
    ensure(Number.isSafeInteger(returnedAt), 'INVALID_RETURN_TIME', '归还时间无效');
    const quote = order.quote;
    const originalRentCents = assertCents(quote.rentCents, '原租金');
    const originalDays = quote.days || getBillableDays(order.startAt, order.endAt);
    ensure(Number.isSafeInteger(originalDays) && originalDays >= 1, 'INVALID_ORDER', '订单计费天数无效');
    const dailyRentCents = quote.dailyRentCents === undefined ? originalRentCents / originalDays : quote.dailyRentCents;
    assertCents(dailyRentCents, '日租金');
    const usedDays = Math.min(originalDays, Math.max(1, Math.ceil((returnedAt - order.startAt) / dayMs)));
    const pricingBreakdown = getRentalPricing(dailyRentCents, quote.weeklyRentCents, usedDays, quote.weeklyPricingMode);
    const usedRentCents = quote.weeklyRentCents === undefined || quote.weeklyRentCents === null ? pricingBreakdown.totalCents : Math.min(originalRentCents, pricingBreakdown.totalCents);
    ensure(usedRentCents <= originalRentCents, 'INVALID_ORDER', '订单金额记录不一致');
    if (usedRentCents < pricingBreakdown.totalCents)
    {
        pricingBreakdown.originalQuoteCapCents = originalRentCents;
        pricingBreakdown.capDiscountCents = pricingBreakdown.totalCents - usedRentCents;
        pricingBreakdown.totalCents = usedRentCents;
    }
    const feeBps = quote.feeBps;
    const borrowerFeeCents = calculateFee(usedRentCents, feeBps);
    const ownerFeeCents = calculateFee(usedRentCents, feeBps);
    const rentRefundCents = originalRentCents - usedRentCents;
    const borrowerFeeRefundCents = assertCents(quote.borrowerFeeCents - borrowerFeeCents, '承租人佣金退款');
    const ownerFeeRefundCents = assertCents(quote.ownerFeeCents - ownerFeeCents, '出租人佣金调整');
    const originalCouponCents = assertCents(quote.couponCents === undefined ? (quote.discountCents || 0) : quote.couponCents, '原优惠金额');
    const retainedCouponCents = Math.min(originalCouponCents, usedRentCents);
    const couponAdjustmentCents = originalCouponCents - retainedCouponCents;
    const cashRefundCents = rentRefundCents + borrowerFeeRefundCents - couponAdjustmentCents;
    return (
    {
        usedDays,
        usedRentCents,
        pricingBreakdown,
        feeBps,
        borrowerFeeCents,
        ownerFeeCents,
        rentRefundCents,
        borrowerFeeRefundCents,
        ownerFeeRefundCents,
        couponAdjustmentCents,
        retainedCouponCents,
        cashRefundCents: assertCents(cashRefundCents, '退款金额'),
        refundCents: cashRefundCents,
        depositCents: assertCents(quote.depositCents, '押金'),
        ownerReceivableCents: usedRentCents - ownerFeeCents,
        platformFeeCents: safeAdd(borrowerFeeCents, ownerFeeCents)
    });
}

function calculateEarlyReturn(order, returnedAt)
{
    return calculateRefund(order, returnedAt);
}

function calculateExtension(order, newEndAt, now, settings = Object.create(null))
{
    ensure(order && order.quote, 'INVALID_ORDER', '订单资料不完整');
    ensure(order.status === 'renting', 'ORDER_STATE_INVALID', '当前订单不能申请续租');
    ensure(Number.isSafeInteger(now) && now <= order.endAt - 12 * hourMs, 'EXTENSION_TOO_LATE', '请至少提前12小时申请续租');
    ensure(Number.isSafeInteger(newEndAt) && newEndAt > order.endAt, 'INVALID_EXTENSION', '续租归还时间须晚于原归还时间');
    ensure(isServiceSlot(newEndAt, settings), 'OUTSIDE_SERVICE_HOURS', '请选择开放时段内的归还时间');
    const dailyRentCents = order.quote.dailyRentCents === undefined ? order.quote.rentCents / order.quote.days : order.quote.dailyRentCents;
    const quote = quoteRental(
    {
        dailyRentCents,
        weeklyRentCents: order.quote.weeklyRentCents,
        weeklyPricingMode: order.quote.weeklyPricingMode,
        depositCents: 0,
        startAt: order.endAt,
        endAt: newEndAt,
        couponCents: 0
    });
    return (
    {
        startAt: order.endAt,
        endAt: newEndAt,
        quote,
        payableCents: quote.payableCents
    });
}

function calculateLateFee(dailyRentCents, endAt, returnedAt)
{
    assertCents(dailyRentCents, '日租金');
    ensure(Number.isSafeInteger(endAt) && Number.isSafeInteger(returnedAt), 'INVALID_RETURN_TIME', '归还时间无效');
    const lateMs = Math.max(0, returnedAt - endAt - 30 * 60000);
    const hours = Math.ceil(lateMs / hourMs);
    const fullDays = Math.floor(hours / 24);
    const remainderHours = hours % 24;
    const fractionCents = Math.floor(dailyRentCents / 24) * remainderHours + Math.floor(((dailyRentCents % 24) * remainderHours + 12) / 24);
    return assertCents(fullDays * dailyRentCents + fractionCents, '逾期租金');
}

function calculateOverdue(dailyRentCents, endAt, returnedAt)
{
    return calculateLateFee(dailyRentCents, endAt, returnedAt);
}

module.exports =
{
    dayMs,
    hourMs,
    assertCents,
    assertDeposit,
    validateItemPricing,
    getFeeBps,
    calculateFee,
    getBillableDays,
    getRentalPricing,
    quoteRental,
    buildQuote,
    calculateRefund,
    calculateEarlyReturn,
    calculateExtension,
    calculateLateFee,
    calculateOverdue
};
