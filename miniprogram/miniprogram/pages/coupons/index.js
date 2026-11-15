const api = require('../../services/api');
const kit = require('../../components/helpers');

Page(
{
    data:
    {
        loading: true,
        error: '',
        busy: false,
        coupons: [],
        enabled: false
    },
    ...kit.commonMethods(),
    onShow()
    {
        this.loadData();
    },
    loadData()
    {
        return kit.load(this, async () =>
        {
            const result = await api.call('getCoupons',
            {

            });
            this.setData(
            {
                enabled: result.enabled,
                coupons: (result.coupons || []).map(coupon => Object.assign(
                {

                }, coupon,
                {
                    amountText: kit.money(coupon.amountCents),
                    minimumText: kit.money(coupon.minimumRentCents || coupon
                        .minRentCents || 0),
                    expiresLabel: kit.dateLabel(coupon.expiresAt),
                    claimLabel: coupon.claim ? (
                    {
                        available: '已领取',
                        reserved: '订单占用中',
                        used: '已使用'
                    })[coupon.claim.status] || '已领取' : '领取优惠券'
                }))
            });
        });
    },
    async claim(event)
    {
        await kit.run(this, async () =>
        {
            await api.call('claimCoupon',
            {
                couponId: event.currentTarget.dataset.id
            });
            await this.loadData();
        }, '优惠券已领取');
    }
});
