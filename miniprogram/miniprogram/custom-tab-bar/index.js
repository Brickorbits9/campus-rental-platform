Component(
{
    data:
    {
        selected: 0,
        tabs: [
        {
            path: '/pages/home/index',
            text: '首页',
            icon: 'house'
        },
        {
            path: '/pages/catalog/index',
            text: '租赁',
            icon: 'squares-four'
        },
        {
            path: '/pages/profile/index',
            text: '我的',
            icon: 'user-circle'
        }]
    },
    methods:
    {
        selectTab(event)
        {
            const index = Number(event.currentTarget.dataset.index);
            wx.switchTab(
            {
                url: this.data.tabs[index].path
            });
        }
    }
});
