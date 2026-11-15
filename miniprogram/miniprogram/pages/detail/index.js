const api = require('../../services/api');
const kit = require('../../components/helpers');

function periodDateLabel(value)
{
    const parts = String(value || '').split('-');
    return parts.length === 3 ? Number(parts[1]) + '月' + Number(parts[2]) + '日' : value;
}

Page(
{
    data: Object.assign(
    {
        loading: true,
        error: '',
        busy: false,
        itemId: '',
        item: null,
        quote: null,
        quoting: false,
        galleryImages: [],
        quoteError: '',
        agreement: false,
        viewerIsOwner: false,
        availability: [],
        startDateLabel: '',
        endDateLabel: ''
    }, kit.defaultPeriod()),
    ...kit.commonMethods(),
    onLoad(options)
    {
        const dates = kit.defaultPeriod();
        this.setData(
        {
            itemId: options.itemId || '',
            ...dates,
            startDateLabel: periodDateLabel(dates.startDate),
            endDateLabel: periodDateLabel(dates.endDate)
        });
    },
    onShow()
    {
        this.loadData();
    },
    loadData()
    {
        return kit.load(this, async () =>
        {
            const result = await api.call('getItem',
            {
                itemId: this.data.itemId
            });
            const item = kit.decorateItem(result.item);
            this.setData(
            {
                item,
                galleryImages: (item.images || []).filter(function isEquipmentPhoto(image)
                {
                    return !/placeholder|\/assets\/products\//.test(image);
                }),
                viewerIsOwner: Boolean(this.data.user && item.ownerId === this.data.user
                    .id),
                availability: (result.availability || []).map(range => Object.assign(
                {

                }, range,
                {
                    label: kit.dateLabel(range.startAt) + ' 至 ' + kit.dateLabel(
                        range.endAt)
                }))
            });
            if (!this.data.viewerIsOwner) await this.loadQuote();
        });
    },
    async loadQuote()
    {
        const requestId = (this.quoteRequestId || 0) + 1;
        this.quoteRequestId = requestId;
        this.setData(
        {
            quoting: true,
            quote: null,
            quoteError: ''
        });
        try
        {
            const result = await api.call('quoteOrder', Object.assign(
            {
                itemId: this.data.itemId
            }, kit.period(this.data)));
            if (requestId !== this.quoteRequestId) return;
            const quote = result.quote;
            this.setData(
            {
                quote: Object.assign(
                {

                }, quote,
                {
                    rentText: kit.money(quote.rentCents),
                    feeText: kit.money(quote.borrowerFeeCents),
                    depositText: kit.money(quote.depositCents),
                    payableText: kit.money(quote.payableCents),
                    ownerFeeText: kit.money(quote.ownerFeeCents),
                    feePercent: Number(quote.feeBps) / 100,
                    pricingText: kit.rentalPricingText(quote)
                }),
                quoteError: ''
            });
        }
        catch (error)
        {
            if (requestId !== this.quoteRequestId) return;
            this.setData(
            {
                quote: null,
                quoteError: error.message || '当前租期不可预约，请调整时间。'
            });
        }
        finally
        {
            if (requestId === this.quoteRequestId)
            {
                this.setData(
                {
                    quoting: false
                });
            }
        }
    },
    changeDate(event)
    {
        const field = event.currentTarget.dataset.field;
        const update =
        {
            [field]: event.detail.value
        };
        if (field === 'startDate' || field === 'endDate')
        {
            update[field + 'Label'] = periodDateLabel(event.detail.value);
        }
        this.setData(update);
        this.loadQuote();
    },
    changeAgreement(event)
    {
        this.setData(
        {
            agreement: event.detail.value.includes('yes')
        });
    },
    async requestOrder()
    {
        if (!kit.guard()) return;
        if (this.data.quoting) return wx.showToast(
        {
            title: '正在更新报价，请稍候',
            icon: 'none'
        });
        if (!this.data.agreement) return wx.showToast(
        {
            title: '请先确认租赁规则及合同',
            icon: 'none'
        });
        if (!this.data.quote) return wx.showToast(
        {
            title: '请先选择可预约的租期',
            icon: 'none'
        });
        await kit.run(this, async () =>
        {
            const result = await api.call('createOrder', Object.assign(
            {
                itemId: this.data.itemId,
                agreementAccepted: true
            }, kit.period(this.data)));
            if (api.subscribe) await api.subscribe().catch(() =>
            {

            });
            wx.redirectTo(
            {
                url: '/pages/order-detail/index?orderId=' + result.order.id
            });
        });
    },
    editItem()
    {
        wx.navigateTo(
        {
            url: '/pages/publish/index?itemId=' + this.data.itemId
        });
    },
    contactPlatform()
    {
        wx.navigateTo(
        {
            url: '/pages/tickets/index'
        });
    },
    previewGallery(event)
    {
        wx.previewImage(
        {
            current: this.data.galleryImages[Number(event.currentTarget.dataset.index || 0)],
            urls: this.data.galleryImages
        });
    }
});
