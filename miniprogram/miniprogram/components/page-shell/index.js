const api = require('../../services/api');

Component(
{
    options:
    {
        multipleSlots: true
    },
    properties:
    {
        title: String,
        subtitle: String,
        back: Boolean,
        tone: String
    },
    data:
    {
        demo: api.isDemo(),
        top: 20,
        navHeight: 48,
        capsuleSpace: 96,
        fontScale: 1
    },
    lifetimes:
    {
        attached()
        {
            this.updateMetrics();
            this.handleResize = () => this.updateMetrics();
            if (wx.onWindowResize) wx.onWindowResize(this.handleResize);
        },
        detached()
        {
            if (wx.offWindowResize && this.handleResize) wx.offWindowResize(this.handleResize);
        }
    },
    methods:
    {
        updateMetrics()
        {
            const info = wx.getWindowInfo ? wx.getWindowInfo() : wx.getSystemInfoSync();
            const base = wx.getAppBaseInfo ? wx.getAppBaseInfo() : info;
            let capsule = null;
            try
            {
                capsule = wx.getMenuButtonBoundingClientRect();
            }
            catch (error)
            {
                capsule = null;
            }
            const top = info.statusBarHeight || 20;
            const hasCapsule = capsule && capsule.width > 0 && capsule.top >= top;
            this.setData(
            {
                top,
                navHeight: hasCapsule ? Math.max(48, (capsule.top - top) * 2 + capsule.height) : 48,
                capsuleSpace: hasCapsule ? Math.max(88, info.windowWidth - capsule.left + 8) : 96,
                fontScale: Math.min(1.5, Math.max(1, Number(base.fontSizeSetting || 16) / 16)),
                demo: api.isDemo()
            });
        },
        goBack()
        {
            if (getCurrentPages().length > 1)
            {
                wx.navigateBack();
            }
            else
            {
                wx.switchTab(
                {
                    url: '/pages/home/index'
                });
            }
        }
    }
});
