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
        user: null,
        query: '',
        announcements: [],
        categories: [
        {
            label: '影像数码',
            icon: '/assets/icons/camera.png'
        },
        {
            label: '学习办公',
            icon: '/assets/icons/laptop.png'
        },
        {
            label: '户外运动',
            icon: '/assets/icons/tent.png'
        },
        {
            label: '生活用品',
            icon: '/assets/icons/projector-screen.png'
        },
        {
            label: '兴趣娱乐',
            icon: '/assets/icons/game-controller.png'
        }]
    },
    ...kit.commonMethods(),
    onShow()
    {
        kit.setTab(this, 0);
        this.loadData();
    },
    loadData()
    {
        return kit.load(this, async () =>
        {
            const result = await api.call('getCatalog',
            {

            });
            const items = result.items || [];
            const settings = getApp().globalData.settings ||
            {

            };
            this.setData(
            {
                items,
                verified: Boolean(result.verified),
                announcements: settings.announcements || []
            });
        });
    },
    selectItem(event)
    {
        if (kit.guard())
        {
            wx.navigateTo(
            {
                url: '/pages/detail/index?itemId=' + event.detail.itemId
            });
        }
    },
    openCatalog()
    {
        wx.switchTab(
        {
            url: '/pages/catalog/index'
        });
    },
    onSearchTap()
    {
        if (!this.data.verified) kit.promptLogin();
    },
    inputQuery(event)
    {
        this.setData(
        {
            query: event.detail.value
        });
    },
    search()
    {
        this.openCatalogWith('', this.data.query.trim());
    },
    openCategory(event)
    {
        this.openCatalogWith(event.currentTarget.dataset.category, '');
    },
    openCatalogWith(category, query)
    {
        if (kit.guard())
        {
            getApp().globalData.catalogEntry =
            {
                category,
                query
            };
            wx.switchTab(
            {
                url: '/pages/catalog/index'
            });
        }
    },
    publish()
    {
        if (kit.guard())
        {
            wx.navigateTo(
            {
                url: '/pages/publish/index'
            });
        }
    },
    login()
    {
        wx.navigateTo(
        {
            url: this.data.user ? '/pages/verification/index' : '/pages/login/index'
        });
    },
    messages()
    {
        if (kit.guard())
        {
            wx.navigateTo(
            {
                url: '/pages/messages/index'
            });
        }
    }
});
