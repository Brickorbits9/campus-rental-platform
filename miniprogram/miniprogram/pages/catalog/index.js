const api = require('../../services/api');
const kit = require('../../components/helpers');

Page(
{
    data:
    {
        loading: true,
        error: '',
        items: [],
        verified: false,
        query: '',
        category: '',
        categories: ['全部', '影像数码', '学习办公', '户外运动', '生活用品', '兴趣娱乐'],
        sort: 'newest',
        sortLabels: ['最新发布', '租金从低到高', '租金从高到低'],
        sortIndex: 0,
        minPrice: '',
        maxPrice: '',
        filterOpen: false
    },
    ...kit.commonMethods(),
    onLoad(options)
    {
        this.setData(
        {
            category: options.category || '',
            query: options.query || ''
        });
    },
    onShow()
    {
        kit.setTab(this, 1);
        const entry = getApp().globalData.catalogEntry;
        if (entry)
        {
            this.setData(
            {
                category: entry.category || '',
                query: entry.query || '',
                minPrice: '',
                maxPrice: '',
                sortIndex: 0,
                filterOpen: false
            });
            delete getApp().globalData.catalogEntry;
        }
        this.loadData();
    },
    loadData()
    {
        return kit.load(this, async () =>
        {
            const payload =
            {

            };
            if (this.data.verified)
            {
                Object.assign(payload,
                {
                    query: this.data.query,
                    category: this.data.category,
                    sort: ['newest', 'priceAsc', 'priceDesc'][this.data.sortIndex]
                });
                if (this.data.minPrice !== '') payload.minPriceCents = Math.round(Number(this.data
                    .minPrice) * 100);
                if (this.data.maxPrice !== '') payload.maxPriceCents = Math.round(Number(this.data
                    .maxPrice) * 100);
            }
            const result = await api.call('getCatalog', payload);
            this.setData(
            {
                items: result.items || [],
                verified: Boolean(result.verified),
                categories: ['全部'].concat(result.categories || [])
            });
        });
    },
    search()
    {
        if (kit.guard()) this.loadData();
    },
    onSearchTap()
    {
        if (!this.data.verified) kit.promptLogin();
    },
    selectCategory(event)
    {
        if (!kit.guard()) return;
        const category = event.currentTarget.dataset.category;
        this.setData(
        {
            category: category === '全部' ? '' : category
        });
        this.loadData();
    },
    selectSort(event)
    {
        if (!kit.guard()) return;
        this.setData(
        {
            sortIndex: Number(event.detail.value)
        });
        this.loadData();
    },
    toggleFilter()
    {
        if (kit.guard()) this.setData(
        {
            filterOpen: !this.data.filterOpen
        });
    },
    applyFilter()
    {
        if (!kit.guard()) return;
        this.setData(
        {
            filterOpen: false
        });
        this.loadData();
    },
    resetFilter()
    {
        if (!kit.guard()) return;
        this.setData(
        {
            minPrice: '',
            maxPrice: '',
            filterOpen: false
        });
        this.loadData();
    },
    selectItem(event)
    {
        if (kit.guard()) wx.navigateTo(
        {
            url: '/pages/detail/index?itemId=' + event.detail.itemId
        });
    },
    publish()
    {
        if (kit.guard()) wx.navigateTo(
        {
            url: '/pages/publish/index'
        });
    }
});
