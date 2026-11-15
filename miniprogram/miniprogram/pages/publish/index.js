const api = require('../../services/api');
const kit = require('../../components/helpers');

Page(
{
    data:
    {
        loading: true,
        error: '',
        busy: false,
        itemId: '',
        title: '',
        category: '',
        model: '',
        description: '',
        condition: '',
        accessories: '',
        existingDamage: '',
        dailyRent: '',
        weeklyRent: '',
        weeklyPricingMode: 'bestPrice',
        depositMode: '',
        depositAmount: '',
        images: [],
        uploading: false,
        uploadFailed: false,
        fieldErrors:
        {
        },
        unavailable: [],
        blockedDate: kit.isoDate(Date.now() + 86400000),
        ownership: false,
        isDemo: api.isDemo()
    },
    ...kit.commonMethods(),
    bindField(event)
    {
        const field = event.currentTarget.dataset.field;
        this.setData(
        {
            [field]: event.detail.value,
            ['fieldErrors.' + field]: ''
        });
    },
    showFieldError(field, message)
    {
        this.setData(
        {
            ['fieldErrors.' + field]: message
        });
        wx.showToast(
        {
            title: message,
            icon: 'none'
        });
    },
    onLoad(options)
    {
        this.setData(
        {
            itemId: options.itemId || ''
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
            if (!this.data.itemId) return;
            const result = await api.call('listMyItems',
            {

            });
            const item = (result.items || []).find(value => value.id === this.data.itemId);
            if (!item) throw new Error('没有找到可编辑的设备。');
            this.setData(
            {
                title: item.title || '',
                category: item.category || '',
                model: item.model || '',
                description: item.description || '',
                condition: item.condition || '',
                accessories: item.accessories || '',
                existingDamage: item.existingDamage || '',
                dailyRent: kit.money(item.dailyRentCents),
                weeklyRent: item.weeklyRentCents === undefined || item.weeklyRentCents === null ? '' : kit.money(item.weeklyRentCents),
                weeklyPricingMode: item.weeklyPricingMode || 'bestPrice',
                depositMode: Number.isSafeInteger(item.depositCents) ? (item.depositCents ? 'custom' : 'free') : '',
                depositAmount: item.depositCents ? kit.money(item.depositCents) : '',
                images: item.images || [],
                unavailable: (item.unavailable || []).map(range => Object.assign(
                {

                }, range,
                {
                    label: kit.isoDate(range.startAt)
                })),
                ownership: true
            });
        });
    },
    chooseDeposit(event)
    {
        this.setData(
        {
            depositMode: event.detail.value,
            'fieldErrors.depositAmount': ''
        });
    },
    changeOwnership(event)
    {
        this.setData(
        {
            ownership: event.detail.value.includes('yes'),
            'fieldErrors.ownership': ''
        });
    },
    async addImages()
    {
        if (this.data.busy) return;
        this.setData(
        {
            uploading: true,
            uploadFailed: false
        });
        const result = await kit.run(this, async () =>
        {
            const files = await kit.uploadImages('item', 9 - this.data.images.length);
            this.setData(
            {
                images: this.data.images.concat(files),
                'fieldErrors.images': ''
            });
            return files;
        });
        this.setData(
        {
            uploading: false,
            uploadFailed: result === null
        });
    },
    removeImage(event)
    {
        const images = this.data.images.slice();
        images.splice(Number(event.currentTarget.dataset.index), 1);
        this.setData(
        {
            images
        });
    },
    chooseBlockedDate(event)
    {
        this.setData(
        {
            blockedDate: event.detail.value
        });
    },
    addBlockedDate()
    {
        const startAt = new Date(this.data.blockedDate + 'T00:00:00+08:00').getTime();
        if (this.data.unavailable.some(range => range.startAt === startAt)) return;
        this.setData(
        {
            unavailable: this.data.unavailable.concat(
            {
                startAt,
                endAt: startAt + 86400000,
                label: this.data.blockedDate
            })
        });
    },
    removeBlockedDate(event)
    {
        const unavailable = this.data.unavailable.slice();
        unavailable.splice(Number(event.currentTarget.dataset.index), 1);
        this.setData(
        {
            unavailable
        });
    },
    async save(event)
    {
        if (!kit.guard()) return;
        this.setData(
        {
            fieldErrors:
            {
            }
        });
        const submit = event.currentTarget.dataset.submit === true || event.currentTarget.dataset.submit ===
            'true';
        const dailyRentCents = Math.round(Number(this.data.dailyRent) * 100);
        const weeklyRentCents = this.data.weeklyRent === '' ? null : Math.round(Number(this.data.weeklyRent) * 100);
        const depositCents = this.data.depositMode === 'free' ? 0 : Math.round(Number(this.data
            .depositAmount) * 100);
        if (!this.data.title.trim()) return this.showFieldError('title', '请填写设备名称');
        if (!this.data.dailyRent || !Number.isFinite(dailyRentCents) || dailyRentCents <= 0) return this.showFieldError('dailyRent', '请填写有效的每日租金');
        if (!this.data.depositMode) return this.showFieldError('depositAmount', '请选择是否收取押金');
        if (this.data.weeklyRent !== '' && (!/^\d+(\.\d{1,2})?$/.test(this.data.weeklyRent) || !Number.isSafeInteger(weeklyRentCents) || weeklyRentCents <= 0)) return this.showFieldError('weeklyRent', '请填写有效的每周租金');
        if (this.data.depositMode === 'custom' && this.data.depositAmount === '') return this.showFieldError('depositAmount', '请填写押金金额');
        if (!Number.isFinite(depositCents) || depositCents < 0 || depositCents > dailyRentCents) return this.showFieldError('depositAmount', '押金不能超过一天租金');
        if (submit && !this.data.images.length) return this.showFieldError('images', '请至少上传一张设备照片');
        if (submit && !this.data.ownership) return this.showFieldError('ownership', '请确认设备出租权属');
        await kit.run(this, async () =>
        {
            const result = await api.call('saveItem',
            {
                itemId: this.data.itemId || undefined,
                title: this.data.title.trim(),
                category: this.data.category.trim() || '其他',
                model: this.data.model.trim(),
                description: this.data.description.trim(),
                condition: this.data.condition.trim(),
                accessories: this.data.accessories.trim(),
                existingDamage: this.data.existingDamage.trim(),
                images: this.data.images,
                dailyRentCents,
                weeklyRentCents,
                weeklyPricingMode: this.data.weeklyPricingMode,
                depositCents,
                unavailable: this.data.unavailable.map(range => (
                {
                    startAt: range.startAt,
                    endAt: range.endAt
                })),
                ownershipConfirmed: this.data.ownership,
                submit
            });
            this.setData(
            {
                itemId: result.item.id
            });
            wx.showModal(
            {
                title: submit ? '已提交审核' : '草稿已保存',
                content: submit ? '审核通过后将展示在租赁列表，可在“我的设备”查看进度。' : '可以在“我的设备”继续编辑。',
                showCancel: false,
                success: () => wx.redirectTo(
                {
                    url: '/pages/my-items/index'
                })
            });
        });
    }
});
